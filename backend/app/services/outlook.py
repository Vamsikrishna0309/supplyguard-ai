"""Portfolio exposure outlook: how the probability-weighted 12-week exposure builds up week by week.

Uses exactly the same inputs as the risk engine (forecast, inventory projection, calibrated probability), so the
cumulative value in the final week equals the sum of `expected_exposure` over all SKUs (up to rounding).
For every SKU and week w:
    loss_w(path)  = shortfall_units_w(path) * (net_price - unit_cost)  +  FTS penalty on that shortfall (if contracted)
    exposure_w    = P(backorder) * loss_w(adverse) + (1 - P) * loss_w(expected)
Results are cached until the portfolio is re-scored.
"""
from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..ml import forecast_model
from ..models import RiskScore
from .projection import project
from .risk_engine import load_portfolio, sku_state

_cache: dict = {}


def _weekly_loss(st, proj) -> list[float]:
    margin = max(st.net_price - st.unit_cost, 0)
    pen = st.net_price * st.fts_penalty_pct if st.fts_contract else 0.0
    return [sf * (margin + pen) for sf in proj.shortfall]


def portfolio_outlook(db: Session) -> dict:
    key = (db.scalar(select(func.max(RiskScore.scored_at))), db.scalar(select(func.count(RiskScore.id))))
    if _cache.get("key") == key:
        return _cache["value"]
    pf = load_portfolio(db)
    dates = pf.future_dates(settings.forecast_weeks)
    probs = {r.product_id: r.prob_backorder for r in db.scalars(select(RiskScore))}
    H = settings.forecast_weeks
    weekly = [0.0] * H
    weekly_expected = [0.0] * H
    weekly_adverse = [0.0] * H
    for pid, p in pf.products.items():
        if pid not in probs:
            continue
        fc = forecast_model.forecast(pf.demand[pid], dates, p.therapeutic_area)
        st = sku_state(pf, pid, fc)
        exp = project(st, False, delay_by_cmo=pf.cmo_delay)
        adv = project(st, True, delay_by_cmo=pf.cmo_delay)
        le, la = _weekly_loss(st, exp), _weekly_loss(st, adv)
        pr = probs[pid]
        for w in range(H):
            weekly[w] += pr * la[w] + (1 - pr) * le[w]
            weekly_expected[w] += le[w]
            weekly_adverse[w] += la[w]
    rows, cum, cum_e, cum_a = [], 0.0, 0.0, 0.0
    for w in range(H):
        cum += weekly[w]
        cum_e += weekly_expected[w]
        cum_a += weekly_adverse[w]
        rows.append({"week": w + 1, "date": dates[w].isoformat(), "weekly_exposure": round(weekly[w], 2),
                     "cumulative_exposure": round(cum, 2), "cumulative_expected_path": round(cum_e, 2),
                     "cumulative_adverse_path": round(cum_a, 2)})
    value = {"weeks": rows, "total": round(cum, 2),
             "method": "Per SKU and week: P(backorder) x adverse-path loss + (1-P) x expected-path loss, where loss = "
                       "shortfall units x (gross margin + failure-to-supply penalty if contracted). Summed across SKUs."}
    _cache.update(key=key, value=value)
    return value

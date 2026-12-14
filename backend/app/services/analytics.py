"""Read-side analytics used by the dashboard, CMO view and reports."""
from __future__ import annotations

from collections import defaultdict
from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..models import CMO, Product, PurchaseOrder, QualityEvent, Recommendation, RiskScore, WeeklyDemand

INSPECTION_WEIGHT = {"OAI": 1.0, "VAI": 0.5, "NAI": 0.0, None: 0.3}


def cmo_risk(db: Session) -> list[dict]:
    """CMO risk index (0-100). Deliberately a transparent weighted score rather than ML: there are only ~20
    CMOs, so a supervised model would overfit, and procurement/QA need to be able to audit the formula.
       35% late deliveries (1 - OTIF, 26w)   20% average delay    20% quality events (13w)
       15% critical events (26w)              10% last FDA inspection classification"""
    last_week = db.scalar(select(func.max(WeeklyDemand.week_start)))
    today = last_week + timedelta(weeks=1)
    d26, d13 = today - timedelta(weeks=26), today - timedelta(weeks=13)
    scores = {r.product_id: r for r in db.scalars(select(RiskScore))}
    out = []
    for c in db.scalars(select(CMO).order_by(CMO.id)):
        dels = db.execute(select(PurchaseOrder.received_date, PurchaseOrder.promised_date, PurchaseOrder.status)
                          .where(PurchaseOrder.cmo_id == c.id, PurchaseOrder.received_date >= d26)).all()
        late = [max((r.received_date - r.promised_date).days / 7, 0) for r in dels]
        otif = sum(1 for r in dels if (r.received_date - r.promised_date).days <= 7 and r.status != "rejected") / len(dels) if dels else None
        avg_delay = sum(late) / len(late) if late else 0.0
        q13 = db.scalar(select(func.count(QualityEvent.id)).where(QualityEvent.cmo_id == c.id, QualityEvent.event_date >= d13,
                                                                  QualityEvent.severity != "Critical")) or 0
        c26 = db.scalar(select(func.count(QualityEvent.id)).where(QualityEvent.cmo_id == c.id, QualityEvent.event_date >= d26,
                                                                  QualityEvent.severity == "Critical")) or 0
        skus = db.scalars(select(Product.id).where(Product.primary_cmo_id == c.id)).all()
        high = sum(1 for s in skus if s in scores and scores[s].risk_band == "High")
        exposure = sum(scores[s].expected_exposure for s in skus if s in scores)
        idx = 100 * (0.35 * (1 - (otif if otif is not None else 0.9)) + 0.20 * min(avg_delay / 4, 1)
                     + 0.20 * min(q13 / 10, 1) + 0.15 * min(c26 / 3, 1) + 0.10 * INSPECTION_WEIGHT.get(c.inspection_outcome, 0.3))
        out.append({
            "id": c.id, "code": c.code, "name": c.name, "city": c.city, "country": c.country, "site_type": c.site_type,
            "nominal_lead_weeks": c.nominal_lead_weeks, "capacity_utilization": c.capacity_utilization,
            "inspection_outcome": c.inspection_outcome,
            "last_inspection_date": c.last_inspection_date.isoformat() if c.last_inspection_date else None,
            "deliveries_26w": len(dels), "otif_26w": round(otif, 3) if otif is not None else None,
            "avg_delay_weeks": round(avg_delay, 2), "quality_events_13w": q13, "critical_events_26w": c26,
            "skus_primary": len(skus), "high_risk_skus": high, "expected_exposure": round(exposure, 2),
            "risk_index": round(idx, 1), "risk_level": "High" if idx >= 45 else ("Medium" if idx >= 25 else "Low"),
        })
    out.sort(key=lambda r: -r["risk_index"])
    return out


def fill_rate_trend(db: Session, weeks: int = 52) -> list[dict]:
    rows = db.execute(select(WeeklyDemand.week_start, func.sum(WeeklyDemand.demand_units), func.sum(WeeklyDemand.shipped_units))
                      .group_by(WeeklyDemand.week_start).order_by(WeeklyDemand.week_start)).all()
    return [{"week": r[0].isoformat(), "demand": int(r[1]), "shipped": int(r[2]),
             "fill_rate": round(100 * r[2] / r[1], 2) if r[1] else 100.0} for r in rows[-weeks:]]


def annual_revenue(db: Session) -> float:
    last = db.scalar(select(func.max(WeeklyDemand.week_start)))
    since = last - timedelta(weeks=51)
    rows = db.execute(select(WeeklyDemand.product_id, func.sum(WeeklyDemand.shipped_units))
                      .where(WeeklyDemand.week_start >= since).group_by(WeeklyDemand.product_id)).all()
    price = dict(db.execute(select(Product.id, Product.net_price)).all())
    return float(sum(u * price[pid] for pid, u in rows))


def summary(db: Session) -> dict:
    scores = db.execute(select(RiskScore, Product).join(Product, Product.id == RiskScore.product_id)).all()
    bands = defaultdict(int)
    area = defaultdict(lambda: {"High": 0, "Medium": 0, "Low": 0, "exposure": 0.0})
    timeline = [0] * settings.forecast_weeks
    for rs, p in scores:
        bands[rs.risk_band] += 1
        area[p.therapeutic_area][rs.risk_band] += 1
        area[p.therapeutic_area]["exposure"] += rs.expected_exposure
        if rs.projected_stockout_week is not None:
            for w in range(rs.projected_stockout_week, settings.forecast_weeks):
                timeline[w] += 1
    trend = fill_rate_trend(db, 52)
    last13 = trend[-13:]
    prev13 = trend[-26:-13]
    fr = lambda rows: round(100 * sum(r["shipped"] for r in rows) / max(sum(r["demand"] for r in rows), 1), 2)
    top = sorted(scores, key=lambda x: -x[0].expected_exposure)[:10]
    cmos = cmo_risk(db)
    pending = db.scalar(select(func.count(Recommendation.id)).where(Recommendation.status == "pending")) or 0
    approved_value = db.scalar(select(func.sum(Recommendation.est_avoided_loss)).where(Recommendation.status == "approved")) or 0
    model_version = scores[0][0].model_version if scores else None
    return {
        "kpis": {
            "skus_total": len(scores), "high_risk": bands["High"], "medium_risk": bands["Medium"], "low_risk": bands["Low"],
            "revenue_at_risk_12w": round(sum(rs.revenue_at_risk for rs, _ in scores), 2),
            "expected_exposure_12w": round(sum(rs.expected_exposure for rs, _ in scores), 2),
            "fill_rate_13w": fr(last13), "fill_rate_prev_13w": fr(prev13),
            "annual_net_revenue": round(annual_revenue(db), 2),
            "projected_stockouts_4w": sum(1 for rs, _ in scores if rs.projected_stockout_week is not None and rs.projected_stockout_week < 4),
            "pending_approvals": pending, "approved_avoided_loss": round(approved_value, 2),
            "cmos_high_risk": sum(1 for c in cmos if c["risk_level"] == "High"), "cmos_total": len(cmos),
        },
        "fill_rate_trend": trend,
        "risk_by_area": sorted([{"area": a, **v, "exposure": round(v["exposure"], 2)} for a, v in area.items()], key=lambda r: -r["exposure"]),
        "stockout_timeline": [{"week": i + 1, "skus": c} for i, c in enumerate(timeline)],
        "top_risks": [sku_row(rs, p) for rs, p in top],
        "cmo_risk": cmos[:8],
        "model_version": model_version,
    }


def sku_row(rs: RiskScore, p: Product) -> dict:
    ups = [d["label"] for d in rs.drivers if d["impact"] > 0.005][:2]
    top_driver = {"label": " · ".join(ups)} if ups else None
    return {
        "id": p.id, "sku_code": p.sku_code, "name": f"{p.molecule} {p.strength}", "molecule": p.molecule,
        "strength": p.strength, "dosage_form": p.dosage_form, "pack_size": p.pack_size, "therapeutic_area": p.therapeutic_area,
        "segment": p.segment, "primary_cmo": p.primary_cmo.name if p.primary_cmo else None, "primary_cmo_id": p.primary_cmo_id,
        "dual_sourced": p.secondary_cmo_id is not None, "fts_contract": p.fts_contract,
        "prob_backorder": rs.prob_backorder, "risk_band": rs.risk_band, "weeks_of_supply": rs.weeks_of_supply,
        "projected_stockout_week": rs.projected_stockout_week, "revenue_at_risk": rs.revenue_at_risk,
        "expected_exposure": rs.expected_exposure, "top_driver": top_driver["label"] if top_driver else None,
    }

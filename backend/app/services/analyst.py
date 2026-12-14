"""Grounded portfolio Q&A.

A deterministic, rule-based query router: it recognises a small set of question intents, runs the matching
database query / analytics function and returns the answer together with the rows used, the source tables and
the calculation. It does not generate free text and cannot answer questions outside the supported intents; when
it does not recognise a question it says so and lists what it can answer.
"""
from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Product, Recommendation, RiskScore
from . import analytics

SUGGESTIONS = [
    "Which products have the highest financial exposure?",
    "Which manufacturers require immediate attention?",
    "What is our current inventory risk?",
    "Which products may run out within four weeks?",
    "What mitigation actions are pending?",
    "Which therapeutic areas carry the most exposure?",
    "How is our fill rate trending?",
]

CMO_FORMULA = ("Risk index = 35% late deliveries (1-OTIF, 26w) + 20% average delay + 20% quality events (13w) + "
               "15% critical events (26w) + 10% last inspection outcome. High >= 45.")

WORD_NUM = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
            "ten": 10, "eleven": 11, "twelve": 12}


def _usd(v: float) -> str:
    return f"${v / 1e6:.2f}M" if abs(v) >= 1e6 else (f"${v / 1e3:.1f}K" if abs(v) >= 1e3 else f"${v:,.0f}")


def _scores(db: Session):
    return db.execute(select(RiskScore, Product).join(Product, Product.id == RiskScore.product_id)).all()


def _weeks(q: str, default: int = 4) -> int:
    m = re.search(r"(\d+)\s*(?:weeks?|wks?)", q)
    if m:
        return max(1, min(int(m.group(1)), 12))
    for w, n in WORD_NUM.items():
        if re.search(rf"\b{w}\s+weeks?", q):
            return n
    m = re.search(r"(\d+)\s*days?", q)
    if m:
        return max(1, min(round(int(m.group(1)) / 7), 12))
    return default


def ask(db: Session, question: str) -> dict:
    q = question.lower().strip()
    sku_rows = None

    # entity lookups first: a specific SKU code or CMO name
    m = re.search(r"sg-\d{5}", q)
    if m:
        rows = [(rs, p) for rs, p in _scores(db) if p.sku_code.lower() == m.group(0)]
        if rows:
            r = analytics.sku_row(*rows[0])
            so = "no projected stock-out in 12 weeks" if r["projected_stockout_week"] is None else f"projected stock-out in week {r['projected_stockout_week'] + 1}"
            return _out("sku", f"{r['name']} ({r['sku_code']}) is {r['risk_band']} risk: {r['prob_backorder']:.0%} probability of stock-out within "
                               f"8 weeks, {r['weeks_of_supply']:.1f} weeks of released stock, {so}, {_usd(r['expected_exposure'])} expected exposure. "
                               f"Primary driver: {r['top_driver'] or 'none above threshold'}.",
                        [r], ["risk_scores", "products"], "Fields read directly from the latest risk score for this SKU.",
                        [{"label": "Open product", "to": f"/sku/{r['id']}"}])
    m = re.search(r"cmo\s+([a-z]+)", q)
    if m:
        cmos = analytics.cmo_risk(db)
        hit = next((c for c in cmos if c["name"].lower() == f"cmo {m.group(1)}"), None)
        if hit:
            return _out("cmo", f"{hit['name']} ({hit['city']}, {hit['country']}) has risk index {hit['risk_index']:.0f} ({hit['risk_level']}): "
                               f"OTIF {((hit['otif_26w'] or 0) * 100):.0f}% over 26 weeks, average delay {hit['avg_delay_weeks']:.1f} weeks, "
                               f"{hit['quality_events_13w']} quality events in 13 weeks, {hit['critical_events_26w']} critical in 26 weeks, "
                               f"last inspection {hit['inspection_outcome'] or 'n/a'}. It is primary for {hit['skus_primary']} SKUs "
                               f"({hit['high_risk_skus']} high risk) with {_usd(hit['expected_exposure'])} expected exposure.",
                        [hit], ["cmos", "purchase_orders", "quality_events", "risk_scores"], CMO_FORMULA,
                        [{"label": "Manufacturer network", "to": f"/cmos?id={hit['id']}"}])

    if re.search(r"run out|stock.?out|out of stock|shortage", q):
        n = _weeks(q)
        rows = sorted((analytics.sku_row(rs, p) for rs, p in _scores(db)
                       if rs.projected_stockout_week is not None and rs.projected_stockout_week < n),
                      key=lambda r: (r["projected_stockout_week"], -r["expected_exposure"]))
        tot = sum(r["expected_exposure"] for r in rows)
        return _out("stockouts", f"{len(rows)} SKUs are projected to stock out within {n} week(s) on the expected inventory path, "
                                 f"carrying {_usd(tot)} of expected exposure."
                                 + (f" Earliest: {', '.join(r['name'] + ' (' + r['sku_code'] + ')' for r in rows[:3])}." if rows else ""),
                    rows[:15], ["risk_scores", "products"],
                    f"Filter: projected_stockout_week < {n} (week 0 = current week) from the expected-path inventory projection; "
                    "sorted by stock-out week then exposure.", [{"label": "Risk explorer", "to": "/risk"}])

    if re.search(r"manufactur|cmo|supplier|vendor|site", q):
        cmos = analytics.cmo_risk(db)
        top = [c for c in cmos if c["risk_level"] == "High"] or cmos[:3]
        return _out("cmos", f"{len(top)} manufacturer(s) need attention: "
                            + "; ".join(f"{c['name']} in {c['city']}, {c['country']} (index {c['risk_index']:.0f}, OTIF "
                                        f"{((c['otif_26w'] or 0) * 100):.0f}%, {c['high_risk_skus']} high-risk SKUs)" for c in top) + ".",
                    top, ["cmos", "purchase_orders", "quality_events", "risk_scores"],
                    CMO_FORMULA,
                    [{"label": "Manufacturer network", "to": "/cmos"}])

    if re.search(r"pending|mitigat|action|approv|recommend", q):
        recs = db.scalars(select(Recommendation).where(Recommendation.status == "pending").order_by(Recommendation.net_benefit.desc())).all()
        rows = [{"id": r.id, "sku_code": r.product.sku_code, "title": r.title, "action_type": r.action_type, "approver_role": r.approver_role,
                 "est_cost": r.est_cost, "est_avoided_loss": r.est_avoided_loss, "net_benefit": r.net_benefit} for r in recs]
        by_role: dict[str, int] = {}
        for r in rows:
            by_role[r["approver_role"]] = by_role.get(r["approver_role"], 0) + 1
        return _out("pending", f"{len(rows)} mitigation actions await approval ("
                               + ", ".join(f"{v} for {k}" for k, v in sorted(by_role.items())) + f"). Combined estimated cost {_usd(sum(r['est_cost'] for r in rows))}, "
                               f"projected avoided loss {_usd(sum(r['est_avoided_loss'] for r in rows))} (a projection, not realised savings).",
                    rows[:15], ["recommendations"], "Sum of est_cost and est_avoided_loss over recommendations with status = pending.",
                    [{"label": "Recommendations", "to": "/approvals"}])

    if re.search(r"therapeutic|area|category|segment", q):
        s = analytics.summary(db)
        rows = s["risk_by_area"]
        return _out("areas", "Exposure by therapeutic area: " + "; ".join(f"{r['area']} {_usd(r['exposure'])} ({r['High']} high-risk SKUs)" for r in rows[:5]) + ".",
                    rows, ["risk_scores", "products"], "Sum of expected_exposure grouped by product therapeutic_area.",
                    [{"label": "Risk explorer", "to": "/risk"}])

    if re.search(r"fill rate|service level|fulfil", q):
        k = analytics.summary(db)["kpis"]
        trend = analytics.fill_rate_trend(db, 13)
        return _out("fill_rate", f"Fill rate over the last 13 weeks is {k['fill_rate_13w']:.1f}% versus {k['fill_rate_prev_13w']:.1f}% in the prior 13 weeks "
                                 f"({k['fill_rate_13w'] - k['fill_rate_prev_13w']:+.1f} pts).", trend, ["weekly_demand"],
                    "Fill rate = shipped units / demanded units, summed across all SKUs per period.", [{"label": "Executive overview", "to": "/"}])

    if re.search(r"exposure|highest|biggest|largest|financial|revenue|money|cost", q):
        rows = sorted((analytics.sku_row(rs, p) for rs, p in _scores(db)), key=lambda r: -r["expected_exposure"])
        tot = sum(r["expected_exposure"] for r in rows)
        top5 = rows[:5]
        return _out("exposure", f"Total probability-weighted exposure over 12 weeks is {_usd(tot)}. The top five products account for "
                                f"{_usd(sum(r['expected_exposure'] for r in top5))}: "
                                + "; ".join(f"{r['name']} ({r['sku_code']}) {_usd(r['expected_exposure'])}" for r in top5) + ".",
                    rows[:10], ["risk_scores", "products"],
                    "expected_exposure = P(backorder) x adverse-path loss + (1-P) x expected-path loss; loss = lost gross margin + FTS penalties.",
                    [{"label": "Risk explorer", "to": "/risk"}])

    if re.search(r"inventory|risk|overview|portfolio|status|summary", q):
        k = analytics.summary(db)["kpis"]
        sku_rows = [{"band": "High", "skus": k["high_risk"]}, {"band": "Medium", "skus": k["medium_risk"]}, {"band": "Low", "skus": k["low_risk"]}]
        return _out("inventory_risk", f"Of {k['skus_total']} SKUs, {k['high_risk']} are high risk, {k['medium_risk']} medium and {k['low_risk']} low. "
                                      f"{k['projected_stockouts_4w']} are projected to stock out within 4 weeks. Probability-weighted exposure is "
                                      f"{_usd(k['expected_exposure_12w'])} over 12 weeks; revenue at risk on the expected path is {_usd(k['revenue_at_risk_12w'])}.",
                    sku_rows, ["risk_scores"], "Counts of risk_band; sums of expected_exposure and revenue_at_risk across SKUs.",
                    [{"label": "Executive overview", "to": "/"}])

    return {"intent": "unsupported", "answer": "I can only answer questions about this portfolio's risk data. Try one of the suggested questions.",
            "rows": [], "sources": [], "calculation": None, "links": [], "suggestions": SUGGESTIONS}


def _out(intent, answer, rows, sources, calc, links):
    return {"intent": intent, "answer": answer, "rows": rows, "sources": sources, "calculation": calc, "links": links,
            "suggestions": SUGGESTIONS}


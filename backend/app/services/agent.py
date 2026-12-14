"""Mitigation agent: perceive -> propose -> simulate -> rank -> explain -> route for human approval.

For each at-risk SKU the agent:
  1. reads the ML risk score and its drivers (perceive);
  2. proposes candidate actions that are *feasible* given master data (open POs, qualified alternate CMO,
     stock in QA quarantine, failure-to-supply contract) (propose);
  3. runs every candidate through the inventory digital twin on both the expected and adverse path (simulate);
  4. keeps actions whose avoided loss exceeds their cost and ranks by net benefit (rank);
  5. writes a plain-English rationale (LLM if available, deterministic template otherwise) (explain);
  6. files a recommendation that a human with the right role must approve with an e-signature (route).

Nothing is executed automatically: an approval is a decision record, not an ERP transaction. That is the
human-in-the-loop control a QA / IT validation team will expect.
"""
from __future__ import annotations

import logging
from dataclasses import replace
from datetime import datetime, timezone

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..config import settings
from ..ml import forecast_model
from ..models import Recommendation, RiskScore
from . import llm
from .finance import ACTION_ASSUMPTIONS as A
from .projection import Receipt, SkuState, exposure
from .risk_engine import Portfolio, load_portfolio, sku_state

log = logging.getLogger("supplyguard.agent")


def _candidates(pf: Portfolio, pid: int, st: SkuState) -> list[dict]:
    p = pf.products[pid]
    out = []
    # 1) expedite the earliest open PO from the primary/secondary CMO
    for r in sorted((x for x in st.receipts if x.po_number != "PLANNED"), key=lambda r: r.arrival_week):
        pull = min(A["expedite_max_pull_in_weeks"], r.arrival_week - 1)
        if pull >= 1:
            overseas = pf.cmos[r.cmo_id].country not in ("USA", "Canada")
            cost = r.qty * p.unit_cost * A["expedite_fee_pct_of_po_value"] + (
                A["air_freight_overseas_usd"] if overseas else A["air_freight_domestic_usd"])
            new = [replace(x, arrival_week=x.arrival_week - pull) if x is r else x for x in st.receipts]
            out.append(dict(action_type="EXPEDITE", state=replace(st, receipts=new), cost=cost, approver="planner",
                            params={"po_number": r.po_number, "pull_in_weeks": pull, "cmo": pf.cmos[r.cmo_id].name,
                                    "qty": int(r.qty)},
                            title=f"Expedite PO {r.po_number} with {pf.cmos[r.cmo_id].name} by {pull} week(s)"))
            break
    # 2) bridge order from the qualified alternate CMO
    if p.secondary_cmo_id:
        sec = pf.cmos[p.secondary_cmo_id]
        lead = sec.nominal_lead_weeks
        if lead + sec.qa_release_weeks < settings.forecast_weeks:
            qty = int(max(p.batch_size, round(float(st.demand_mean[lead:lead + 6].sum()) / p.batch_size) * p.batch_size))
            cost = qty * p.unit_cost * A["alternate_cmo_price_premium_pct"] + A["alternate_cmo_admin_usd"]
            new = st.receipts + [Receipt("NEW-ALT", qty, lead, sec.id, sec.qa_release_weeks)]
            out.append(dict(action_type="ALTERNATE_CMO", state=replace(st, receipts=new), cost=cost, approver="planner",
                            params={"cmo": sec.name, "qty": qty, "lead_weeks": lead},
                            title=f"Place bridge order of {qty:,} packs with qualified alternate {sec.name}"))
    # 3) prioritise QA disposition of quarantined lots (QA decides; agent never releases product)
    if st.quarantine > 0 and st.quarantine_release_week > 0:
        out.append(dict(action_type="QA_PRIORITY", state=replace(st, quarantine_release_week=0),
                        cost=A["qa_priority_release_cost_usd"], approver="qa",
                        params={"quarantine_units": int(st.quarantine), "weeks_saved": st.quarantine_release_week},
                        title=f"Prioritise QA review of {int(st.quarantine):,} quarantined packs"))
    # 4) allocate constrained stock to failure-to-supply-contracted customers
    if p.fts_contract:
        out.append(dict(action_type="ALLOCATE", state=st, cost=A["allocation_admin_cost_usd"], approver="planner",
                        params={"penalty_relief_pct": A["allocation_penalty_relief_pct"]}, penalty_relief=A["allocation_penalty_relief_pct"],
                        title="Put SKU on allocation to protect failure-to-supply contracted customers"))
    return out


def _template(p, rs: RiskScore, c: dict, base_exp: float, new_exp: float) -> str:
    drivers = ", ".join(f"{d['label'].lower()} ({d['value']})" for d in rs.drivers[:3] if d["impact"] > 0) or "current stock position"
    when = f"week {rs.projected_stockout_week + 1}" if rs.projected_stockout_week is not None else "within the adverse scenario"
    return (f"{p.molecule} {p.strength} ({p.sku_code}) has a {rs.prob_backorder:.0%} modelled probability of a stock-out in the "
            f"next {settings.horizon_weeks} weeks, projected {when}. Main drivers: {drivers}. "
            f"Recommended: {c['title'].lower()}. Simulated expected loss falls from ${base_exp:,.0f} to ${new_exp:,.0f} "
            f"for an estimated cost of ${c['cost']:,.0f}. Requires {c['approver'].upper()} approval before any ERP change.")


def generate(db: Session, max_skus: int = 40, user: str = "agent") -> dict:
    pf = load_portfolio(db)
    scores = db.scalars(select(RiskScore).where(RiskScore.prob_backorder >= settings.medium_risk_threshold)
                        .order_by(RiskScore.expected_exposure.desc()).limit(max_skus)).all()
    db.execute(delete(Recommendation).where(Recommendation.status == "pending"))
    dates = pf.future_dates(settings.forecast_weeks)
    created = 0
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    for rs in scores:
        pid = rs.product_id
        p = pf.products[pid]
        fc = forecast_model.forecast(pf.demand[pid], dates, p.therapeutic_area)
        st = sku_state(pf, pid, fc)
        base, _, _ = exposure(st, rs.prob_backorder, pf.cmo_delay)
        ranked, considered = [], []
        for c in _candidates(pf, pid, st):
            new, _, _ = exposure(c["state"], rs.prob_backorder, pf.cmo_delay, penalty_relief=c.get("penalty_relief", 0.0))
            avoided = base - new
            considered.append({"action": c["action_type"], "title": c["title"], "cost": round(c["cost"]),
                               "avoided_loss": round(avoided), "accepted": avoided > c["cost"]})
            if avoided > c["cost"]:
                ranked.append((avoided - c["cost"], avoided, new, c))
        if p.secondary_cmo_id is None:
            considered.append({"action": "ALTERNATE_CMO", "title": "Bridge order from alternate CMO", "cost": None,
                               "avoided_loss": None, "accepted": False, "reason": "No qualified alternate CMO (single source)"})
        elif not any(c["action"] == "ALTERNATE_CMO" for c in considered):
            considered.append({"action": "ALTERNATE_CMO", "title": "Bridge order from alternate CMO", "cost": None,
                               "avoided_loss": None, "accepted": False, "reason": "Alternate CMO lead time exceeds the 12-week window"})
        ranked.sort(key=lambda x: -x[0])
        for net, avoided, new, c in ranked[:2]:
            c["params"]["alternatives_considered"] = considered
            c["params"]["expected_loss_before"] = round(base)
            c["params"]["expected_loss_after"] = round(new)
            approver = "admin" if c["cost"] >= A["senior_approval_cost_threshold_usd"] else c["approver"]
            c["approver"] = approver
            text = _template(p, rs, c, base, new)
            db.add(Recommendation(
                product_id=pid, created_at=now, action_type=c["action_type"], title=c["title"], rationale=text,
                narrative_source="template", params=c["params"], est_cost=round(c["cost"], 2),
                est_avoided_loss=round(avoided, 2), net_benefit=round(net, 2), approver_role=approver, status="pending"))
            created += 1
    db.commit()
    log.info("recommendations generated", extra={"count": created, "by": user})
    return {"created": created, "skus_reviewed": len(scores)}


def enrich_narrative(rec: Recommendation, rs: RiskScore | None) -> tuple[str, str]:
    p = rec.product
    facts = {
        "sku": f"{p.molecule} {p.strength} pack {p.pack_size} ({p.sku_code})",
        "probability_of_stockout_8w": rs.prob_backorder if rs else None,
        "top_drivers": [(d["label"], d["value"], d["impact"]) for d in (rs.drivers if rs else [])[:4]],
        "action": rec.title, "estimated_cost_usd": rec.est_cost, "estimated_avoided_loss_usd": rec.est_avoided_loss,
        "approver_role": rec.approver_role,
    }
    prompt = ("Write a 3-sentence recommendation note for a supply-chain director. Facts (JSON): "
              f"{facts}. Explain why the risk exists, what the action does, and that a human must approve it.")
    return llm.generate(prompt, rec.rationale)

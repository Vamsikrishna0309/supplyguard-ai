"""What-if simulator: 'CMO X is shut down for N weeks' and/or 'demand for a therapeutic area jumps by Y%'.
Answers the question executives actually ask after an FDA 483, a plant fire or a competitor exit:
which SKUs run out, when, and how much revenue and penalty is at stake - and how much a qualified alternate
CMO would protect."""
from __future__ import annotations

from dataclasses import replace

from ..config import settings
from ..ml import forecast_model
from .projection import Receipt, project
from .risk_engine import load_portfolio, sku_state


def run(db, cmo_id: int | None, outage_weeks: int, demand_shock_pct: float, therapeutic_area: str | None) -> dict:
    pf = load_portfolio(db)
    dates = pf.future_dates(settings.forecast_weeks)
    rows = []
    for pid, p in pf.products.items():
        uses_cmo = cmo_id is not None and (p.primary_cmo_id == cmo_id or any(po.cmo_id == cmo_id for po in pf.open_pos[pid]))
        in_area = therapeutic_area is not None and p.therapeutic_area == therapeutic_area
        shocked = demand_shock_pct != 0 and (therapeutic_area is None or in_area)
        if not uses_cmo and not shocked:
            continue
        fc = forecast_model.forecast(pf.demand[pid], dates, p.therapeutic_area)
        st = sku_state(pf, pid, fc)
        mult = 1 + demand_shock_pct / 100 if shocked else 1.0
        base = project(st, delay_by_cmo=pf.cmo_delay)
        sc_state = st
        if uses_cmo and outage_weeks > 0:
            sc_state = replace(st, receipts=[replace(r, arrival_week=r.arrival_week + outage_weeks) if r.cmo_id == cmo_id else r
                                             for r in st.receipts])  # stock already in our warehouse is unaffected
        sc = project(sc_state, delay_by_cmo=pf.cmo_delay, demand_multiplier=mult)
        mitigated = None
        if p.secondary_cmo_id and p.secondary_cmo_id != cmo_id and sc.shortfall_units > 0:
            sec = pf.cmos[p.secondary_cmo_id]
            qty = max(sc.shortfall_units, p.batch_size)
            m_state = replace(sc_state, receipts=sc_state.receipts + [Receipt("ALT", qty, sec.nominal_lead_weeks, sec.id, sec.qa_release_weeks)])
            mitigated = project(m_state, delay_by_cmo=pf.cmo_delay, demand_multiplier=mult)
        if sc.shortfall_units <= 0 and base.shortfall_units <= 0:
            status = "Covered"
        else:
            status = "Stock-out"
        rows.append({
            "product_id": pid, "sku_code": p.sku_code, "name": f"{p.molecule} {p.strength}", "pack_size": p.pack_size,
            "therapeutic_area": p.therapeutic_area, "dual_sourced": p.secondary_cmo_id is not None,
            "baseline_stockout_week": base.stockout_week, "scenario_stockout_week": sc.stockout_week,
            "baseline_lost_revenue": base.lost_revenue, "scenario_lost_revenue": sc.lost_revenue,
            "incremental_lost_revenue": round(sc.lost_revenue - base.lost_revenue, 2),
            "scenario_penalty": sc.penalty, "incremental_loss": round(sc.loss - base.loss, 2),
            "scenario_loss": round(sc.loss, 2),
            "mitigated_loss": round(mitigated.loss, 2) if mitigated else None,
            "alternate_cmo_saves": round(sc.loss - mitigated.loss, 2) if mitigated else 0.0,
            "status": status, "weekly_on_hand": sc.on_hand,
        })
    rows.sort(key=lambda r: -r["incremental_loss"])
    tot = lambda k: round(sum((r[k] or 0) for r in rows), 2)
    stockouts = [r for r in rows if r["scenario_stockout_week"] is not None]
    timeline = [sum(1 for r in stockouts if r["scenario_stockout_week"] <= w) for w in range(settings.forecast_weeks)]
    return {
        "inputs": {"cmo_id": cmo_id, "cmo": pf.cmos[cmo_id].name if cmo_id else None, "outage_weeks": outage_weeks,
                   "demand_shock_pct": demand_shock_pct, "therapeutic_area": therapeutic_area},
        "affected_skus": len(rows), "skus_stocking_out": len(stockouts),
        "incremental_lost_revenue": tot("incremental_lost_revenue"), "incremental_loss": tot("incremental_loss"),
        "scenario_penalties": tot("scenario_penalty"),
        "dual_sourced_affected": sum(1 for r in rows if r["dual_sourced"]),
        "alternate_cmo_saves": tot("alternate_cmo_saves"),
        "stockout_timeline": [{"week": w + 1, "date": dates[w].isoformat(), "skus_out": c} for w, c in enumerate(timeline)],
        "rows": rows[:200],
    }

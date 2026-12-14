"""Risk engine: turns ERP/QMS records into features, ML probabilities, forecasts, projections and dollar exposure.

Pipeline for every SKU (run nightly in production; on demand here):
  DB records -> FeatureContext -> features -> calibrated P(backorder)
             -> 12-week demand forecast -> expected & adverse inventory projections -> $ exposure
             -> local explanation (which features push risk up)
"""
from __future__ import annotations

import logging
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

import numpy as np
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..config import settings
from ..ml import backorder_model, forecast_model
from ..ml.features import CMODelivery, FeatureContext, POView, compute_features
from ..models import CMO, InventorySnapshot, Product, PurchaseOrder, QualityEvent, RiskScore, WeeklyDemand
from .projection import Receipt, SkuState, exposure

log = logging.getLogger("supplyguard.risk")


@dataclass
class Portfolio:
    today: date
    first_week: date
    t: int
    products: dict[int, Product]
    cmos: dict[int, CMO]
    demand: dict[int, np.ndarray]
    inventory: dict[int, InventorySnapshot]
    open_pos: dict[int, list[PurchaseOrder]]
    cmo_deliveries: dict[int, list[CMODelivery]]
    cmo_q_weeks: dict[int, list[int]]
    cmo_crit_weeks: dict[int, list[int]]
    sku_rej_weeks: dict[int, list[int]]
    cmo_delay: dict[int, tuple[int, int]]  # (avg, p90) delay in weeks over last 26w

    def widx(self, d: date) -> int:
        return (d - self.first_week).days // 7

    def future_dates(self, n: int) -> list[date]:
        return [self.today + timedelta(weeks=i) for i in range(n)]


def load_portfolio(db: Session) -> Portfolio:
    products = {p.id: p for p in db.scalars(select(Product))}
    cmos = {c.id: c for c in db.scalars(select(CMO))}
    rows = db.execute(select(WeeklyDemand.product_id, WeeklyDemand.week_start, WeeklyDemand.demand_units)
                      .order_by(WeeklyDemand.product_id, WeeklyDemand.week_start)).all()
    first_week = min(r.week_start for r in rows)
    last_week = max(r.week_start for r in rows)
    today = last_week + timedelta(weeks=1)
    t = (today - first_week).days // 7
    dem: dict[int, list] = defaultdict(list)
    for r in rows:
        dem[r.product_id].append(r.demand_units)
    demand = {k: np.array(v, dtype=float) for k, v in dem.items()}
    inventory = {i.product_id: i for i in db.scalars(select(InventorySnapshot))}

    pf = Portfolio(today, first_week, t, products, cmos, demand, inventory, defaultdict(list), defaultdict(list),
                   defaultdict(list), defaultdict(list), defaultdict(list), {})
    for po in db.scalars(select(PurchaseOrder)):
        if po.status == "open":
            pf.open_pos[po.product_id].append(po)
        elif po.received_date is not None:
            wk = pf.widx(po.received_date)
            pf.cmo_deliveries[po.cmo_id].append(CMODelivery(wk, (po.received_date - po.promised_date).days / 7))
            if po.status == "rejected":
                pf.sku_rej_weeks[po.product_id].append(wk)
    for q in db.scalars(select(QualityEvent)):
        (pf.cmo_crit_weeks if q.severity == "Critical" else pf.cmo_q_weeks)[q.cmo_id].append(pf.widx(q.event_date))
    for cid in cmos:
        recent = [max(d.lateness_weeks, 0) for d in pf.cmo_deliveries[cid] if t - 26 <= d.arrival_week < t]
        if recent:
            pf.cmo_delay[cid] = (int(round(np.mean(recent))), int(round(np.quantile(recent, 0.9))))
        else:
            pf.cmo_delay[cid] = (0, 2)
    return pf


def feature_context(pf: Portfolio, pid: int) -> FeatureContext:
    p = pf.products[pid]
    inv = pf.inventory[pid]
    return FeatureContext(
        t=pf.t, demand_history=pf.demand[pid], on_hand=float(inv.on_hand), quarantine=float(inv.quarantine),
        open_pos=[POView(po.quantity, pf.widx(po.order_date), pf.widx(po.promised_date)) for po in pf.open_pos[pid]],
        cmo_deliveries=pf.cmo_deliveries[p.primary_cmo_id], cmo_quality_event_weeks=pf.cmo_q_weeks[p.primary_cmo_id],
        cmo_critical_event_weeks=pf.cmo_crit_weeks[p.primary_cmo_id], sku_rejection_weeks=pf.sku_rej_weeks[pid],
        single_source=p.secondary_cmo_id is None, api_country=p.api_country,
        nominal_lead_weeks=pf.cmos[p.primary_cmo_id].nominal_lead_weeks, num_competitors=p.num_competitors,
    )


def sku_state(pf: Portfolio, pid: int, fc: dict) -> SkuState:
    p = pf.products[pid]
    inv = pf.inventory[pid]
    receipts = []
    for po in pf.open_pos[pid]:
        rel = (po.promised_date - pf.today).days // 7
        receipts.append(Receipt(po.po_number, po.quantity, max(rel, 1), po.cmo_id, pf.cmos[po.cmo_id].qa_release_weeks))
    # MRP-style planned order: if the inventory position is below the reorder point today, assume the planner
    # places an order with the primary CMO this week (as SAP MRP would propose). Keeps the expected path fair.
    cmo = pf.cmos[p.primary_cmo_id]
    a8 = max(float(np.mean(pf.demand[pid][-8:])), 0.5)
    ip = inv.on_hand + inv.quarantine + sum(r.qty for r in receipts)
    rop = a8 * (cmo.nominal_lead_weeks + cmo.qa_release_weeks + p.safety_stock_weeks)
    if ip < rop:
        qty = float(np.ceil((rop - ip + a8 * 6) / p.batch_size) * p.batch_size)
        receipts.append(Receipt("PLANNED", qty, cmo.nominal_lead_weeks, cmo.id, cmo.qa_release_weeks))
    return SkuState(pid, float(inv.on_hand), float(inv.quarantine), pf.cmos[p.primary_cmo_id].qa_release_weeks,
                    receipts, np.asarray(fc["mean"]), np.asarray(fc["p90"]), p.net_price, p.unit_cost,
                    p.fts_contract, p.fts_penalty_pct)


def band(p: float) -> str:
    if p >= settings.high_risk_threshold:
        return "High"
    if p >= settings.medium_risk_threshold:
        return "Medium"
    return "Low"


def score_all(db: Session) -> dict:
    pf = load_portfolio(db)
    pids = sorted(pf.products)
    feats = [compute_features(feature_context(pf, pid)) for pid in pids]
    probs = backorder_model.predict(feats)
    version = backorder_model.load()["metrics"]["version"]
    dates = pf.future_dates(settings.forecast_weeks)
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    db.execute(delete(RiskScore))
    total_exposure = 0.0
    for pid, f, p in zip(pids, feats, probs):
        prod = pf.products[pid]
        fc = forecast_model.forecast(pf.demand[pid], dates, prod.therapeutic_area)
        st = sku_state(pf, pid, fc)
        exp_val, expected, adverse = exposure(st, float(p), pf.cmo_delay)
        total_exposure += exp_val
        db.add(RiskScore(
            product_id=pid, scored_at=now, model_version=version, prob_backorder=round(float(p), 4), risk_band=band(p),
            weeks_of_supply=round(f["wos_on_hand"], 2), projected_stockout_week=expected.stockout_week,
            projected_shortfall_units=expected.shortfall_units, revenue_at_risk=expected.lost_revenue,
            expected_exposure=round(exp_val, 2), features={k: round(v, 4) for k, v in f.items()},
            drivers=backorder_model.explain(f),
        ))
    db.commit()
    log.info("scored portfolio", extra={"skus": len(pids), "model_version": version, "exposure": round(total_exposure)})
    return {"scored": len(pids), "model_version": version, "total_expected_exposure": round(total_exposure, 2)}


def sku_detail_projection(db: Session, pid: int) -> dict:
    pf = load_portfolio(db)
    prod = pf.products[pid]
    dates = pf.future_dates(settings.forecast_weeks)
    fc = forecast_model.forecast(pf.demand[pid], dates, prod.therapeutic_area)
    st = sku_state(pf, pid, fc)
    rs = db.scalar(select(RiskScore).where(RiskScore.product_id == pid))
    p = rs.prob_backorder if rs else 0.0
    _, expected, adverse = exposure(st, p, pf.cmo_delay)
    return {"dates": [d.isoformat() for d in dates], "forecast": fc, "expected": expected, "adverse": adverse,
            "state": st, "portfolio": pf}

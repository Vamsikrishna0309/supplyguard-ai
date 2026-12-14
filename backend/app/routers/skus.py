from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import CMO, InventorySnapshot, Product, PurchaseOrder, QualityEvent, Recommendation, RiskScore, WeeklyDemand
from ..security import current_user
from ..services import analytics, risk_engine

router = APIRouter(prefix="/api/skus", tags=["skus"], dependencies=[Depends(current_user)])

SORTS = {"exposure": RiskScore.expected_exposure.desc(), "probability": RiskScore.prob_backorder.desc(),
         "wos": RiskScore.weeks_of_supply.asc(), "revenue": RiskScore.revenue_at_risk.desc()}


@router.get("")
def list_skus(db: Session = Depends(get_db), search: str | None = None, band: str | None = None,
              area: str | None = None, cmo_id: int | None = None, sort: str = "exposure",
              limit: int = Query(500, le=1000)):
    q = select(RiskScore, Product).join(Product, Product.id == RiskScore.product_id)
    if search:
        like = f"%{search.lower()}%"
        from sqlalchemy import func, or_
        q = q.where(or_(func.lower(Product.molecule).like(like), func.lower(Product.sku_code).like(like)))
    if band:
        q = q.where(RiskScore.risk_band == band)
    if area:
        q = q.where(Product.therapeutic_area == area)
    if cmo_id:
        q = q.where(Product.primary_cmo_id == cmo_id)
    q = q.order_by(SORTS.get(sort, SORTS["exposure"])).limit(limit)
    rows = [analytics.sku_row(rs, p) for rs, p in db.execute(q).all()]
    areas = sorted({a for (a,) in db.execute(select(Product.therapeutic_area).distinct())})
    return {"items": rows, "areas": areas}


@router.get("/{pid}")
def sku_detail(pid: int, db: Session = Depends(get_db)):
    p = db.get(Product, pid)
    if not p:
        raise HTTPException(404, "SKU not found")
    rs = db.scalar(select(RiskScore).where(RiskScore.product_id == pid))
    inv = db.scalar(select(InventorySnapshot).where(InventorySnapshot.product_id == pid))
    hist = db.scalars(select(WeeklyDemand).where(WeeklyDemand.product_id == pid).order_by(WeeklyDemand.week_start)).all()[-52:]
    proj = risk_engine.sku_detail_projection(db, pid)
    fc = proj["forecast"]
    pos = db.scalars(select(PurchaseOrder).where(PurchaseOrder.product_id == pid).order_by(PurchaseOrder.order_date.desc())).all()[:12]
    since = hist[-1].week_start - timedelta(weeks=26) if hist else None
    qe = db.scalars(select(QualityEvent).where(QualityEvent.cmo_id == p.primary_cmo_id, QualityEvent.event_date >= since)
                    .order_by(QualityEvent.event_date.desc())).all()[:12]
    recs = db.scalars(select(Recommendation).where(Recommendation.product_id == pid).order_by(Recommendation.created_at.desc())).all()
    cmo_names = {c.id: c.name for c in db.scalars(select(CMO))}
    exp, adv = proj["expected"], proj["adverse"]
    return {
        "product": {c.name: getattr(p, c.name) for c in Product.__table__.columns}
                   | {"primary_cmo": cmo_names.get(p.primary_cmo_id), "secondary_cmo": cmo_names.get(p.secondary_cmo_id)},
        "inventory": {"on_hand": inv.on_hand, "quarantine": inv.quarantine, "as_of": inv.as_of.isoformat(), "source": inv.source},
        "risk": None if not rs else {"prob_backorder": rs.prob_backorder, "risk_band": rs.risk_band, "weeks_of_supply": rs.weeks_of_supply,
                                     "projected_stockout_week": rs.projected_stockout_week, "revenue_at_risk": rs.revenue_at_risk,
                                     "expected_exposure": rs.expected_exposure, "drivers": rs.drivers, "features": rs.features,
                                     "model_version": rs.model_version, "scored_at": rs.scored_at.isoformat()},
        "history": [{"week": h.week_start.isoformat(), "demand": h.demand_units, "shipped": h.shipped_units, "on_hand": h.end_on_hand} for h in hist],
        "forecast": [{"week": d, "mean": round(float(m), 1), "p10": round(float(a), 1), "p90": round(float(b), 1),
                      "on_hand_expected": exp.on_hand[i], "on_hand_adverse": adv.on_hand[i],
                      "shortfall_expected": exp.shortfall[i], "shortfall_adverse": adv.shortfall[i],
                      "receipts_expected": exp.releases[i]}
                     for i, (d, m, a, b) in enumerate(zip(proj["dates"], fc["mean"], fc["p10"], fc["p90"]))],
        "projection_summary": {"expected": {"stockout_week": exp.stockout_week, "shortfall_units": exp.shortfall_units, "loss": round(exp.loss, 2)},
                               "adverse": {"stockout_week": adv.stockout_week, "shortfall_units": adv.shortfall_units, "loss": round(adv.loss, 2)}},
        "purchase_orders": [{"po_number": po.po_number, "cmo": cmo_names.get(po.cmo_id), "quantity": po.quantity,
                             "order_date": po.order_date.isoformat(), "promised_date": po.promised_date.isoformat(),
                             "received_date": po.received_date.isoformat() if po.received_date else None, "status": po.status,
                             "days_late": ((po.received_date or proj["portfolio"].today) - po.promised_date).days} for po in pos],
        "quality_events": [{"date": e.event_date.isoformat(), "type": e.event_type, "severity": e.severity, "description": e.description,
                            "this_sku": e.product_id == pid} for e in qe],
        "recommendations": [{"id": r.id, "title": r.title, "status": r.status, "action_type": r.action_type, "net_benefit": r.net_benefit} for r in recs],
    }

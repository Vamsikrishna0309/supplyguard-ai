from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import CMO, PurchaseOrder, QualityEvent
from ..security import current_user
from ..services import analytics

router = APIRouter(prefix="/api/cmos", tags=["cmos"], dependencies=[Depends(current_user)])


@router.get("")
def list_cmos(db: Session = Depends(get_db)):
    return {"items": analytics.cmo_risk(db),
            "method": "Risk index = 35% late deliveries + 20% avg delay + 20% quality events (13w) + 15% critical events (26w) + 10% last inspection outcome"}


@router.get("/{cid}")
def cmo_detail(cid: int, db: Session = Depends(get_db)):
    c = db.get(CMO, cid)
    if not c:
        raise HTTPException(404, "CMO not found")
    row = next(r for r in analytics.cmo_risk(db) if r["id"] == cid)
    dels = db.scalars(select(PurchaseOrder).where(PurchaseOrder.cmo_id == cid, PurchaseOrder.received_date.is_not(None))
                      .order_by(PurchaseOrder.received_date)).all()
    events = db.scalars(select(QualityEvent).where(QualityEvent.cmo_id == cid).order_by(QualityEvent.event_date.desc())).all()[:40]
    return {"cmo": row,
            "deliveries": [{"date": d.received_date.isoformat(), "po_number": d.po_number,
                            "days_late": (d.received_date - d.promised_date).days, "status": d.status} for d in dels[-80:]],
            "events": [{"date": e.event_date.isoformat(), "type": e.event_type, "severity": e.severity, "description": e.description} for e in events]}

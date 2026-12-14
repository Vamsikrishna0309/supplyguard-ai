from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import audit
from ..db import get_db
from ..models import Recommendation, RiskScore, User
from ..security import current_user, require_roles, verify_password
from ..services import agent

router = APIRouter(prefix="/api/recommendations", tags=["recommendations"])


def _out(r: Recommendation) -> dict:
    p = r.product
    return {"id": r.id, "product_id": r.product_id, "sku_code": p.sku_code, "name": f"{p.molecule} {p.strength}",
            "pack_size": p.pack_size, "action_type": r.action_type, "title": r.title, "rationale": r.rationale,
            "narrative_source": r.narrative_source, "params": r.params, "est_cost": r.est_cost,
            "est_avoided_loss": r.est_avoided_loss, "net_benefit": r.net_benefit, "approver_role": r.approver_role,
            "status": r.status, "decided_by": r.decided_by, "decided_at": r.decided_at.isoformat() if r.decided_at else None,
            "decision_comment": r.decision_comment, "created_at": r.created_at.isoformat()}


@router.get("")
def list_recs(status: str | None = None, db: Session = Depends(get_db), user: User = Depends(current_user)):
    q = select(Recommendation).order_by(Recommendation.net_benefit.desc())
    if status:
        q = q.where(Recommendation.status == status)
    items = [_out(r) for r in db.scalars(q)]
    return {"items": items, "can_approve": [r["id"] for r in items if r["status"] == "pending" and user.role in (r["approver_role"], "admin")]}


@router.post("/generate")
def generate(db: Session = Depends(get_db), user: User = Depends(require_roles("admin", "planner"))):
    res = agent.generate(db, user=user.username)
    audit.record(db, user.username, user.role, "RECOMMENDATIONS_GENERATED", "recommendations", None, res)
    return res


class DecisionIn(BaseModel):
    decision: Literal["approve", "reject"]
    comment: str = Field(default="", max_length=1000)
    password: str = Field(min_length=1, description="Re-entered password = electronic signature")


@router.post("/{rid}/decision")
def decide(rid: int, body: DecisionIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    rec = db.get(Recommendation, rid)
    if not rec:
        raise HTTPException(404, "Recommendation not found")
    if rec.status != "pending":
        raise HTTPException(409, f"Already {rec.status}")
    if user.role not in (rec.approver_role, "admin"):
        raise HTTPException(403, f"Only {rec.approver_role} (or admin) can decide this action")
    if not verify_password(body.password, user.password_hash):
        audit.record(db, user.username, user.role, "SIGNATURE_FAILED", "recommendation", rid)
        raise HTTPException(401, "Electronic signature failed: password incorrect")
    if body.decision == "reject" and len(body.comment.strip()) < 5:
        raise HTTPException(422, "A reason (min 5 characters) is required to reject")
    rec.status = "approved" if body.decision == "approve" else "rejected"
    rec.decided_by = user.username
    rec.decided_at = datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)
    rec.decision_comment = body.comment.strip() or None
    audit.record(db, user.username, user.role, f"RECOMMENDATION_{rec.status.upper()}", "recommendation", rid,
                 {"sku": rec.product.sku_code, "action": rec.action_type, "title": rec.title, "est_cost": rec.est_cost,
                  "est_avoided_loss": rec.est_avoided_loss, "comment": rec.decision_comment,
                  "signature_meaning": "Approved for execution" if rec.status == "approved" else "Rejected"}, commit=False)
    db.commit()
    return _out(rec)


@router.post("/{rid}/narrative")
def narrative(rid: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    rec = db.get(Recommendation, rid)
    if not rec:
        raise HTTPException(404, "Recommendation not found")
    rs = db.scalar(select(RiskScore).where(RiskScore.product_id == rec.product_id))
    text, source = agent.enrich_narrative(rec, rs)
    if source != "template":
        rec.rationale, rec.narrative_source = text, source
        audit.record(db, user.username, user.role, "NARRATIVE_GENERATED", "recommendation", rid, {"source": source}, commit=False)
        db.commit()
    return {"text": text, "source": source}

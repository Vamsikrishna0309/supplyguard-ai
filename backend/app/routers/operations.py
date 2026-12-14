"""Risk scoring, scenarios, models, ROI, audit and system endpoints."""
import json

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import audit
from ..config import settings
from ..db import get_db
from ..ml import backorder_model, forecast_model
from ..models import AuditLog, ModelRun, Product, WeeklyDemand, User
from ..security import current_user, require_roles
from ..services import finance, llm, risk_engine, scenario

router = APIRouter(prefix="/api", tags=["operations"])


@router.post("/risk/rescore")
def rescore(db: Session = Depends(get_db), user: User = Depends(require_roles("admin", "planner"))):
    res = risk_engine.score_all(db)
    audit.record(db, user.username, user.role, "PORTFOLIO_SCORED", "risk_scores", None, res)
    return res


class ScenarioIn(BaseModel):
    cmo_id: int | None = None
    outage_weeks: int = Field(0, ge=0, le=26)
    demand_shock_pct: float = Field(0, ge=-80, le=300)
    therapeutic_area: str | None = None


@router.post("/scenarios/run")
def run_scenario(body: ScenarioIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if body.cmo_id is None and body.demand_shock_pct == 0:
        raise HTTPException(422, "Choose a CMO outage and/or a demand shock")
    res = scenario.run(db, body.cmo_id, body.outage_weeks, body.demand_shock_pct, body.therapeutic_area)
    audit.record(db, user.username, user.role, "SCENARIO_RUN", "scenario", None,
                 {**body.model_dump(), "affected": res["affected_skus"], "incremental_loss": res["incremental_loss"]})
    return res


@router.get("/models")
def models(db: Session = Depends(get_db), user: User = Depends(current_user)):
    runs = db.scalars(select(ModelRun).order_by(ModelRun.trained_at.desc())).all()
    active = {}
    for r in runs:
        if r.is_active and r.model_name not in active:
            active[r.model_name] = {"version": r.version, "trained_at": r.trained_at.isoformat(), "metrics": r.metrics}
    return {"active": active, "history": [{"model": r.model_name, "version": r.version, "trained_at": r.trained_at.isoformat(),
                                           "active": r.is_active} for r in runs[:20]]}


@router.post("/models/retrain")
def retrain(db: Session = Depends(get_db), user: User = Depends(require_roles("admin"))):
    path = settings.artifacts_dir / "training_snapshots.csv"
    if not path.exists():
        raise HTTPException(409, "No training snapshot file; run the seed script")
    training = pd.read_csv(path)
    meta = {"shortfall_weeks_given_backorder": backorder_model.load()["metrics"].get("shortfall_weeks_given_backorder", 2.0)}
    bo = backorder_model.train(training, meta)
    demand = pd.DataFrame(db.execute(select(WeeklyDemand.product_id, WeeklyDemand.week_start, WeeklyDemand.demand_units)).all(),
                          columns=["product_id", "week_start", "demand_units"])
    products = pd.DataFrame(db.execute(select(Product.id, Product.therapeutic_area)).all(), columns=["id", "therapeutic_area"])
    fm = forecast_model.train(demand, products, settings.forecast_weeks)
    from datetime import datetime, timezone
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    for r in db.scalars(select(ModelRun).where(ModelRun.is_active.is_(True))):
        r.is_active = False
    db.add(ModelRun(model_name="backorder_risk", version=bo["version"], trained_at=now, metrics=bo, is_active=True))
    db.add(ModelRun(model_name="demand_forecast", version=bo["version"].replace("bo-", "fc-"), trained_at=now, metrics=fm, is_active=True))
    db.commit()
    audit.record(db, user.username, user.role, "MODEL_TRAINED", "model", bo["version"],
                 {"roc_auc": bo["model"]["roc_auc"], "forecast_wape": fm["wape"]["model"]})
    sc = risk_engine.score_all(db)
    return {"backorder": bo["model"], "forecast_wape": fm["wape"], **sc}


@router.get("/roi/defaults")
def roi_defaults(user: User = Depends(current_user)):
    return {"defaults": finance.ROI_DEFAULTS, "result": finance.roi({}), "action_assumptions": finance.ACTION_ASSUMPTIONS}


@router.post("/roi/calculate")
def roi_calc(inputs: dict, user: User = Depends(current_user)):
    try:
        return finance.roi(inputs)
    except (TypeError, ValueError) as e:
        raise HTTPException(422, f"Invalid input: {e}")


@router.get("/audit")
def audit_list(limit: int = 200, action: str | None = None, db: Session = Depends(get_db),
               user: User = Depends(require_roles("admin", "qa", "planner", "executive"))):
    q = select(AuditLog).order_by(AuditLog.id.desc()).limit(min(limit, 1000))
    if action:
        q = q.where(AuditLog.action == action)
    return {"items": [{"id": a.id, "ts": a.ts.isoformat() + "Z", "username": a.username, "role": a.role, "action": a.action,
                       "entity": a.entity, "entity_id": a.entity_id, "details": a.details, "hash": a.hash[:16]} for a in db.scalars(q)]}


@router.get("/audit/verify")
def audit_verify(db: Session = Depends(get_db), user: User = Depends(current_user)):
    return audit.verify(db)


@router.get("/system")
def system(user: User = Depends(current_user)):
    return {"app": settings.app_name, "database": settings.database_url.split(":")[0], "llm": llm.provider_name(),
            "horizon_weeks": settings.horizon_weeks, "forecast_weeks": settings.forecast_weeks,
            "thresholds": {"high": settings.high_risk_threshold, "medium": settings.medium_risk_threshold},
            "data_notice": "All data is synthetic, generated by app/data/generator.py. No company data is used."}

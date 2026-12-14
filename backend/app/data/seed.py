"""Build the demo database end to end:  python -m app.data.seed [--reset]

1. generate the synthetic supply network      3. train + evaluate both ML models
2. load it into the database                  4. score every SKU and let the agent draft recommendations
"""
from __future__ import annotations

import argparse
import logging
import time
from datetime import datetime, timezone

from sqlalchemy import func, insert, select

from .. import audit
from ..config import settings
from ..db import Base, SessionLocal, engine
from ..ml import backorder_model, forecast_model
from ..models import (CMO, InventorySnapshot, ModelRun, Product, PurchaseOrder, QualityEvent, User, WeeklyDemand)
from ..security import hash_password
from ..services import agent, risk_engine
from .generator import generate

log = logging.getLogger("supplyguard.seed")

DEMO_USERS = [
    ("admin", "Avery Director", "admin", "admin123"),
    ("planner", "Priya Planner", "planner", "planner123"),
    ("qa", "Quinn QA Lead", "qa", "qa123"),
    ("exec", "Evan Executive", "executive", "exec123"),
]


def is_seeded() -> bool:
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        return (db.scalar(select(func.count(Product.id))) or 0) > 0 and backorder_model.MODEL_PATH.exists()


def seed(reset: bool = False) -> dict:
    t0 = time.time()
    if reset:
        Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    world = generate(seed=settings.seed, n_skus=settings.n_skus_target, n_weeks=settings.history_weeks,
                     horizon=settings.horizon_weeks)
    world.training.to_csv(settings.artifacts_dir / "training_snapshots.csv", index=False)
    with SessionLocal() as db:
        db.execute(insert(CMO), world.cmos.to_dict("records"))
        db.execute(insert(Product), [{**r, "secondary_cmo_id": (int(r["secondary_cmo_id"]) if r["secondary_cmo_id"] == r["secondary_cmo_id"] and r["secondary_cmo_id"] is not None else None)}
                                     for r in world.products.to_dict("records")])
        db.execute(insert(WeeklyDemand), world.demand.to_dict("records"))
        db.execute(insert(InventorySnapshot), [dict(r, as_of=world.anchor, source="synthetic") for r in world.inventory.to_dict("records")])
        po_recs = world.pos.to_dict("records")
        for r in po_recs:
            if r["received_date"] != r["received_date"]:  # NaN -> None
                r["received_date"] = None
        db.execute(insert(PurchaseOrder), po_recs)
        q = world.quality.to_dict("records")
        for r in q:
            r["product_id"] = int(r["product_id"]) if r["product_id"] == r["product_id"] and r["product_id"] is not None else None
        db.execute(insert(QualityEvent), q)
        for u, name, role, pw in DEMO_USERS:
            db.add(User(username=u, full_name=name, role=role, password_hash=hash_password(pw)))
        db.commit()
        audit.record(db, "system", "system", "DATA_LOADED", "dataset", world.meta["seed"],
                     {"skus": world.meta["n_skus"], "weeks": world.n_weeks, "source": "synthetic generator"})

        bo = backorder_model.train(world.training, world.meta)
        fm = forecast_model.train(world.demand, world.products, settings.forecast_weeks)
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        db.add(ModelRun(model_name="backorder_risk", version=bo["version"], trained_at=now, metrics=bo, is_active=True))
        db.add(ModelRun(model_name="demand_forecast", version=bo["version"].replace("bo-", "fc-"), trained_at=now, metrics=fm, is_active=True))
        db.commit()
        audit.record(db, "system", "system", "MODEL_TRAINED", "model", bo["version"],
                     {"roc_auc": bo["model"]["roc_auc"], "pr_auc": bo["model"]["pr_auc"], "forecast_wape": fm["wape"]["model"]})
        sc = risk_engine.score_all(db)
        audit.record(db, "system", "system", "PORTFOLIO_SCORED", "risk_scores", None, sc)
        rec = agent.generate(db, user="system")
        audit.record(db, "system", "system", "RECOMMENDATIONS_GENERATED", "recommendations", None, rec)
    out = {"seconds": round(time.time() - t0, 1), "meta": world.meta, "backorder_auc": bo["model"]["roc_auc"],
           "forecast_wape": fm["wape"], **sc, **rec}
    log.info("seed complete", extra={"summary": out})
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--reset", action="store_true", help="drop and recreate all tables")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO)
    print(seed(reset=args.reset))

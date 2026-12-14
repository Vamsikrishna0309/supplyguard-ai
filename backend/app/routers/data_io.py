"""Data upload (CSV) and report export (CSV / PDF)."""
import csv
import io
from datetime import date, datetime

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response, StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import audit
from ..db import get_db
from ..models import InventorySnapshot, Product, RiskScore, User
from ..security import current_user, require_roles
from ..services import analytics, reports, risk_engine

router = APIRouter(prefix="/api", tags=["data"])
REQUIRED = ["sku_code", "on_hand", "quarantine"]
MAX_BYTES = 2_000_000


@router.get("/data/template")
def template(db: Session = Depends(get_db), user: User = Depends(current_user)):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(REQUIRED)
    for inv, p in db.execute(select(InventorySnapshot, Product).join(Product, Product.id == InventorySnapshot.product_id)
                             .order_by(Product.sku_code)).all():
        w.writerow([p.sku_code, inv.on_hand, inv.quarantine])
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=inventory_snapshot_template.csv"})


@router.post("/data/upload/inventory")
async def upload_inventory(file: UploadFile = File(...), db: Session = Depends(get_db),
                           user: User = Depends(require_roles("admin", "planner"))):
    raw = await file.read()
    if len(raw) > MAX_BYTES:
        raise HTTPException(413, "File too large (max 2 MB)")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(422, "File must be UTF-8 CSV")
    reader = csv.DictReader(io.StringIO(text))
    cols = [c.strip().lower() for c in (reader.fieldnames or [])]
    missing = [c for c in REQUIRED if c not in cols]
    if missing:
        raise HTTPException(422, f"Missing required columns: {', '.join(missing)}")
    skus = {p.sku_code: p.id for p in db.scalars(select(Product))}
    inv = {i.product_id: i for i in db.scalars(select(InventorySnapshot))}
    errors, updates = [], []
    for n, row in enumerate(reader, start=2):
        row = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
        code = row.get("sku_code", "")
        if code not in skus:
            errors.append({"line": n, "error": f"Unknown SKU '{code}'"})
            continue
        try:
            oh, qa = int(float(row["on_hand"])), int(float(row["quarantine"]))
            if oh < 0 or qa < 0:
                raise ValueError
        except ValueError:
            errors.append({"line": n, "error": "on_hand and quarantine must be non-negative numbers"})
            continue
        updates.append((skus[code], oh, qa))
    if errors and len(errors) > 0.2 * max(len(updates) + len(errors), 1):
        audit.record(db, user.username, user.role, "UPLOAD_REJECTED", "inventory", file.filename, {"errors": len(errors)})
        return {"accepted": False, "updated": 0, "errors": errors[:50], "message": "More than 20% of rows invalid; nothing was changed."}
    changed = 0
    for pid, oh, qa in updates:
        i = inv[pid]
        if i.on_hand != oh or i.quarantine != qa:
            i.on_hand, i.quarantine, i.source = oh, qa, f"upload:{user.username}"
            changed += 1
    db.commit()
    audit.record(db, user.username, user.role, "INVENTORY_UPLOADED", "inventory", file.filename,
                 {"rows": len(updates), "changed": changed, "errors": len(errors)})
    sc = risk_engine.score_all(db)
    return {"accepted": True, "rows": len(updates), "updated": changed, "errors": errors[:50], "rescored": sc}


@router.get("/reports/risk-register.csv")
def risk_register(db: Session = Depends(get_db), user: User = Depends(current_user)):
    rows = [analytics.sku_row(rs, p) for rs, p in db.execute(select(RiskScore, Product).join(Product, Product.id == RiskScore.product_id)
                                                            .order_by(RiskScore.expected_exposure.desc())).all()]
    buf = io.StringIO()
    if rows:
        w = csv.DictWriter(buf, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    audit.record(db, user.username, user.role, "REPORT_EXPORTED", "report", "risk-register.csv", {"rows": len(rows)})
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": f"attachment; filename=risk_register_{date.today()}.csv"})


@router.get("/reports/executive.pdf")
def executive_pdf(db: Session = Depends(get_db), user: User = Depends(current_user)):
    pdf = reports.executive_pdf(db, user.full_name)
    audit.record(db, user.username, user.role, "REPORT_EXPORTED", "report", "executive.pdf", {})
    return StreamingResponse(io.BytesIO(pdf), media_type="application/pdf",
                             headers={"Content-Disposition": f"attachment; filename=supply_risk_brief_{date.today()}.pdf"})

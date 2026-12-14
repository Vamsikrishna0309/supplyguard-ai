"""Tamper-evident audit trail (hash chain).

Each entry's hash = SHA-256(previous hash + canonical JSON of the entry). Editing or deleting any historical row
breaks every hash after it, which /api/audit/verify detects. This supports ALCOA+ data-integrity principles
(attributable, contemporaneous, original, accurate). It is a design control, not a validated Part 11 system.
"""
from __future__ import annotations

import hashlib
import json
import threading
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import AuditLog

GENESIS = "0" * 64
_lock = threading.Lock()


def _digest(prev: str, ts: datetime, username: str, role: str, action: str, entity: str, entity_id, details) -> str:
    body = json.dumps({"ts": ts.isoformat(), "u": username, "r": role, "a": action, "e": entity, "id": entity_id,
                       "d": details}, sort_keys=True, default=str)
    return hashlib.sha256((prev + body).encode()).hexdigest()


def record(db: Session, username: str, role: str, action: str, entity: str, entity_id=None, details: dict | None = None,
           commit: bool = True) -> AuditLog:
    with _lock:
        last = db.scalar(select(AuditLog).order_by(AuditLog.id.desc()).limit(1))
        prev = last.hash if last else GENESIS
        ts = datetime.now(timezone.utc).replace(tzinfo=None, microsecond=0)
        details = json.loads(json.dumps(details or {}, default=str))
        eid = str(entity_id) if entity_id is not None else None
        h = _digest(prev, ts, username, role, action, entity, eid, details)
        row = AuditLog(ts=ts, username=username, role=role, action=action, entity=entity, entity_id=eid,
                       details=details, prev_hash=prev, hash=h)
        db.add(row)
        if commit:
            db.commit()
        else:
            db.flush()
        return row


def verify(db: Session) -> dict:
    prev = GENESIS
    n = 0
    for row in db.scalars(select(AuditLog).order_by(AuditLog.id)):
        expected = _digest(prev, row.ts, row.username, row.role, row.action, row.entity, row.entity_id, row.details)
        if row.prev_hash != prev or row.hash != expected:
            return {"valid": False, "entries_checked": n, "broken_at_id": row.id}
        prev = row.hash
        n += 1
    return {"valid": True, "entries_checked": n, "head_hash": prev}

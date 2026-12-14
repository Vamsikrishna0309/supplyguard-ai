import io

from sqlalchemy import update


def test_auth_required_and_bad_login(client):
    assert client.get("/api/dashboard/summary").status_code == 401
    assert client.post("/api/auth/login", json={"username": "planner", "password": "nope"}).status_code == 401


def test_dashboard_and_skus(client, execu):
    s = client.get("/api/dashboard/summary", headers=execu).json()
    k = s["kpis"]
    assert k["skus_total"] == k["high_risk"] + k["medium_risk"] + k["low_risk"]
    assert 0 < k["fill_rate_13w"] <= 100
    items = client.get("/api/skus?sort=probability", headers=execu).json()["items"]
    probs = [i["prob_backorder"] for i in items]
    assert probs == sorted(probs, reverse=True)
    d = client.get(f"/api/skus/{items[0]['id']}", headers=execu).json()
    assert len(d["forecast"]) == 12 and d["risk"]["drivers"]
    assert client.get("/api/skus/999999", headers=execu).status_code == 404


def test_rbac(client, execu, planner):
    assert client.post("/api/recommendations/generate", headers=execu).status_code == 403
    assert client.post("/api/models/retrain", headers=planner).status_code == 403
    assert client.post("/api/recommendations/generate", headers=planner).status_code == 200


def test_approval_workflow_with_esignature(client, planner, qa):
    recs = client.get("/api/recommendations?status=pending", headers=planner).json()["items"]
    rec = next(r for r in recs if r["approver_role"] == "planner")
    url = f"/api/recommendations/{rec['id']}/decision"
    assert client.post(url, headers=qa, json={"decision": "approve", "password": "qa123"}).status_code == 403
    assert client.post(url, headers=planner, json={"decision": "approve", "password": "wrong"}).status_code == 401
    assert client.post(url, headers=planner, json={"decision": "reject", "comment": "", "password": "planner123"}).status_code == 422
    r = client.post(url, headers=planner, json={"decision": "approve", "comment": "ok", "password": "planner123"})
    assert r.status_code == 200 and r.json()["status"] == "approved" and r.json()["decided_by"] == "planner"
    assert client.post(url, headers=planner, json={"decision": "approve", "password": "planner123"}).status_code == 409
    log = client.get("/api/audit?action=RECOMMENDATION_APPROVED", headers=planner).json()["items"]
    assert any(a["entity_id"] == str(rec["id"]) for a in log)


def test_audit_chain_detects_tampering(client, admin):
    assert client.get("/api/audit/verify", headers=admin).json()["valid"] is True
    from app.db import SessionLocal
    from app.models import AuditLog
    with SessionLocal() as db:
        first = db.query(AuditLog).order_by(AuditLog.id).first()
        original = dict(first.details)
        db.execute(update(AuditLog).where(AuditLog.id == first.id).values(details={"tampered": True}))
        db.commit()
    v = client.get("/api/audit/verify", headers=admin).json()
    assert v["valid"] is False and v["broken_at_id"] == first.id
    with SessionLocal() as db:
        db.execute(update(AuditLog).where(AuditLog.id == first.id).values(details=original))
        db.commit()
    assert client.get("/api/audit/verify", headers=admin).json()["valid"] is True


def test_inventory_upload(client, planner, execu):
    bad = client.post("/api/data/upload/inventory", headers=planner, files={"file": ("x.csv", b"sku,qty\nA,1\n", "text/csv")})
    assert bad.status_code == 422
    tpl = client.get("/api/data/template", headers=planner).text.splitlines()
    sku = tpl[1].split(",")[0]
    body = f"sku_code,on_hand,quarantine\n{sku},123457,0\n" + "\n".join(tpl[2:20]) + "\nNOPE-1,5,0\n"
    r = client.post("/api/data/upload/inventory", headers=planner, files={"file": ("inv.csv", body.encode(), "text/csv")})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["accepted"] and j["updated"] >= 1 and j["errors"][0]["error"].startswith("Unknown SKU")
    assert client.post("/api/data/upload/inventory", headers=execu, files={"file": ("x.csv", body.encode(), "text/csv")}).status_code == 403


def test_scenario_outage_increases_loss(client, planner):
    cmos = client.get("/api/cmos", headers=planner).json()["items"]
    busiest = max(cmos, key=lambda c: c["skus_primary"])
    r = client.post("/api/scenarios/run", headers=planner, json={"cmo_id": busiest["id"], "outage_weeks": 8})
    assert r.status_code == 200
    j = r.json()
    assert j["affected_skus"] >= busiest["skus_primary"] and j["incremental_loss"] >= 0
    assert client.post("/api/scenarios/run", headers=planner, json={}).status_code == 422


def test_roi_and_reports(client, execu):
    roi = client.post("/api/roi/calculate", headers=execu, json={"annual_net_revenue_usd": 100_000_000}).json()
    assert roi["annual_benefit"] > 0 and roi["inputs"]["annual_net_revenue_usd"] == 100_000_000
    pdf = client.get("/api/reports/executive.pdf", headers=execu)
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"
    csv = client.get("/api/reports/risk-register.csv", headers=execu)
    assert csv.status_code == 200 and csv.text.startswith("id,sku_code")


def test_health_and_metrics(client):
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/metrics").json()["total_requests"] > 0


def test_outlook_reconciles_with_risk_scores(client, execu):
    o = client.get("/api/dashboard/outlook", headers=execu).json()
    k = client.get("/api/dashboard/summary", headers=execu).json()["kpis"]
    assert len(o["weeks"]) == 12
    cum = [w["cumulative_exposure"] for w in o["weeks"]]
    assert cum == sorted(cum)
    assert abs(o["total"] - k["expected_exposure_12w"]) <= max(1.0, 0.001 * k["expected_exposure_12w"])


def test_grounded_ask(client, execu):
    r = client.post("/api/dashboard/ask", headers=execu, json={"question": "Which products may run out within four weeks?"}).json()
    assert r["intent"] == "stockouts" and all(x["projected_stockout_week"] < 4 for x in r["rows"]) and r["sources"]
    r = client.post("/api/dashboard/ask", headers=execu, json={"question": "Which manufacturers require immediate attention?"}).json()
    assert r["intent"] == "cmos" and r["rows"]
    r = client.post("/api/dashboard/ask", headers=execu, json={"question": "What mitigation actions are pending?"}).json()
    assert r["intent"] == "pending"
    r = client.post("/api/dashboard/ask", headers=execu, json={"question": "What's the weather in Paris?"}).json()
    assert r["intent"] == "unsupported" and r["suggestions"]
    assert client.post("/api/dashboard/ask", json={"question": "hi there"}).status_code == 401

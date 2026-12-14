"""Test configuration: an isolated SQLite DB + artifacts dir and a smaller synthetic portfolio (fast)."""
import os
import tempfile

_tmp = tempfile.mkdtemp(prefix="sg_test_")
os.environ.update({
    "DATABASE_URL": f"sqlite:///{_tmp}/test.db",
    "ARTIFACTS_DIR": f"{_tmp}/artifacts",
    "N_SKUS": "80",
    "AUTO_SEED": "0",
    "LLM_PROVIDER": "template",
    "SEED": "7",
})

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402


@pytest.fixture(scope="session")
def seeded():
    from app.data.seed import seed
    return seed(reset=True)


@pytest.fixture(scope="session")
def client(seeded):
    from app.main import app
    with TestClient(app) as c:
        yield c


def _token(client, user, pw):
    r = client.post("/api/auth/login", json={"username": user, "password": pw})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="session")
def planner(client):
    return _token(client, "planner", "planner123")


@pytest.fixture(scope="session")
def qa(client):
    return _token(client, "qa", "qa123")


@pytest.fixture(scope="session")
def execu(client):
    return _token(client, "exec", "exec123")


@pytest.fixture(scope="session")
def admin(client):
    return _token(client, "admin", "admin123")

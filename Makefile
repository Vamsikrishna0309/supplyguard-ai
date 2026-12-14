# SupplyGuard AI - common tasks (macOS / Linux)
PY ?= python3

setup:            ## create venv, install backend + frontend deps
	$(PY) -m venv .venv && . .venv/bin/activate && pip install -r backend/requirements.txt
	cd frontend && npm install

seed:             ## regenerate synthetic data, retrain models, re-score (≈30 s)
	. .venv/bin/activate && cd backend && python -m app.data.seed --reset

api:              ## run the API on :8000 (auto-seeds on first start)
	. .venv/bin/activate && cd backend && uvicorn app.main:app --reload --port 8000

web:              ## run the React UI on :5173 (proxies /api to :8000)
	cd frontend && npm run dev

test:             ## backend test suite
	. .venv/bin/activate && cd backend && python -m pytest

docker:           ## full stack with PostgreSQL on http://localhost:8080
	docker compose up --build

.PHONY: setup seed api web test docker

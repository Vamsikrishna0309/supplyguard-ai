#!/usr/bin/env bash
# One-shot local launcher for macOS (no Docker needed). Starts API on :8000 and UI on :5173.
set -euo pipefail
cd "$(dirname "$0")"
command -v python3 >/dev/null || { echo "Install Python 3.11+ (brew install python@3.12)"; exit 1; }
command -v npm >/dev/null || { echo "Install Node 20+ (brew install node)"; exit 1; }
[ -d .venv ] || python3 -m venv .venv
source .venv/bin/activate
pip install -q -r backend/requirements.txt
(cd frontend && [ -d node_modules ] || npm install --silent)
(cd backend && uvicorn app.main:app --port 8000) &
API=$!
trap 'kill $API 2>/dev/null' EXIT
echo "Waiting for API (first start generates data + trains models, ~30-60 s)..."
until curl -sf localhost:8000/health >/dev/null; do sleep 2; done
echo "Open http://localhost:5173  (login: planner / planner123)"
cd frontend && npm run dev

# SupplyGuard AI

**Pharmaceutical Supply Chain Intelligence.** A working prototype of a supply-continuity control tower for a generics portfolio that is manufactured through contract manufacturers (CMOs).

It predicts which SKUs will stock out in the next 8 weeks, explains why, prices the risk in dollars, simulates disruptions on a digital twin of inventory, and proposes mitigations that a person approves with an e-signature.

![Executive command center](docs/screenshots/02_command_center.png)

> **Independent prototype on synthetic data.** Every number in the app comes from a supply-network simulator in this repository. Molecule names are real generic names; SKUs, manufacturers ("CMO Alpha" …), prices, volumes, contracts and locations are fictitious. It is not an official product of any company and it is a decision-support prototype, not a validated system. Map locations are city-level and supply routes are illustrative.

| | |
|---|---|
| [Quick start](#quick-start) | MacBook, GitHub Codespaces, Docker |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Frontend and backend architecture, data flow, design system |
| [docs/TECHNICAL_OVERVIEW.md](docs/TECHNICAL_OVERVIEW.md) | Models, digital twin, mitigation engine, ROI model |
| [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) | 5-minute walkthrough |
| [docs/screenshots/](docs/screenshots/) | Screens of every major page |

---

## The business problem

A generics company that outsources manufacturing carries hundreds of SKUs across dozens of external sites. Shortages usually start as weak signals: a CMO slipping on delivery dates, a quality event, a batch stuck in QA release, demand drifting up. Planners see these in separate systems and react when stock is already low. Each stock-out costs margin, failure-to-supply penalties and customer trust.

SupplyGuard AI joins those signals into one view, puts a probability and a dollar value on each SKU, and shows which action protects the most value for the least cost.

## What it does

| Page | What you can do | Backed by |
|---|---|---|
| **Executive Overview** | KPIs with trends, 3D supply-risk globe, briefing on the most critical manufacturer, 12-week exposure outlook, risk-ranked products | `/api/dashboard/summary`, `/brief`, `/outlook`, `/api/cmos`, `/api/skus` |
| **Global Supply Network** | 3D digital twin of the CMO network (2D map fallback), filters by risk and country, per-site drill-down | `/api/cmos`, `/api/cmos/{id}` |
| **Risk Explorer** | Filter, sort and search all SKUs; table, card and heatmap views; CSV export | `/api/skus` |
| **Product Intelligence** | Calibrated stock-out probability, demand forecast with P10–P90 band, inventory depletion, dollar breakdown, local drivers | `/api/skus/{id}` |
| **Manufacturer Network** | Transparent CMO risk index, OTIF vs risk map, delivery history | `/api/cmos` |
| **Scenario Simulator** | Shutdown, production delay, shipment delay, demand increase, combined; cascade, impact and mitigation | `/api/scenarios/run` |
| **AI Intelligence** | Six-stage workflow with the evidence, calculation and output of each stage; grounded Q&A over the portfolio | `/api/dashboard/ask`, `/api/risk/rescore`, `/api/recommendations/generate` |
| **Recommendations** | Ranked mitigations with evidence and alternatives; approve or reject with password e-signature | `/api/recommendations` |
| **Financial Impact** | Editable ROI assumptions, waterfall, sensitivity tornado, formulas | `/api/roi/calculate` |
| **Model Performance** | Metrics vs baselines, confusion matrix, calibration, feature importance, retraining | `/api/models` |
| **Reports** | Executive PDF, CSV risk register, inventory upload with row-level validation | `/api/reports/*`, `/api/data/*` |
| **Audit Trail** | Hash-chained log, one-click integrity verification, CSV export | `/api/audit`, `/api/audit/verify` |
| **Executive Demo** | Full-screen, nine-step guided story driven by live data (`/present`) | all of the above |

Nothing in the UI is hard-coded or randomly generated: every figure is computed by the API from the database. Where a value is a projection or uses placeholder assumptions (ROI inputs, action costs), the UI says so.

| | |
|---|---|
| ![Global network](docs/screenshots/03_global_network.png) | ![Scenario lab](docs/screenshots/06_scenario_lab.png) |
| ![AI intelligence](docs/screenshots/07_ai_intelligence.png) | ![Executive demo](docs/screenshots/13_executive_demo.png) |

## Architecture

```mermaid
flowchart LR
  SRC["ERP / QMS extracts<br/>(synthetic simulator in demo)"] --> ING["Ingestion + validation"] --> DB[("PostgreSQL / SQLite")]
  DB --> FE["Feature builder<br/>(shared train/serve)"]
  FE --> BO["Backorder model<br/>GBM + isotonic calibration"]
  DB --> FC["Demand forecast<br/>global GBM"]
  BO --> TW["Inventory digital twin<br/>expected + adverse paths"]
  FC --> TW
  TW --> AG["Mitigation engine"]
  TW --> SC["Scenario engine"]
  AG -. narrative only .-> LLM["Local LLM (optional)"]
  AG --> APR["Human approval<br/>RBAC + e-signature"] --> AUD["Hash-chained audit log"]
  BO & TW & AG & SC & AUD --> API["FastAPI REST"]
  API --> UI["React 19 SPA<br/>TanStack Query · Recharts · three.js"]
```

The frontend is a single-page app that talks only to the REST API. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the component structure, state management, the 3D globe and the design system.

## Machine-learning methodology

- **Stock-out classifier.** Histogram gradient boosting with isotonic calibration predicts whether a SKU will miss more than 5% of weekly demand within 8 weeks, from 17 point-in-time features (cover, open POs, CMO delivery performance, quality events, demand trend…). One feature function serves training and scoring, which prevents training/serving skew.
- **Temporal validation.** Train on weeks < 68, test on weeks ≥ 76, with an 8-week purge gap so labels cannot leak across the split. Compared on the same test set with logistic regression and the planner rule "weeks of supply < 4".
- **Demand forecast.** A global gradient-boosting model with quantile bands, benchmarked against moving-average and seasonal-naive forecasts.
- **Digital twin.** Projects weekly on-hand on an expected and an adverse path (CMO delay applied), from stock, open POs and the forecast.
- **Dollar exposure.** `exposure = P × adverse-path loss + (1 − P) × expected-path loss`, where `loss = shortfall units × (net price − unit cost) + failure-to-supply penalty`.
- **CMO risk index.** A transparent weighted formula, not ML (about 20 sites is too few to learn from): 35% late deliveries, 20% average delay, 20% quality events, 15% critical events, 10% last inspection outcome.
- **Mitigation engine.** Generates feasible actions per SKU (expedite PO, bridge order from an alternate CMO, QA priority release, allocation), re-simulates each in the twin and keeps actions whose avoided loss exceeds their cost, ranked by net benefit. An optional local LLM may rewrite the rationale; it never computes a number or makes a decision.

### Results (seed 42, temporal holdout, 5,040 SKU-weeks)

| Approach | ROC-AUC | PR-AUC | Precision | Recall | Brier ↓ |
|---|---|---|---|---|---|
| **SupplyGuard GBM + calibration** | **0.953** | **0.836** | **0.808** | 0.670 | **0.047** |
| Logistic regression | 0.946 | 0.809 | 0.757 | 0.675 | 0.051 |
| Planner rule: cover < 4 weeks | 0.881 | 0.586 | 0.526 | 0.648 | 0.086 |

These are results on synthetic data. They show the method works end to end, not how it would perform on real history.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 8, Tailwind CSS v4, React Router 7, TanStack Query 5, Zustand, Motion, Recharts 3, three.js + React Three Fiber + drei, React Hook Form, lucide-react, Geist fonts (self-hosted) |
| Backend | Python 3.11+, FastAPI, SQLAlchemy 2, scikit-learn, pandas, ReportLab |
| Data | SQLite (local) or PostgreSQL 16 (Docker) |
| Auth | JWT, PBKDF2 password hashing, role-based access enforced server-side |
| Testing | pytest, Vitest, Playwright |
| Delivery | Docker Compose (Postgres + API + nginx), Dev Container for Codespaces |

---

## Quick start

### Option A: GitHub Codespaces (no local install)

1. On the repository page choose **Code → Codespaces → Create codespace** on this branch. The dev container installs Python and Node dependencies.
2. In one terminal start the API (the first start generates the synthetic data and trains the models, about 30–60 s):
   ```bash
   source .venv/bin/activate && cd backend && uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
3. In a second terminal start the UI:
   ```bash
   cd frontend && npm run dev
   ```
4. Open the **Ports** tab and open the forwarded port **5173**. The UI proxies `/api` to port 8000 inside the codespace, so port 8000 can stay private.

If you create the codespace without the dev container, run `python3 -m venv .venv && .venv/bin/pip install -r backend/requirements.txt && (cd frontend && npm ci)` first.

### Option B: MacBook or Linux, no Docker

Requirements: Python 3.11+ and Node 20+ (`brew install python@3.12 node`).

```bash
./run_local.sh            # installs dependencies, starts the API on :8000 and the UI on :5173
```

Or step by step:

```bash
make setup                # venv + pip install + npm install
make api                  # terminal 1 → http://localhost:8000/docs
make web                  # terminal 2 → http://localhost:5173
```

The installed footprint is roughly 1 GB (Python packages plus `node_modules`). If disk space is tight, use Codespaces.

### Option C: Docker (PostgreSQL)

```bash
cp .env.example .env      # optional: change secrets
docker compose up --build # → http://localhost:8080
```

Three containers: `db` (Postgres 16), `api` (FastAPI, seeds on first boot) and `web` (nginx serving the built UI and proxying `/api`).

### Demo accounts

| User | Password | Role | Can |
|---|---|---|---|
| `planner` | `planner123` | Supply planner | Re-score, run the mitigation engine, approve supply actions, upload data |
| `qa` | `qa123` | QA lead | Approve QA-prioritisation actions |
| `admin` | `admin123` | Director | Everything, including actions ≥ $25K and model retraining |
| `exec` | `exec123` | Executive | Read-only dashboards, scenarios, ROI and reports |

### Optional: local LLM narratives

```bash
brew install ollama && ollama serve & ollama pull llama3.1:8b
```

The API detects Ollama at `localhost:11434`. Without it, a deterministic template writer is used and the UI labels the text `template`.

### Keyboard shortcuts

`⌘K` or `/` search · `g o` overview · `g n` network · `g r` risk · `g s` scenarios · `g i` intelligence · `g a` approvals. In the executive demo: `→`/`Space` next, `←` back, `F` fullscreen, `R` restart, `Esc` exit.

---

## API

Interactive OpenAPI docs are at `http://localhost:8000/docs`. All endpoints except login and health require a bearer token.

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/login` · `GET /api/auth/me` |
| Dashboard | `GET /api/dashboard/summary` · `GET /api/dashboard/brief` · `GET /api/dashboard/outlook` · `POST /api/dashboard/ask` · `GET /api/dashboard/ask/suggestions` |
| Products | `GET /api/skus` · `GET /api/skus/{id}` |
| Manufacturers | `GET /api/cmos` · `GET /api/cmos/{id}` |
| Risk and scenarios | `POST /api/risk/rescore` · `POST /api/scenarios/run` |
| Recommendations | `GET /api/recommendations` · `POST /api/recommendations/generate` · `POST /api/recommendations/{id}/decision` · `POST /api/recommendations/{id}/narrative` |
| Models | `GET /api/models` · `POST /api/models/retrain` |
| Finance | `GET /api/roi/defaults` · `POST /api/roi/calculate` |
| Data and reports | `GET /api/data/template` · `POST /api/data/upload/inventory` · `GET /api/reports/risk-register.csv` · `GET /api/reports/executive.pdf` |
| Governance | `GET /api/audit` · `GET /api/audit/verify` · `GET /api/system` |
| Ops | `GET /health` · `GET /metrics` |

New in this version:

- `GET /api/dashboard/outlook`: weekly and cumulative 12-week exposure, reconciled with the sum of SKU exposures.
- `POST /api/dashboard/ask`: grounded questions over the portfolio ("Which products may run out in 4 weeks?", "Why is CMO Xi high risk?"). A rule-based intent parser answers from database queries only and returns the rows, sources and calculation behind every answer; it says so when a question is outside what the data can answer.
- `GET /api/models` now also reports accuracy and the confusion matrix.

## Testing

```bash
make test                         # backend: 19 pytest tests (data, ML, twin, API, RBAC, e-signature, audit tamper, upload)
cd frontend
npm run lint                      # oxlint
npm test                          # Vitest unit tests (geo projection, formatting)
npm run typecheck                 # TypeScript check of src/lib
npm run build                     # production build
npm run e2e                       # Playwright smoke test (needs API + UI running)
```

`npm run e2e` signs in through the real login form, visits all 14 routes at 1512×945, 1280×800, 834×1112 and 390×844, and fails on console errors, uncaught exceptions, API 5xx responses or horizontal overflow. It also checks that the executive role cannot sign approvals. It uses Playwright's Chromium (`npx playwright install chromium`) or an installed Chrome via `CHROME_PATH=/path/to/chrome`. `npm run screenshot -- /risk out.png` captures a single page.

## Configuration

Copy [.env.example](.env.example) to `.env`. Variables: `DATABASE_URL` · `JWT_SECRET` · `JWT_MINUTES` · `ARTIFACTS_DIR` · `SEED` · `N_SKUS` · `HIGH_RISK` · `MEDIUM_RISK` · `LLM_PROVIDER` (`auto`/`ollama`/`template`) · `OLLAMA_URL` · `OLLAMA_MODEL` · `AUTO_SEED` · `CORS_ORIGINS` · `VITE_API_PROXY` (frontend dev server).

## Project structure

```
backend/
  app/
    main.py, config.py, db.py, models.py, security.py, audit.py
    data/        catalog, supply-network simulator, seed pipeline
    ml/          features, backorder classifier, demand forecaster
    services/    digital twin, risk engine, mitigation engine, scenarios, analytics,
                 finance, outlook, grounded Q&A, LLM client, PDF reports
    routers/     auth, dashboard, skus, cmos, recommendations, operations, data_io
  tests/
frontend/
  src/
    pages/       one file per route
    components/  app shell, UI kit, KPI cards, dialogs, globe/ (3D + 2D fallback)
    lib/         API hooks, stores, formatting, geo projection, domain formulas
  public/textures/  Earth textures (self-hosted, works offline)
  e2e/          Playwright smoke test and screenshot tool
docs/           architecture, technical overview, demo script, screenshots
.devcontainer/  GitHub Codespaces configuration
```

## Data limitations

- Synthetic data cannot show real-world accuracy. The first step with real data would be a back-test on historical ERP extracts.
- The twin models one planned order per SKU; it does not replay full MRP logic.
- Manufacturer locations are city-level placeholders; flows to a single US distribution point are illustrative.
- Action costs and ROI inputs are placeholders to be replaced with finance-approved figures. "Avoided loss" is projected, not realised.
- Local demo accounts only; a production deployment would use SSO and a secrets manager.
- Approvals are recorded in the app's database; nothing is written to an ERP.

## Future improvements

- Connect to ERP and QMS extracts (purchase orders, inventory, batch release, deviations) and back-test the model on real history.
- Supplier-shared capacity and API (active ingredient) supply signals.
- Multi-echelon inventory (DCs, wholesalers) and lane-level transit risk.
- Scenario comparison saved server-side and shared across users.
- SSO, fine-grained permissions and a model-monitoring job for drift.

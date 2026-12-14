# SupplyGuard AI: technical overview

## 1. How it works

- **Data.** A discrete-event simulator (`backend/app/data/generator.py`) produces 2 years of weekly demand, purchase orders, receipts, QA release, batch rejections and quality events for 240 SKUs and 18 CMOs. Each CMO has a hidden "stressed" state that the model never sees; it must infer stress from observable signals, as a planner would. Labels (stock-out within the next 8 weeks) emerge from the simulation rather than from a formula.
- **Features (17).** Weeks of released, quarantined and pipeline supply; next promised receipt; open-PO lateness; CMO on-time-in-full and average delay (26 weeks); CMO quality and critical events; SKU batch rejections; demand trend and volatility; single-source flag; API-country risk; lead time; number of competitors. One function computes features for both training and serving, so the two cannot drift apart.
- **Backorder-risk model.** `HistGradientBoostingClassifier` with isotonic calibration. Validation is a temporal holdout with an 8-week purge gap. On the reference dataset (seed 42), ROC-AUC is 0.953 (weeks-of-supply rule: 0.881; logistic regression: 0.946), PR-AUC 0.836 (rule: 0.586) and Brier score 0.047 (rule: 0.087). A weekly review list of the top 20 SKUs catches 59% of real stock-outs, against 45% for the rule.
- **Explainability.** Global: permutation importance. Per SKU: baseline substitution, where each feature is set to the portfolio median and the change in probability is measured. It is deterministic, model-agnostic and simple to explain.
- **Demand forecast.** A global gradient-boosted regressor on scale-free lags with week-of-year seasonality forecasts 12 weeks recursively, with an 80% interval from holdout residuals. WAPE is 26.4%, against 26.9% for an 8-week moving average and 32.6% for seasonal naive. Weekly generic demand is noisy, so most of the value comes from the risk model rather than the forecast.
- **Inventory digital twin.** A deterministic weekly projection on two paths:
  - *Expected:* mean demand, with each CMO's average delay.
  - *Adverse:* cumulative-P90 demand, each CMO's P90 delay, and one extra week of QA release.

  Exposure = P × adverse loss + (1 − P) × expected loss, where loss = lost gross margin + failure-to-supply penalty.
- **Mitigation agent.** The agent works in steps:
  1. Read the risk score and its drivers.
  2. Propose the actions master data allows: expedite, alternate CMO, QA prioritisation, allocation.
  3. Simulate each action in the twin.
  4. Keep the actions whose avoided loss exceeds their cost, and rank them.
  5. Explain the result and route it to the approver role. Actions costing $25K or more go to a director.

  The planner is deterministic, so its output is reproducible and testable. The optional local LLM (Ollama) only rewrites the explanation text.
- **Platform.**
  - FastAPI, SQLAlchemy 2, PostgreSQL (SQLite locally).
  - JWT and role-based access, PBKDF2 password hashing, re-authentication for e-signatures, and a SHA-256 hash-chained audit log.
  - JSON logs with request IDs, plus `/metrics` and `/health`.
  - PDF and CSV reports; CSV upload with row-level validation.
  - React, Tailwind and Recharts UI; Docker Compose; 17 automated tests.

## 2. Workflow before and after

| Step | Typical manual process | With SupplyGuard |
|---|---|---|
| Find at-risk SKUs | Export stock and PO reports to Excel and sort by weeks of supply | A list ranked by dollar exposure, refreshed nightly |
| Understand why | Calls and emails to the CMO, QA status checks | Drivers, PO lateness and CMO quality signals on one page |
| Decide what to do | Judgement; expedite by default | The agent compares options by cost against avoided loss |
| Get approval | Email chain | Role-checked e-signature in the app |
| Evidence afterwards | Inbox search | Hash-chained audit trail and PDF brief |

## 3. ROI model

The ROI model is live on the **Financial Impact** page (`backend/app/services/finance.py`). Every input can be edited. The defaults are placeholders to be replaced with actual finance figures.

| Input | Default |
|---|---|
| Net revenue in scope | $250M |
| Fill-rate improvement | 1.0 pt |
| Gross margin | 35% |
| Share of shortfall under failure-to-supply clauses × penalty rate | 40% × 50% |
| Planners × hours/week on risk review × $/h × time saved | 6 × 8 × $75 × 50% |
| Expedite spend × reduction | $600K × 20% |
| Build cost / annual run cost | $180K / $60K |

At the defaults the annual benefit is about $1.58M, with payback in about 1.4 months. With a 0.25-point fill-rate improvement it is about $0.55M a year, with payback in about 4.4 months.

## 4. Integration with enterprise systems

| System | Integration (pilot → production) |
|---|---|
| SAP ECC / S/4HANA (MM, PP, QM) | **Pilot:** CSV or OData extracts of stock (MARD/MB52), POs and schedule lines (EKKO/EKPO/EKET), goods movements (MSEG) and inspection lots (QALS/QAVE).<br>**Production:** SAP Integration Suite / BTP events.<br>Approved actions create workflow items, never direct postings. |
| SAP IBP / APO | Publish risk scores as key figures or alerts; consume supply plans as inputs. |
| QMS (Veeva Vault, MasterControl, TrackWise, CMO portals) | Nightly export of deviations, OOS results and batch dispositions. |
| Contract / chargeback system (Model N, SAP CRM, iCyte) | Failure-to-supply terms and contracted customers per SKU. |
| Identity (Entra ID / Azure AD, Okta) | OIDC single sign-on; directory groups mapped to roles. |
| Data platform (Snowflake, Databricks, Azure SQL) | Point the data layer at the warehouse; the SQLAlchemy code is unchanged. |
| Monitoring (Datadog, Splunk, Azure Monitor) | Ship the JSON logs and `/metrics` as they are. |
| Teams / Outlook | Daily digest of new high-risk SKUs and pending approvals. |

## 5. Data needed for a pilot

Read-only weekly extracts, about 6–8 tables and no patient data:
- stock by status (unrestricted / quality inspection);
- open and historical POs, with promised and receipt dates;
- sales history;
- material and vendor master;
- a deviation and batch-rejection log.

## 6. Regulatory position

SupplyGuard is decision support on commercial and supply data. It does not release product or change GxP records. The design follows data-integrity and electronic-signature concepts:
- unique users;
- re-authentication to sign, with the meaning of the signature recorded;
- a tamper-evident audit trail;
- versioned models.

It has not been validated, and it should be assessed under the organisation's risk-based computer software assurance process before production use.

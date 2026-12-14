# 5-minute demo script

Sign in as `admin` / `admin123` (Director) so every action is available. Figures below are from the default seed (`SEED=42`); they will match if you have not re-seeded or approved anything.

Before the meeting: start the API and UI, open `http://localhost:5173`, sign in once so the models are warm, and press `F` in the demo or use the fullscreen button.

## 0:00 – 0:30 · Frame it

"This is an independent prototype on synthetic data. The question it answers: which of our products are about to stock out, why, what does that cost, and what should we do about it?"

Show the login screen, then sign in.

## 0:30 – 1:30 · Executive Overview

- KPI row: **$2.09M** probability-weighted exposure over 12 weeks, **34** high-risk SKUs of 240, **96.1%** fill rate, **28** actions waiting for approval. Hover the info icons to show how each is computed.
- The globe shows every contract manufacturer by risk. Point to the red pulse in **Ahmedabad: CMO Xi**.
- The briefing on the right explains why: OTIF of 29%, quality and critical events, an OAI inspection outcome. Each root cause shows its points in the risk index.
- Scroll to the 12-week risk trend and the risk-ranked product table.

## 1:30 – 2:30 · Simulate the disruption

- Click **Run simulation**. The Scenario Simulator opens with CMO Xi and a 4-week delay pre-filled and runs on the live digital twin.
- Read the result: products affected, which ones stock out and how much earlier, incremental loss, and the stock-out cascade compared with the baseline.
- Point out mitigation: alternate-site bridge orders protect the dual-sourced products; single-sourced products cannot be bridged. That is a sourcing insight, not just a number.

## 2:30 – 3:30 · From insight to decision

- Go to **AI Intelligence**. Walk the six stages: data ingested, risk scored, manufacturer analysis, financial analysis, mitigations evaluated, decision support. Each stage shows its evidence and calculation.
- In **Ask the portfolio**, click "Which products may run out within four weeks?" The answer lists the products and shows the query and calculation behind it.
- Open **Recommendations**. Open one card: evidence, the alternatives that were considered and rejected, cost and projected avoided loss.
- Approve it: re-enter the password; the signature records who signed, the role and its meaning. Point out that "avoided loss" is projected, not realised, and that nothing is written to an ERP.

## 3:30 – 4:15 · Trust

- **Audit Trail**: the signature just made is at the top. Click **Verify chain integrity**; every record is hash-linked.
- **Model Performance**: the calibrated model beats the planner rule on the same test period (ROC-AUC 0.953 vs 0.881), with the confusion matrix and calibration. "These are synthetic results; with real data the first step is a back-test on history."

## 4:15 – 5:00 · Value and close

- **Financial Impact**: change one input (for example the fill-rate improvement) and the waterfall and payback update. Inputs are placeholders to replace with finance figures.
- Close with **Launch Executive Demo** (bottom of the sidebar): a nine-step full-screen story of the same flow, useful for a leadership audience. Use `→` to advance.

"What would a pilot need? Read-only extracts of purchase orders, inventory and batch release for a few product families, and a back-test against last year's shortages."

## If something goes wrong

- **Globe is blank or slow:** use the 2D button on the globe toolbar. The app also switches automatically if WebGL is unavailable.
- **"API offline" in the top bar:** the backend is not running. Start it with `make api` and click Retry.
- **Numbers differ from this script:** you approved actions or re-seeded. Run `make seed` to reset.

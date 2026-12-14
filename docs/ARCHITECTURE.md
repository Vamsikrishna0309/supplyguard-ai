# Architecture

SupplyGuard AI is a React single-page app on top of a FastAPI service. The API owns all data, models and calculations; the frontend only renders what the API returns and never invents values.

```mermaid
flowchart TB
  subgraph Browser
    R[React Router<br/>lazy-loaded pages] --> Q[TanStack Query cache]
    R --> Z[Zustand stores<br/>prefs · UI · toasts]
    R --> G[NetworkGlobe<br/>3D three.js / 2D SVG fallback]
    Q --> F[api.js fetch wrapper<br/>JWT · 401 → login · offline detection]
  end
  F -- "/api (Vite proxy or nginx)" --> API
  subgraph API[FastAPI]
    RT[Routers<br/>auth · dashboard · skus · cmos · recommendations · operations · data_io]
    RT --> SV[Services<br/>risk engine · projection twin · scenario · agent · outlook · analyst · finance · reports]
    SV --> ML[ML<br/>features · backorder classifier · demand forecast]
    SV --> AU[Hash-chained audit]
    RT --> SEC[JWT + role checks]
  end
  SV --> DB[(SQLite / PostgreSQL)]
  ML --> ART[(Model artifacts)]
```

## Request flow

1. The user signs in on `/login`. `POST /api/auth/login` returns a JWT and the user's role. The session is kept in `localStorage` (`sg_session`).
2. Each page calls `useApiQuery(path)` (TanStack Query). Results are cached per path for 30 s and shared across pages, so the overview, notifications and command palette reuse the same `/api/dashboard/summary` response.
3. Mutations (`useApiMutation`) invalidate the query prefixes they affect. For example, signing a recommendation invalidates `/api/recommendations`, `/api/dashboard` and `/api/audit`.
4. `api.js` turns network failures and 502/503/504 into an offline state (shown by `ErrorState` with a retry), and a 401 into a redirect to `/login?expired=1`.
5. Role checks are enforced on the server. The UI mirrors them (for example, approve buttons appear only for roles that can sign), but hiding a button is never the only control.

## Frontend structure

```
src/
  main.jsx            QueryClientProvider, BrowserRouter, fonts
  App.jsx             routes; every page is React.lazy; /present is full-screen outside the shell
  api.js              fetch wrapper, file download, CSV export helper
  index.css           design tokens (@theme) and utilities (@utility panel, btn, chip…)
  lib/
    query.js          useApiQuery / useApiMutation
    store.js          Zustand: persisted preferences, UI state, toasts, reduced-motion hook
    nav.js            navigation model and keyboard shortcuts
    format.ts         number, currency, date formatting; risk colours
    geo.ts            city coordinates, lat/lon → 3D and 2D projection, co-located site offsets
    domain.js         CMO risk-index components and formulas shown in the UI
  components/
    Layout.jsx        sidebar, top bar, page transitions, global shortcuts, disclosure footer
    ui.jsx            Panel, Stat, badges, tooltips, skeletons, empty/error states, drawer, modal,
                      segmented control, slider, sparkline, chart tooltip
    Kpi.jsx           KPI card with sparkline and drill-down
    CommandPalette.jsx  ⌘K search over SKUs (API), manufacturers, pages and actions
    Notifications.jsx derived from the summary and the audit trail
    SignDialog.jsx    e-signature: password re-entry, meaning, mandatory reject reason
    CmoPanel.jsx      manufacturer detail used by the network, manufacturers and demo pages
    globe/
      NetworkGlobe.jsx  WebGL detection, error boundary, toolbar, legend, 3D/2D switch
      Globe3D.jsx       React Three Fiber scene (lazy chunk)
      Globe2D.jsx       SVG equirectangular fallback
  pages/              one file per route
```

## The 3D globe

- **Lazy and optional.** `Globe3D` and three.js are a separate chunk loaded only when a globe is on screen. If WebGL is not available, the context is lost, or the scene throws, `NetworkGlobe` falls back to the SVG map. Users can also switch to 2D manually.
- **Rendering.** A custom shader blends a dimmed day texture with the night-lights texture and a rim light, plus an additive atmosphere shell. Textures are stored in `public/textures`, so the app works offline.
- **Data.** Markers come from `/api/cmos`: colour by risk level, pulse for high risk, and size by exposure. Co-located sites are spread with a golden-angle offset so they stay clickable. Routes are bezier arcs from each site to one US distribution point and are labelled illustrative.
- **Interaction.** Drag to rotate, scroll to zoom, click to select. The camera eases to the selected site, and reset returns home. The earth mesh occludes markers on the far side.
- **Motion.** Auto-rotation and animated route dashes stop when the OS asks for reduced motion or when the user picks "Reduced" in Settings.

## Design system

Tokens are defined once in `index.css` with Tailwind v4 `@theme`:

| Token | Value | Use |
|---|---|---|
| `ink-950` / `ink-900` / `ink-850` / `ink-800` | `#030D12` / `#06171E` / `#091D24` / `#0D252E` | background, secondary, card, elevated |
| `accent` / `accent-2` / `cyan` | `#36F5C4` / `#14D9B1` / `#22D3EE` | primary actions, highlights, data |
| `fg` / `fg-2` / `fg-3` | `#F4FAFC` / `#94AEB8` / `#718C98` | text hierarchy |
| `crit` / `med` / `low` | `#FF6B72` / `#FFB547` / `#34D399` | risk levels |
| `line` | `rgba(65,220,200,0.18)` | borders |

Type is Geist Variable with Geist Mono for SKU codes and hashes, both self-hosted through Fontsource. Components use a small set of utilities (`panel`, `btn-primary`, `btn-ghost`, `chip`, `input`, `label-xs`) so pages stay consistent.

## Data integrity in the UI

- Every KPI, chart and table is fed by an API response; there are no hard-coded figures or random values.
- Loading states are skeletons tied to real requests. Multi-step actions such as "Re-run analysis" show the phase of the request actually in flight.
- Projections are labelled as projected; placeholder assumptions (action costs, ROI inputs) are labelled as such.
- A "Synthetic demo" chip and a footer disclosure are on every page.

## Backend additions in this version

| Module | Purpose |
|---|---|
| `services/outlook.py` | 12-week exposure outlook by week (expected and adverse paths), cached on the latest scoring run and reconciled with the sum of SKU exposures |
| `services/analyst.py` | Grounded portfolio Q&A: a rule-based intent parser maps a question to a database query and returns the answer with rows, sources and the calculation; unsupported questions get an explicit "cannot answer" |
| `ml/backorder_model.py` | Adds accuracy and the confusion matrix to the stored model metrics |

## Testing

| Layer | Tool | What it covers |
|---|---|---|
| Backend | pytest (19 tests) | data generation, no look-ahead, model vs baselines, twin maths, auth/RBAC, e-signature, audit tamper detection, upload validation, scenarios, ROI, exports, outlook reconciliation, grounded Q&A |
| Frontend unit | Vitest | geo projection, co-located site offsets, formatting |
| Type check | tsc | `src/lib/*.ts` |
| End to end | Playwright (`e2e/smoke.mjs`) | login form, 14 routes × 4 viewports, console errors, API 5xx, horizontal overflow, executive role cannot sign |

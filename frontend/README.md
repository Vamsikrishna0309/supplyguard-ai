# SupplyGuard AI · frontend

React 19 + Vite single-page app. See the [root README](../README.md) for setup and [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) for the structure.

```bash
npm ci
npm run dev        # http://localhost:5173, proxies /api to http://localhost:8000 (VITE_API_PROXY to change)
npm run lint       # oxlint
npm test           # Vitest
npm run typecheck  # tsc over src/lib
npm run build      # production build in dist/
npm run e2e        # Playwright smoke test against a running UI + API (BASE_URL, CHROME_PATH)
```

// End-to-end smoke test: signs in through the real API, visits every route at
// several viewports, and fails on console errors, uncaught exceptions, failed
// API calls or horizontal page overflow.
//
//   BASE_URL=http://localhost:5173 npm run e2e
//   SHOTS=docs/screenshots npm run e2e      # also write a screenshot per route
//   CHROME_PATH=/usr/bin/google-chrome      # use an installed Chrome instead of
//                                           # `npx playwright install chromium`
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = process.env.BASE_URL || 'http://localhost:5173'
const SHOTS = process.env.SHOTS
const ROUTES = ['/', '/network', '/risk', '/sku/51', '/cmos', '/scenarios', '/intelligence', '/approvals', '/roi', '/model', '/data', '/audit', '/settings', '/present']
const VIEWPORTS = (process.env.VIEWPORTS || '1512x945,1280x800,834x1112,390x844').split(',').map((v) => v.split('x').map(Number))
const IGNORE = [/THREE\.Clock/, /GPU stall/i, /GL Driver Message/i, /WebGL/i, /Download the React DevTools/]

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
const failures = []
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

async function session(page, user = 'admin', password = 'admin123') {
  const r = await page.request.post(`${BASE}/api/auth/login`, { data: { username: user, password } })
  if (!r.ok()) throw new Error(`login failed: ${r.status()}`)
  const j = await r.json()
  await page.goto(`${BASE}/login`)
  await page.evaluate((s) => localStorage.setItem('sg_session', JSON.stringify(s)), { token: j.access_token, user: j.user })
}

// 1. Real login form
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.goto(`${BASE}/login`)
  await page.fill('input[name="username"]', 'planner')
  await page.fill('input[name="password"]', 'planner123')
  await page.click('button[type="submit"]')
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }).catch(() => failures.push('login form did not navigate'))
  console.log(`login form → ${new URL(page.url()).pathname}`)
  await page.close()
}

// 2. Every route at every viewport
for (const [w, h] of VIEWPORTS) {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  const errs = []
  page.on('console', (m) => { if (m.type() === 'error' && !IGNORE.some((re) => re.test(m.text()))) errs.push(m.text().slice(0, 200)) })
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`))
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 500) errs.push(`${r.status()} ${r.url()}`) })
  await session(page)
  for (const route of ROUTES) {
    errs.length = 0
    await page.goto(BASE + route)
    await page.waitForLoadState('networkidle').catch(() => {})
    await page.waitForTimeout(1200)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    const ok = errs.length === 0 && overflow <= 1
    if (!ok) failures.push(`${w}x${h} ${route}: ${errs.join(' | ')}${overflow > 1 ? ` horizontal overflow ${overflow}px` : ''}`)
    if (SHOTS && w === VIEWPORTS[0][0]) await page.screenshot({ path: `${SHOTS}/${route === '/' ? 'dashboard' : route.slice(1).replace(/\W+/g, '-')}.png` })
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${w}x${h} ${route}`)
  }
  await page.close()
}

// 3. Role gating: executive cannot see sign buttons
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await session(page, 'exec', 'exec123')
  await page.goto(`${BASE}/approvals`)
  await page.waitForLoadState('networkidle').catch(() => {})
  const approve = await page.getByRole('button', { name: /^approve$/i }).count()
  if (approve > 0) failures.push('executive role sees Approve buttons')
  console.log(`${approve === 0 ? 'ok  ' : 'FAIL'} executive role has no approve buttons`)
  await page.close()
}

await browser.close()
if (failures.length) {
  console.error(`\n${failures.length} failure(s):\n- ${failures.join('\n- ')}`)
  process.exit(1)
}
console.log('\nAll smoke checks passed.')

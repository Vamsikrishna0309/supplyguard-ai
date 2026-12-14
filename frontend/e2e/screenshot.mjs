// Capture one route as a PNG through the real API.
//   node e2e/screenshot.mjs /risk out.png [width] [height] [user] [waitMs]
//   FULL=1 for a full-page capture; BASE_URL and CHROME_PATH as in smoke.mjs
import { chromium } from 'playwright'
const [,, path = '/', out = 'screenshot.png', w = '1512', h = '945', user = 'admin', wait = '3500'] = process.argv
const BASE = process.env.BASE_URL || 'http://localhost:5173'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(process.env.SCALE || 1) })
const errs = []
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)) })
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
await page.goto(`${BASE}/login`)
if (path !== '/login') {
  const password = user === 'exec' ? 'exec123' : `${user}123`
  const r = await page.request.post(`${BASE}/api/auth/login`, { data: { username: user, password } })
  const j = await r.json()
  await page.evaluate((s) => localStorage.setItem('sg_session', JSON.stringify(s)), { token: j.access_token, user: j.user })
  await page.goto(BASE + path)
}
await page.waitForTimeout(+wait)
await page.screenshot({ path: out, fullPage: process.env.FULL === '1' })
console.log(errs.join('\n') || 'no console errors')
await browser.close()

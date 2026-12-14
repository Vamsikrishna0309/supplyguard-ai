import { useEffect, useRef } from 'react'
import { CITY_COORDS, US_HUB } from '../lib/geo'
import { useReducedMotion } from '../lib/store'

/**
 * Canvas backdrop for the sign-in screen: a slowly rotating dot-matrix globe (land mask sampled from the bundled
 * Earth texture), illustrative flows from the synthetic CMO cities to a US distribution point, and a faint drifting
 * network. 2D canvas only, so it works without WebGL.
 */
export default function LoginBackdrop() {
  const ref = useRef(null)
  const reduced = useReducedMotion()
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    let w = 0, h = 0, dpr = 1, raf = 0, land = [], alive = true
    const nodes = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), vx: (Math.random() - 0.5) * 0.00018, vy: (Math.random() - 0.5) * 0.00018 }))
    const sources = Object.values(CITY_COORDS)
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = canvas.clientWidth; h = canvas.clientHeight
      canvas.width = w * dpr; canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const img = new Image()
    img.src = '/textures/earth_atmos_2048.jpg'
    img.onload = () => {
      const W = 360, H = 180
      const c = document.createElement('canvas'); c.width = W; c.height = H
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, W, H)
      const px = g.getImageData(0, 0, W, H).data
      const pts = []
      for (let lat = -58; lat <= 78; lat += 1.8) {
        const step = 1.8 / Math.max(Math.cos((lat * Math.PI) / 180), 0.3)
        for (let lon = -180; lon < 180; lon += step) {
          const x = Math.floor(((lon + 180) / 360) * W), y = Math.floor(((90 - lat) / 180) * H)
          const i = (y * W + x) * 4
          const r = px[i], gg = px[i + 1], b = px[i + 2]
          if ((r + gg) / 2 > b * 0.92 || r + gg + b > 560) pts.push([lat, lon])
        }
      }
      land = pts
      if (reduced) draw(0)
    }
    const tilt = (-18 * Math.PI) / 180
    const proj = (lat, lon, rot, cx, cy, R) => {
      const φ = (lat * Math.PI) / 180, λ = ((lon + rot) * Math.PI) / 180
      let x = Math.cos(φ) * Math.sin(λ), y = Math.sin(φ), z = Math.cos(φ) * Math.cos(λ)
      const y2 = y * Math.cos(tilt) - z * Math.sin(tilt), z2 = y * Math.sin(tilt) + z * Math.cos(tilt)
      return [cx + x * R, cy - y2 * R, z2]
    }
    const slerp = (a, b, t) => {
      const toV = ([la, lo]) => { const φ = (la * Math.PI) / 180, λ = (lo * Math.PI) / 180; return [Math.cos(φ) * Math.cos(λ), Math.cos(φ) * Math.sin(λ), Math.sin(φ)] }
      const A = toV(a), B = toV(b)
      const d = Math.acos(Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])) || 1e-6
      const s1 = Math.sin((1 - t) * d) / Math.sin(d), s2 = Math.sin(t * d) / Math.sin(d)
      const v = [A[0] * s1 + B[0] * s2, A[1] * s1 + B[1] * s2, A[2] * s1 + B[2] * s2]
      return [(Math.asin(v[2]) * 180) / Math.PI, (Math.atan2(v[1], v[0]) * 180) / Math.PI]
    }
    const draw = (t) => {
      ctx.clearRect(0, 0, w, h)
      // drifting network
      for (const n of nodes) { if (!reduced) { n.x = (n.x + n.vx + 1) % 1; n.y = (n.y + n.vy + 1) % 1 } }
      ctx.lineWidth = 1
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const dx = (nodes[i].x - nodes[j].x) * w, dy = (nodes[i].y - nodes[j].y) * h, d = Math.hypot(dx, dy)
        if (d < 150) { ctx.strokeStyle = `rgba(54,245,196,${0.07 * (1 - d / 150)})`; ctx.beginPath(); ctx.moveTo(nodes[i].x * w, nodes[i].y * h); ctx.lineTo(nodes[j].x * w, nodes[j].y * h); ctx.stroke() }
      }
      ctx.fillStyle = 'rgba(148,174,184,0.25)'
      for (const n of nodes) { ctx.beginPath(); ctx.arc(n.x * w, n.y * h, 1.1, 0, Math.PI * 2); ctx.fill() }
      // globe
      const wide = w > 1024
      const R = Math.min(w * (wide ? 0.3 : 0.45), h * 0.42)
      const cx = wide ? w * 0.7 : w * 0.5, cy = h * 0.52
      const rot = -70 + t * 0.004
      const glow = ctx.createRadialGradient(cx, cy, R * 0.85, cx, cy, R * 1.35)
      glow.addColorStop(0, 'rgba(34,211,238,0.10)'); glow.addColorStop(1, 'rgba(34,211,238,0)')
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(cx, cy, R * 1.35, 0, Math.PI * 2); ctx.fill()
      const body = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R)
      body.addColorStop(0, 'rgba(13,37,46,0.9)'); body.addColorStop(1, 'rgba(3,13,18,0.95)')
      ctx.fillStyle = body; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill()
      ctx.strokeStyle = 'rgba(54,245,196,0.22)'; ctx.lineWidth = 1; ctx.stroke()
      for (const [la, lo] of land) {
        const [x, y, z] = proj(la, lo, rot, cx, cy, R)
        if (z <= 0) continue
        ctx.fillStyle = `rgba(54,245,196,${0.12 + z * 0.5})`
        ctx.fillRect(x - 0.9, y - 0.9, 1.8, 1.8)
      }
      // flows
      const hub = [US_HUB.lat, US_HUB.lon]
      sources.forEach((s, k) => {
        ctx.beginPath()
        let started = false
        for (let i = 0; i <= 40; i++) {
          const [la, lo] = slerp(s, hub, i / 40)
          const lift = 1 + Math.sin((i / 40) * Math.PI) * 0.12
          const [x, y, z] = proj(la, lo, rot, cx, cy, R)
          const X = cx + (x - cx) * lift, Y = cy + (y - cy) * lift
          if (z > -0.05) { if (!started) { ctx.moveTo(X, Y); started = true } else ctx.lineTo(X, Y) } else started = false
        }
        ctx.strokeStyle = 'rgba(54,245,196,0.28)'; ctx.lineWidth = 1; ctx.stroke()
        const f = ((t * 0.00012 + k * 0.17) % 1)
        const [la, lo] = slerp(s, hub, f)
        const [x, y, z] = proj(la, lo, rot, cx, cy, R)
        const lift = 1 + Math.sin(f * Math.PI) * 0.12
        if (z > 0) { ctx.fillStyle = '#36F5C4'; ctx.beginPath(); ctx.arc(cx + (x - cx) * lift, cy + (y - cy) * lift, 1.8, 0, Math.PI * 2); ctx.fill() }
        const [sx, sy, sz] = proj(s[0], s[1], rot, cx, cy, R)
        if (sz > 0) { ctx.fillStyle = 'rgba(34,211,238,0.9)'; ctx.beginPath(); ctx.arc(sx, sy, 2.4, 0, Math.PI * 2); ctx.fill() }
      })
    }
    const loop = (t) => { if (!alive) return; draw(t); raf = requestAnimationFrame(loop) }
    resize()
    window.addEventListener('resize', resize)
    if (reduced) draw(0)
    else raf = requestAnimationFrame(loop)
    return () => { alive = false; cancelAnimationFrame(raf); window.removeEventListener('resize', resize) }
  }, [reduced])
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden="true" />
}

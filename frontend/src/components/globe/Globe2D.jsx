import { useState } from 'react'
import { US_HUB, project2D } from '../../lib/geo'
import { fmt, riskColor } from '../../lib/format'

const W = 1000
const H = 500

/** Lightweight equirectangular map used when WebGL is unavailable (or chosen by the user). */
export default function Globe2D({ sites, selectedId, onSelect, highlightIds, showRoutes = true }) {
  const [hover, setHover] = useState(null)
  const [hx, hy] = project2D(US_HUB.lat, US_HUB.lon, W, H)
  const hl = highlightIds && highlightIds.size ? highlightIds : null
  const hovered = sites.find((s) => s.id === hover)
  return (
    <div className="flex h-full w-full items-center justify-center overflow-hidden">
    <div className="relative" style={{ aspectRatio: '2 / 1', height: '100%', maxWidth: '100%' }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" className="h-full w-full" role="img" aria-label="Manufacturer network map">
        <defs>
          <filter id="dim2d"><feColorMatrix type="matrix" values="0.22 0 0 0 0  0 0.42 0 0 0.02  0 0 0.5 0 0.03  0 0 0 1 0" /></filter>
        </defs>
        <image href="/textures/earth_atmos_2048.jpg" x="0" y="0" width={W} height={H} filter="url(#dim2d)" preserveAspectRatio="none" />
        {showRoutes && sites.map((s) => {
          const [x, y] = project2D(s.lat, s.lon, W, H)
          const mx = (x + hx) / 2
          const my = Math.min(y, hy) - Math.abs(x - hx) * 0.18
          const dim = hl ? !hl.has(s.id) : false
          const c = s.risk_level === 'High' ? '#FF6B72' : s.risk_level === 'Medium' ? '#FFB547' : '#36F5C4'
          return (
            <g key={`r${s.id}`} opacity={dim ? 0.12 : 0.8}>
              <path d={`M${x},${y} Q${mx},${my} ${hx},${hy}`} fill="none" stroke={c} strokeOpacity="0.25" strokeWidth="1" />
              <path d={`M${x},${y} Q${mx},${my} ${hx},${hy}`} fill="none" stroke={c} strokeWidth="1.3" className="flow-dash" />
            </g>
          )
        })}
        <circle cx={hx} cy={hy} r="6" fill="none" stroke="#22D3EE" strokeWidth="2" />
        <circle cx={hx} cy={hy} r="2.5" fill="#22D3EE" />
        {sites.map((s) => {
          const [x, y] = project2D(s.lat, s.lon, W, H)
          const c = riskColor(s.risk_level)
          const sel = s.id === selectedId
          const dim = hl ? !hl.has(s.id) && !sel : false
          return (
            <g key={s.id} transform={`translate(${x},${y})`} opacity={dim ? 0.3 : 1} style={{ cursor: 'pointer' }}
              onMouseEnter={() => setHover(s.id)} onMouseLeave={() => setHover(null)} onClick={() => onSelect?.(s.id)}
              tabIndex={0} role="button" aria-label={`${s.name}, ${s.city}, ${s.risk_level} risk`} onKeyDown={(e) => e.key === 'Enter' && onSelect?.(s.id)}>
              {(s.risk_level === 'High' || sel) && <circle r="7" fill="none" stroke={c} strokeWidth="1.5" className="pulse-ring" />}
              <circle r={sel ? 6 : 4.5} fill={c} stroke="#030D12" strokeWidth="1.5" />
              <circle r="12" fill="transparent" />
            </g>
          )
        })}
      </svg>
      {hovered && (() => {
        const [x, y] = project2D(hovered.lat, hovered.lon, W, H)
        return (
          <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+14px)] whitespace-nowrap rounded-xl border border-line bg-ink-900/95 px-3 py-2 text-xs shadow-2xl"
            style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }}>
            <div className="font-semibold">{hovered.name}</div>
            <div className="text-fg-3">{hovered.city}, {hovered.country}</div>
            <div className="tnum" style={{ color: riskColor(hovered.risk_level) }}>{hovered.risk_level} · index {hovered.risk_index?.toFixed(0)} · {fmt.usd(hovered.expected_exposure)}</div>
          </div>
        )
      })()}
    </div>
    </div>
  )
}

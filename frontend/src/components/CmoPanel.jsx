import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts'
import { Play, X, MapPin, AlertOctagon, ClipboardCheck, Package } from 'lucide-react'
import { useApiQuery } from '../lib/query'
import { fmt, riskColor } from '../lib/format'
import { CMO_FORMULA, INSPECTION_LABEL, cmoRiskComponents } from '../lib/domain'
import { AX, ChartTooltip, Chip, InfoTip, RiskBadge, Skeleton } from './ui'

function Gauge({ value, color }) {
  const r = 34, c = 2 * Math.PI * r, frac = Math.min(value / 100, 1)
  return (
    <svg width="84" height="84" viewBox="0 0 84 84" role="img" aria-label={`Risk index ${value.toFixed(0)} of 100`}>
      <circle cx="42" cy="42" r={r} fill="none" stroke="rgba(148,174,184,0.12)" strokeWidth="7" />
      <circle cx="42" cy="42" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${c * frac} ${c}`} transform="rotate(-90 42 42)" style={{ filter: `drop-shadow(0 0 6px ${color}88)` }} />
      <text x="42" y="46" textAnchor="middle" className="fill-fg text-[18px] font-semibold">{value.toFixed(0)}</text>
      <text x="42" y="60" textAnchor="middle" className="fill-fg-3 text-[8px]">/ 100</text>
    </svg>
  )
}

/** Manufacturer detail used by the globe page and the manufacturer network page. */
export default function CmoPanel({ cmoId, onClose, compact = false }) {
  const nav = useNavigate()
  const d = useApiQuery(cmoId ? `/api/cmos/${cmoId}` : null)
  const skus = useApiQuery(cmoId ? `/api/skus?cmo_id=${cmoId}&limit=200` : null)
  const recs = useApiQuery('/api/recommendations?status=pending')
  const c = d.data?.cmo
  const items = useMemo(() => skus.data?.items || [], [skus.data])
  const ids = useMemo(() => new Set(items.map((s) => s.id)), [items])
  const related = (recs.data?.items || []).filter((r) => ids.has(r.product_id))
  if (!cmoId) return null
  if (d.isLoading || !c) return <div className="space-y-3 p-5"><Skeleton className="h-6 w-40" /><Skeleton className="h-24" /><Skeleton className="h-40" /></div>
  const color = riskColor(c.risk_level)
  const comps = cmoRiskComponents(c)
  const wos = items.length ? items.reduce((a, s) => a + s.weeks_of_supply, 0) / items.length : null
  const outSoon = items.filter((s) => s.projected_stockout_week != null && s.projected_stockout_week < 4).length
  const deliveries = (d.data.deliveries || []).slice(-26)
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2"><h3 className="text-lg font-semibold tracking-tight">{c.name}</h3><RiskBadge band={c.risk_level} size="xs" /></div>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-fg-3"><MapPin size={12} />{c.city}, {c.country} · {c.site_type} · <span className="font-mono">{c.code}</span></div>
          <div className="mt-0.5 text-[11px] text-fg-3">Location shown at city level (approximate). Synthetic site.</div>
        </div>
        {onClose && <button className="icon-btn" onClick={onClose} aria-label="Close panel"><X size={17} /></button>}
      </div>

      <div className="flex items-center gap-4 rounded-2xl border border-line-soft bg-ink-950/40 p-3">
        <Gauge value={c.risk_index} color={color} />
        <div className="grid flex-1 grid-cols-2 gap-x-4 gap-y-2 text-xs">
          <div><div className="text-fg-3">Financial exposure</div><div className="text-sm font-semibold tnum">{fmt.usd(c.expected_exposure)}</div></div>
          <div><div className="text-fg-3">Associated SKUs</div><div className="text-sm font-semibold tnum">{c.skus_primary} <span className="text-xs font-normal text-crit">({c.high_risk_skus} high)</span></div></div>
          <div><div className="text-fg-3">Supply reliability (OTIF)</div><div className="text-sm font-semibold tnum">{fmt.pct(c.otif_26w)}</div></div>
          <div><div className="text-fg-3">Avg. inventory cover</div><div className="text-sm font-semibold tnum">{wos != null ? `${wos.toFixed(1)} wks` : '–'}</div></div>
        </div>
      </div>

      <div>
        <div className="label-xs mb-2 flex items-center gap-1.5">Risk index composition <InfoTip label={CMO_FORMULA} /></div>
        <div className="space-y-1.5">
          {comps.map((p) => (
            <div key={p.key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 text-xs">
              <span className="text-fg-2">{p.label} <span className="text-fg-3">· {p.evidence}</span></span>
              <span className="tnum text-fg">{p.points.toFixed(1)}</span>
              <div className="col-span-2 h-1 overflow-hidden rounded-full bg-white/[0.05]"><div className="h-full rounded-full" style={{ width: `${(p.points / p.weight) * 100}%`, background: color }} /></div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="label-xs mb-2">Supply performance · days late per delivery (last {deliveries.length})</div>
        {deliveries.length === 0 ? <div className="text-xs text-fg-3">No received deliveries.</div> : (
          <div className="h-28">
            <ResponsiveContainer>
              <BarChart data={deliveries} margin={{ left: -24, right: 0, top: 4 }}>
                <XAxis dataKey="date" hide />
                <YAxis tick={AX} tickLine={false} axisLine={false} />
                <ReferenceLine y={7} stroke="#FFB547" strokeDasharray="3 3" />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.03)' }} content={<ChartTooltip formatter={(v) => `${v} days`} labelFormatter={(l, p) => `${fmt.date(l)} · ${p?.[0]?.payload?.po_number}`} />} />
                <Bar dataKey="days_late" name="Days late" radius={[3, 3, 0, 0]}>
                  {deliveries.map((x, i) => <Cell key={i} fill={x.status === 'rejected' ? '#FF6B72' : x.days_late > 7 ? '#FFB547' : '#36F5C4'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <div className="mt-1 text-[11px] text-fg-3">Dashed line: 7-day OTIF tolerance. Red: rejected lot. Capacity utilization {fmt.pct(c.capacity_utilization)} · nominal lead {c.nominal_lead_weeks} wks · last inspection {c.inspection_outcome ? `${c.inspection_outcome} (${INSPECTION_LABEL[c.inspection_outcome]})` : 'n/a'}</div>
      </div>

      <div>
        <div className="label-xs mb-2 flex items-center gap-1.5"><Package size={12} />Associated SKUs ({items.length}) · {outSoon} projected stock-out ≤ 4 wks</div>
        <div className={`space-y-1 overflow-y-auto pr-1 ${compact ? 'max-h-40' : 'max-h-56'}`}>
          {skus.isLoading && <Skeleton className="h-20" />}
          {items.map((s) => (
            <Link key={s.id} to={`/sku/${s.id}`} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs transition hover:bg-white/[0.04]">
              <span className="min-w-0"><span className="block truncate text-fg">{s.name}</span><span className="font-mono text-[10px] text-fg-3">{s.sku_code} · {s.weeks_of_supply.toFixed(1)} wks cover</span></span>
              <span className="flex shrink-0 items-center gap-2"><span className="tnum text-fg-2">{fmt.usd(s.expected_exposure)}</span><RiskBadge band={s.risk_band} size="xs" /></span>
            </Link>
          ))}
        </div>
      </div>

      <div>
        <div className="label-xs mb-2 flex items-center gap-1.5"><AlertOctagon size={12} />Historical incidents</div>
        <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
          {(d.data.events || []).length === 0 && <div className="text-xs text-fg-3">No quality events on record.</div>}
          {(d.data.events || []).slice(0, 12).map((e, i) => (
            <div key={i} className="flex items-start gap-2 text-xs">
              <Chip tone={e.severity === 'Critical' ? 'crit' : e.severity === 'Major' ? 'med' : 'slate'} className="mt-0.5 shrink-0">{e.severity}</Chip>
              <span className="min-w-0 text-fg-2"><span className="text-fg">{e.type}</span> · {fmt.date(e.date)}<span className="block truncate text-fg-3">{e.description}</span></span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="label-xs mb-2 flex items-center gap-1.5"><ClipboardCheck size={12} />Recommended actions (pending)</div>
        {related.length === 0 ? <div className="text-xs text-fg-3">No pending recommendations for SKUs made here.</div> : (
          <div className="space-y-1.5">
            {related.slice(0, 4).map((r) => (
              <Link key={r.id} to={`/approvals?id=${r.id}`} className="block rounded-lg border border-line-soft px-3 py-2 text-xs transition hover:border-accent/40">
                <div className="text-fg">{r.title}</div>
                <div className="mt-0.5 text-fg-3"><span className="font-mono">{r.sku_code}</span> · net benefit <span className="tnum text-low">{fmt.usd(r.net_benefit)}</span> · approver {r.approver_role}</div>
              </Link>
            ))}
          </div>
        )}
      </div>

      <button className="btn-primary h-11 w-full" onClick={() => nav(`/scenarios?cmo=${c.id}&weeks=4`)}><Play size={15} fill="currentColor" />Simulate Disruption</button>
    </div>
  )
}

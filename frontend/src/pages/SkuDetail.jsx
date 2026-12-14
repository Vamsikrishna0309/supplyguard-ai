import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Area, Bar, Brush, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, BarChart, Cell } from 'recharts'
import { ArrowLeft, Play, TrendingUp, PackageMinus, Truck, Brain, DollarSign, ShieldCheck, AlertOctagon, Check, X, Lightbulb, Package } from 'lucide-react'
import { session } from '../api'
import { useApiQuery } from '../lib/query'
import { fmt, riskColor } from '../lib/format'
import { ACTION_LABEL, ACTION_TONE } from '../lib/domain'
import SignDialog from '../components/SignDialog'
import { AX, ChartTooltip, Chip, ErrorState, InfoTip, Legend, PageHeader, Panel, RiskBadge, Skeleton, SkeletonPanel, Stat } from '../components/ui'

function RiskRing({ p, band }) {
  const r = 52, c = 2 * Math.PI * r, color = riskColor(band)
  return (
    <svg width="132" height="132" viewBox="0 0 132 132" role="img" aria-label={`Stock-out probability ${fmt.pct(p)}`}>
      <defs><linearGradient id="rr" x1="0" x2="1"><stop offset="0%" stopColor={color} stopOpacity="0.5" /><stop offset="100%" stopColor={color} /></linearGradient></defs>
      <circle cx="66" cy="66" r={r} fill="none" stroke="rgba(148,174,184,0.1)" strokeWidth="10" />
      <circle cx="66" cy="66" r={r} fill="none" stroke="url(#rr)" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} transform="rotate(-90 66 66)" className="draw-line" style={{ '--len': c, filter: `drop-shadow(0 0 8px ${color}66)` }} />
      <text x="66" y="66" textAnchor="middle" className="fill-fg text-[26px] font-semibold">{fmt.pct(p)}</text>
      <text x="66" y="86" textAnchor="middle" className="fill-fg-3 text-[9px]">≤ 8 wks</text>
    </svg>
  )
}

function rootCause(d) {
  const r = d.risk
  if (!r) return null
  const ups = r.drivers.filter((x) => x.impact > 0.005).slice(0, 3)
  const parts = ups.map((x) => `${x.label.toLowerCase()} is ${Number(x.value).toFixed(1)} vs a portfolio median of ${Number(x.portfolio_median).toFixed(1)}`)
  const so = r.projected_stockout_week == null ? 'no stock-out is projected on the expected path within 12 weeks' : `the expected-path projection runs out of stock in week ${r.projected_stockout_week + 1}`
  return `${d.product.molecule} ${d.product.strength} has a ${fmt.pct(r.prob_backorder)} calibrated probability of stock-out within 8 weeks and ${so}. ${parts.length ? `The model's strongest upward drivers: ${parts.join('; ')}.` : 'No single feature pushes risk materially above the portfolio baseline.'} ${d.product.secondary_cmo ? `A qualified alternate source exists (${d.product.secondary_cmo}).` : 'The SKU is single-sourced, which limits mitigation options.'}`
}

export default function SkuDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const { data: d, error, isLoading, refetch } = useApiQuery(`/api/skus/${id}`)
  const recs = useApiQuery('/api/recommendations')
  const [sign, setSign] = useState(null)
  const role = session.get()?.user?.role

  const series = useMemo(() => {
    if (!d) return []
    const h = d.history.slice(-26).map((x) => ({ week: x.week, demand: x.demand, shipped: x.shipped }))
    const f = d.forecast.map((x) => ({ week: x.week, mean: x.mean, band: [x.p10, x.p90] }))
    if (h.length && f.length) f[0] = { ...f[0], demand: undefined }
    return [...h, ...f]
  }, [d])
  const mine = (recs.data?.items || []).filter((r) => r.product_id === Number(id))
  const canApprove = new Set(recs.data?.can_approve || [])

  if (error) return <ErrorState error={error} onRetry={refetch} />
  if (isLoading || !d) return <div className="space-y-5"><Skeleton className="h-10 w-80" /><div className="grid gap-5 lg:grid-cols-3"><SkeletonPanel rows={5} /><SkeletonPanel rows={5} className="lg:col-span-2" /></div></div>

  const p = d.product, r = d.risk, ps = d.projection_summary
  const today = d.forecast[0]?.week
  const drivers = (r?.drivers || []).slice(0, 8).map((x) => ({ ...x, impactPct: x.impact * 100 }))
  const expectedLoss = ps.expected.loss, adverseLoss = ps.adverse.loss
  return (
    <div className="space-y-5">
      <button className="btn-subtle -ml-2 px-2 py-1 text-xs" onClick={() => nav(-1)}><ArrowLeft size={14} />Back</button>
      <PageHeader eyebrow="Product intelligence" title={`${p.molecule} ${p.strength}`}
        subtitle={<span className="flex flex-wrap items-center gap-2"><span className="font-mono text-fg-2">{p.sku_code}</span>· {p.dosage_form} · {p.pack_size}ct · {p.therapeutic_area} · {p.segment} · API from {p.api_country}</span>}>
        {r && <RiskBadge band={r.risk_band} prob={r.prob_backorder} />}
        <button className="btn-primary" onClick={() => nav(`/scenarios?cmo=${p.primary_cmo_id}&weeks=4`)}><Play size={14} fill="currentColor" />Simulate {p.primary_cmo} outage</button>
      </PageHeader>

      <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <Panel title="Risk score" icon={ShieldCheck} subtitle={r ? `Model ${r.model_version} · scored ${fmt.dt(r.scored_at + 'Z')}` : 'Not scored'}>
          {r && (
            <>
              <div className="flex justify-center"><RiskRing p={r.prob_backorder} band={r.risk_band} /></div>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Stat label="Coverage" value={`${r.weeks_of_supply.toFixed(1)} wks`} sub="Released stock" />
                <Stat label="Stock-out" value={r.projected_stockout_week == null ? 'None' : `Week ${r.projected_stockout_week + 1}`} tone={r.projected_stockout_week != null ? 'crit' : 'low'} sub="Expected path" />
                <Stat label="On hand" value={fmt.num(d.inventory.on_hand)} sub={`+ ${fmt.num(d.inventory.quarantine)} in QA quarantine`} />
                <Stat label="Sourcing" value={p.secondary_cmo ? 'Dual' : 'Single'} tone={p.secondary_cmo ? 'low' : 'med'} sub={<Link className="text-accent hover:underline" to={`/cmos?id=${p.primary_cmo_id}`}>{p.primary_cmo}</Link>} />
              </div>
            </>
          )}
        </Panel>
        <Panel title="Demand forecast" icon={TrendingUp} subtitle="26 weeks of history and a 12-week ML forecast with an 80% interval. Drag the brush to zoom."
          actions={<Legend items={[{ label: 'Demand', color: '#94AEB8' }, { label: 'Shipped', color: '#22D3EE' }, { label: 'Forecast', color: '#36F5C4' }, { label: 'P10–P90', color: 'rgba(54,245,196,0.3)' }]} />}>
          <div className="h-[300px]">
            <ResponsiveContainer>
              <ComposedChart data={series} margin={{ left: -6, right: 8, top: 8 }}>
                <defs><linearGradient id="bandg" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#36F5C4" stopOpacity={0.28} /><stop offset="100%" stopColor="#36F5C4" stopOpacity={0.06} /></linearGradient></defs>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="week" tick={AX} tickFormatter={fmt.shortDate} tickLine={false} axisLine={false} minTickGap={28} />
                <YAxis tick={AX} tickFormatter={fmt.compact} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip formatter={(v) => (Array.isArray(v) ? `${fmt.num(v[0])} – ${fmt.num(v[1])}` : fmt.num(v))} labelFormatter={(l) => `Week of ${fmt.date(l)}`} />} />
                <Area dataKey="band" name="80% interval" stroke="none" fill="url(#bandg)" />
                <Line dataKey="demand" name="Demand" stroke="#94AEB8" strokeWidth={1.4} dot={false} />
                <Line dataKey="shipped" name="Shipped" stroke="#22D3EE" strokeWidth={1.4} dot={false} />
                <Line dataKey="mean" name="Forecast" stroke="#36F5C4" strokeWidth={2.4} dot={false} />
                {today && <ReferenceLine x={today} stroke="#718C98" strokeDasharray="4 4" label={{ value: 'Today', fill: '#94AEB8', fontSize: 11, position: 'insideTopRight' }} />}
                <Brush dataKey="week" height={20} stroke="rgba(54,245,196,0.4)" fill="rgba(6,23,30,0.8)" tickFormatter={fmt.shortDate} travellerWidth={8} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Inventory depletion curve" icon={PackageMinus} subtitle="Projected released stock, expected vs adverse path (P90 demand, P90 supplier delay)"
          actions={<Legend items={[{ label: 'Expected', color: '#36F5C4' }, { label: 'Adverse', color: '#FF6B72', dashed: true }, { label: 'Shortfall (exp.)', color: '#FFB547' }, { label: 'Receipts', color: '#22D3EE' }]} />}>
          <div className="h-[280px]">
            <ResponsiveContainer>
              <ComposedChart data={d.forecast} margin={{ left: -6, right: 8, top: 8 }}>
                <defs><linearGradient id="ohg" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#36F5C4" stopOpacity={0.35} /><stop offset="100%" stopColor="#36F5C4" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="week" tick={AX} tickFormatter={fmt.shortDate} tickLine={false} axisLine={false} />
                <YAxis tick={AX} tickFormatter={fmt.compact} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip formatter={(v) => fmt.num(v)} labelFormatter={(l) => `Week of ${fmt.date(l)}`} />} />
                <Bar dataKey="receipts_expected" name="Receipts released" fill="#22D3EE" fillOpacity={0.5} radius={[3, 3, 0, 0]} barSize={10} />
                <Bar dataKey="shortfall_expected" name="Shortfall (expected)" fill="#FFB547" fillOpacity={0.75} radius={[3, 3, 0, 0]} barSize={10} />
                <Area dataKey="on_hand_expected" name="On hand (expected)" stroke="#36F5C4" strokeWidth={2.2} fill="url(#ohg)" />
                <Line dataKey="on_hand_adverse" name="On hand (adverse)" stroke="#FF6B72" strokeWidth={1.6} strokeDasharray="5 4" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Financial exposure breakdown" icon={DollarSign} subtitle="How the probability-weighted exposure is built" actions={<InfoTip label="Loss = lost gross margin + failure-to-supply penalties on unfilled units over 12 weeks." />}>
          {r && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2 text-center">
                <Stat label="Expected-path loss" value={fmt.usd(expectedLoss)} sub={`${fmt.num(ps.expected.shortfall_units)} units short`} />
                <Stat label="Adverse-path loss" value={fmt.usd(adverseLoss)} tone="crit" sub={`${fmt.num(ps.adverse.shortfall_units)} units short`} />
                <Stat label="Expected exposure" value={fmt.usd(r.expected_exposure)} tone="accent" sub="Probability-weighted" />
              </div>
              <div className="rounded-2xl border border-line-soft bg-ink-950/50 p-4 font-mono text-xs leading-relaxed text-fg-2">
                exposure = P × adverse + (1 − P) × expected<br />
                <span className="text-fg">= {r.prob_backorder.toFixed(3)} × {fmt.usdFull(adverseLoss)} + {(1 - r.prob_backorder).toFixed(3)} × {fmt.usdFull(expectedLoss)}</span><br />
                <span className="text-accent">= {fmt.usdFull(r.prob_backorder * adverseLoss + (1 - r.prob_backorder) * expectedLoss)}</span>
                <span className="text-fg-3"> (stored: {fmt.usdFull(r.expected_exposure)})</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div><div className="text-fg-3">Net price / pack</div><div className="tnum">{fmt.usdFull(p.net_price)}</div></div>
                <div><div className="text-fg-3">Unit cost</div><div className="tnum">{fmt.usdFull(p.unit_cost)}</div></div>
                <div><div className="text-fg-3">FTS penalty</div><div className="tnum">{p.fts_contract ? fmt.pct(p.fts_penalty_pct) : 'No contract'}</div></div>
              </div>
              <div className="text-xs text-fg-3">Revenue at risk on the expected path: <span className="tnum text-fg-2">{fmt.usdFull(r.revenue_at_risk)}</span>. All prices are synthetic.</div>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Panel title="Why this risk? · local explanation" icon={Brain} subtitle="Change in predicted probability when each feature is set to its portfolio median">
          {drivers.length === 0 ? <div className="text-sm text-fg-3">No drivers.</div> : (
            <div className="h-[290px]">
              <ResponsiveContainer>
                <BarChart data={drivers} layout="vertical" margin={{ left: 8, right: 24 }} barCategoryGap={5}>
                  <XAxis type="number" tick={AX} tickFormatter={(v) => `${v > 0 ? '+' : ''}${v.toFixed(0)} pts`} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="label" width={210} tick={{ ...AX, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <ReferenceLine x={0} stroke="rgba(148,174,184,0.3)" />
                  <Tooltip cursor={{ fill: 'rgba(255,255,255,0.03)' }} content={<ChartTooltip formatter={(v, k, pl) => `${v > 0 ? '+' : ''}${v.toFixed(1)} pts (value ${Number(pl.value).toFixed(2)} vs median ${Number(pl.portfolio_median).toFixed(2)})`} />} />
                  <Bar dataKey="impactPct" name="Impact on probability" radius={[0, 4, 4, 0]}>
                    {drivers.map((x, i) => <Cell key={i} fill={x.impact > 0 ? '#FF6B72' : '#34D399'} fillOpacity={0.85} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="mt-3 flex gap-3 rounded-2xl border border-accent/20 bg-accent/[0.04] p-4 text-sm leading-relaxed text-fg-2">
            <Lightbulb size={17} className="mt-0.5 shrink-0 text-accent" /><span>{rootCause(d)}</span>
          </div>
        </Panel>

        <Panel title="Recommended mitigation · human approval" icon={ShieldCheck} subtitle="Generated by the mitigation engine; each requires an e-signature from the named role">
          {recs.isLoading ? <Skeleton className="h-40" /> : mine.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-fg-3">No recommendations for this SKU. The engine only files actions whose projected avoided loss exceeds their cost.</div>
          ) : (
            <div className="space-y-3">
              {mine.map((x) => (
                <div key={x.id} className="rounded-2xl border border-line-soft bg-ink-950/40 p-4">
                  <div className="flex flex-wrap items-center gap-2"><Chip tone={ACTION_TONE[x.action_type]}>{ACTION_LABEL[x.action_type] || x.action_type}</Chip><Chip tone={x.status === 'approved' ? 'low' : x.status === 'rejected' ? 'crit' : 'med'}>{x.status}</Chip><span className="text-xs text-fg-3">approver: {x.approver_role}</span></div>
                  <div className="mt-2 text-sm text-fg">{x.title}</div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                    <div><div className="text-fg-3">Est. cost</div><div className="tnum">{fmt.usd(x.est_cost)}</div></div>
                    <div><div className="text-fg-3">Projected avoided loss</div><div className="tnum text-low">{fmt.usd(x.est_avoided_loss)}</div></div>
                    <div><div className="text-fg-3">Net benefit</div><div className="tnum">{fmt.usd(x.net_benefit)}</div></div>
                  </div>
                  {x.status === 'pending' && (
                    <div className="mt-3 flex items-center justify-end gap-2 border-t border-line-soft pt-3">
                      {canApprove.has(x.id) ? (<>
                        <button className="btn-danger px-3 py-1.5 text-xs" onClick={() => setSign({ rec: x, d: 'reject' })}><X size={13} />Reject</button>
                        <button className="btn-primary px-3 py-1.5 text-xs" onClick={() => setSign({ rec: x, d: 'approve' })}><Check size={13} />Approve</button>
                      </>) : <span className="text-xs text-fg-3">Your role ({role}) cannot sign this action.</span>}
                    </div>
                  )}
                  {x.status !== 'pending' && <div className="mt-2 text-xs text-fg-3">{x.status} by {x.decided_by} · {fmt.dt(x.decided_at + 'Z')}{x.decision_comment && ` · “${x.decision_comment}”`}</div>}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Supply timeline · purchase orders" icon={Truck} subtitle="Most recent 12 POs. Bar spans order → promised date; marker shows receipt.">
          <PoTimeline pos={d.purchase_orders} today={today} />
        </Panel>
        <Panel title="Historical performance · quality events" icon={AlertOctagon} subtitle={`Events at ${p.primary_cmo} in the last 26 weeks`}>
          {d.quality_events.length === 0 ? <div className="text-sm text-fg-3">No events in the last 26 weeks.</div> : (
            <div className="max-h-[320px] space-y-2 overflow-y-auto pr-1">
              {d.quality_events.map((e, i) => (
                <div key={i} className="flex items-start gap-3 rounded-xl border border-line-soft px-3 py-2.5 text-sm">
                  <Chip tone={e.severity === 'Critical' ? 'crit' : e.severity === 'Major' ? 'med' : 'slate'} className="mt-0.5">{e.severity}</Chip>
                  <div className="min-w-0"><div className="text-fg">{e.type} <span className="text-xs text-fg-3">· {fmt.date(e.date)}</span>{e.this_sku && <Chip tone="cyan" className="ml-2"><Package size={10} />this SKU</Chip>}</div><div className="text-xs text-fg-3">{e.description}</div></div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
      <SignDialog rec={sign?.rec ? { ...sign.rec } : null} decision={sign?.d} onClose={() => setSign(null)} onDone={() => setSign(null)} />
    </div>
  )
}

function PoTimeline({ pos, today }) {
  if (!pos.length) return <div className="text-sm text-fg-3">No purchase orders.</div>
  const dates = pos.flatMap((p) => [p.order_date, p.promised_date, p.received_date].filter(Boolean)).map((s) => +new Date(s))
  if (today) dates.push(+new Date(today))
  const min = Math.min(...dates), max = Math.max(...dates), span = max - min || 1
  const x = (s) => `${((+new Date(s) - min) / span) * 100}%`
  return (
    <div className="space-y-2">
      {pos.map((p) => {
        const late = p.days_late > 7
        const c = p.status === 'rejected' ? '#FF6B72' : p.status === 'open' ? '#22D3EE' : late ? '#FFB547' : '#36F5C4'
        return (
          <div key={p.po_number} className="grid grid-cols-[110px_1fr_92px] items-center gap-3 text-xs">
            <div className="truncate font-mono text-fg-2">{p.po_number}</div>
            <div className="relative h-5">
              <div className="absolute top-1/2 h-px w-full bg-white/[0.06]" />
              <div className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full" style={{ left: x(p.order_date), width: `calc(${x(p.promised_date)} - ${x(p.order_date)})`, background: `${c}55` }} />
              {p.received_date && <div className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-950" style={{ left: x(p.received_date), background: c }} title={`Received ${p.received_date}`} />}
              {today && <div className="absolute top-0 h-full w-px bg-fg-3/50" style={{ left: x(today) }} />}
            </div>
            <div className="text-right"><span style={{ color: c }}>{p.status}</span><span className="block text-[10px] text-fg-3 tnum">{p.days_late > 0 ? `${p.days_late}d late` : 'on time'} · {fmt.compact(p.quantity)}</span></div>
          </div>
        )
      })}
      <div className="flex justify-between pt-1 text-[10px] text-fg-3"><span>{fmt.date(new Date(min).toISOString())}</span><span>Vertical line = today</span><span>{fmt.date(new Date(max).toISOString())}</span></div>
    </div>
  )
}

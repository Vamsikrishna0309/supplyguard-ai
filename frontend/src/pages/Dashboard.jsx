import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { motion } from 'motion/react'
import { Layers, AlertTriangle, Boxes, ClipboardCheck, Globe2, Sparkles, Play, ArrowRight, TrendingUp, Package, CalendarClock, Factory, PieChart, Eye, ChevronRight, CheckCircle2 } from 'lucide-react'
import { useApiQuery } from '../lib/query'
import { fmt, riskColor } from '../lib/format'
import { CMO_FORMULA, EXPOSURE_FORMULA, cmoRiskComponents } from '../lib/domain'
import KpiCard from '../components/Kpi'
import NetworkGlobe, { useSites } from '../components/globe/NetworkGlobe'
import { AX, ChartTooltip, Chip, Drawer, EmptyState, ErrorState, InfoTip, Legend, Panel, RiskBadge, Skeleton, SkeletonPanel, ValueBar } from '../components/ui'

function FillRateDrawer({ open, onClose, trend, k }) {
  return (
    <Drawer open={open} onClose={onClose} title="Fill rate · 52 weeks" subtitle="Shipped units ÷ demanded units, all SKUs, weekly (synthetic history)">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-line-soft p-4"><div className="label-xs">Last 13 weeks</div><div className="mt-1 text-2xl font-semibold tnum">{fmt.pctRaw(k?.fill_rate_13w)}</div></div>
        <div className="rounded-2xl border border-line-soft p-4"><div className="label-xs">Prior 13 weeks</div><div className="mt-1 text-2xl font-semibold tnum text-fg-2">{fmt.pctRaw(k?.fill_rate_prev_13w)}</div></div>
      </div>
      <div className="mt-5 h-72">
        <ResponsiveContainer>
          <AreaChart data={trend} margin={{ left: -12, right: 6, top: 8 }}>
            <defs><linearGradient id="frg" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#22D3EE" stopOpacity={0.35} /><stop offset="100%" stopColor="#22D3EE" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="week" tick={AX} tickFormatter={fmt.shortDate} tickLine={false} axisLine={false} minTickGap={30} />
            <YAxis tick={AX} domain={['dataMin - 2', 100]} tickFormatter={(v) => `${v.toFixed(0)}%`} tickLine={false} axisLine={false} />
            <Tooltip content={<ChartTooltip formatter={(v) => `${v.toFixed(2)}%`} labelFormatter={(l) => `Week of ${fmt.date(l)}`} />} />
            <Area dataKey="fill_rate" name="Fill rate" stroke="#22D3EE" strokeWidth={2} fill="url(#frg)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-fg-3">Weekly fill rate is noisy; the KPI compares 13-week aggregates. Source: <span className="font-mono">weekly_demand</span> (demand_units, shipped_units).</p>
    </Drawer>
  )
}

function Briefing({ cmo, skus, recs, brief, totalExposure, loading }) {
  const nav = useNavigate()
  if (loading || !cmo) return <SkeletonPanel rows={9} className="h-full" />
  const comps = cmoRiskComponents(cmo)
  const affected = (skus || []).filter((s) => s.risk_band !== 'Low').slice(0, 4)
  const ids = new Set((skus || []).map((s) => s.id))
  const related = (recs || []).filter((r) => ids.has(r.product_id))
  const actions = (related.length ? related : recs || []).slice(0, 3)
  const share = totalExposure ? cmo.expected_exposure / totalExposure : null
  return (
    <Panel title="AI Executive Briefing" icon={Sparkles} className="flex h-full flex-col" bodyClass="flex flex-1 flex-col gap-4 p-5 pt-4"
      actions={<Chip tone="slate" title="Findings are computed by the risk engine; narrative text is template-generated unless a local LLM is configured.">Computed · {brief?.source || 'template'}</Chip>}>
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3 rounded-2xl border border-crit/25 bg-gradient-to-br from-crit/[0.10] to-transparent p-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-crit/40 bg-crit/10 text-crit"><AlertTriangle size={20} /></span>
        <div className="min-w-0">
          <div className="text-[15px] font-semibold leading-snug text-fg">{cmo.name} in {cmo.city}, {cmo.country} is the most critical supply risk.</div>
          <p className="mt-1 text-[13px] leading-relaxed text-fg-2">
            Risk index <b className="text-crit tnum">{cmo.risk_index.toFixed(0)}</b> ({cmo.risk_level}). Primary site for {cmo.skus_primary} SKUs, {cmo.high_risk_skus} of them high risk,
            carrying <b className="text-fg tnum">{fmt.usd(cmo.expected_exposure)}</b> expected exposure{share != null && <> ({fmt.pct(share)} of portfolio)</>}.
          </p>
        </div>
      </motion.div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <div className="label-xs mb-2 flex items-center gap-1.5">Root causes <InfoTip label={CMO_FORMULA} /></div>
          <div className="space-y-2">
            {comps.slice(0, 4).map((c) => (
              <div key={c.key}>
                <div className="flex justify-between text-xs"><span className="text-fg-2">{c.label}</span><span className="tnum text-fg">{c.points.toFixed(1)} / {c.weight}</span></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.05]"><motion.div initial={{ width: 0 }} animate={{ width: `${(c.points / c.weight) * 100}%` }} transition={{ duration: 0.8 }} className="h-full rounded-full bg-gradient-to-r from-crit/60 to-crit" /></div>
                <div className="mt-0.5 text-[11px] text-fg-3">{c.evidence}</div>
              </div>
            ))}
          </div>
        </div>
        <div>
          <div className="label-xs mb-2">Affected products</div>
          <div className="space-y-1.5">
            {affected.length === 0 && <div className="text-xs text-fg-3">No medium/high-risk SKUs at this site.</div>}
            {affected.map((s) => (
              <Link key={s.id} to={`/sku/${s.id}`} className="flex items-center justify-between gap-2 rounded-lg border border-line-soft px-2.5 py-1.5 text-xs transition hover:border-accent/40">
                <span className="min-w-0"><span className="block truncate text-fg">{s.name}</span><span className="font-mono text-[10px] text-fg-3">{s.sku_code} · {fmt.usd(s.expected_exposure)}</span></span>
                <RiskBadge band={s.risk_band} size="xs" />
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div>
        <div className="label-xs mb-2 text-accent/80">Suggested mitigation · {related.length ? 'for affected products' : 'highest net benefit'}</div>
        <div className="space-y-1.5">
          {actions.length === 0 && <div className="text-xs text-fg-3">No pending recommendations.</div>}
          {actions.map((r) => (
            <div key={r.id} className="flex items-start gap-2.5 text-[13px]">
              <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-accent" />
              <span className="min-w-0 flex-1 text-fg-2"><span className="text-fg">{r.title}</span> <span className="text-fg-3">· {r.sku_code}</span></span>
              <span className="shrink-0 text-xs tnum text-low">+{fmt.usd(r.net_benefit)}</span>
            </div>
          ))}
        </div>
      </div>

      {brief?.text && (
        <details className="group rounded-xl border border-line-soft bg-ink-950/40 px-3 py-2 text-xs text-fg-2">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-fg-3 hover:text-fg-2"><ChevronRight size={13} className="transition group-open:rotate-90" />Supporting evidence · portfolio brief</summary>
          <p className="mt-2 leading-relaxed">{brief.text}</p>
        </details>
      )}

      <div className="mt-auto grid gap-2 sm:grid-cols-[1.4fr_1fr]">
        <button className="btn-primary h-12 text-[15px]" onClick={() => nav(`/scenarios?cmo=${cmo.id}&weeks=4`)}><Play size={17} fill="currentColor" />Run simulation</button>
        <button className="btn-ghost h-12" onClick={() => nav(`/approvals?cmo=${cmo.id}`)}>Review recommendations<ArrowRight size={15} /></button>
      </div>
    </Panel>
  )
}

export default function Dashboard() {
  const nav = useNavigate()
  const summary = useApiQuery('/api/dashboard/summary')
  const outlook = useApiQuery('/api/dashboard/outlook')
  const cmos = useApiQuery('/api/cmos')
  const recs = useApiQuery('/api/recommendations?status=pending')
  const brief = useApiQuery('/api/dashboard/brief', { staleTime: 120_000 })
  const sites = useSites(cmos.data?.items)
  const focus = cmos.data?.items?.[0]
  const focusSkus = useApiQuery(focus ? `/api/skus?cmo_id=${focus.id}&limit=50` : null)
  const [selected, setSelected] = useState(null)
  const [frOpen, setFrOpen] = useState(false)

  const s = summary.data
  const k = s?.kpis
  const out = outlook.data?.weeks
  const pendingByType = useMemo(() => {
    const m = {}
    for (const r of recs.data?.items || []) m[r.action_type] = (m[r.action_type] || 0) + 1
    return Object.entries(m).sort((a, b) => b[1] - a[1])
  }, [recs.data])
  const pendingValue = (recs.data?.items || []).reduce((a, r) => a + r.est_avoided_loss, 0)
  const selSite = sites.find((x) => x.id === selected)

  if (summary.error) return <ErrorState error={summary.error} onRetry={summary.refetch} />

  const frDelta = k ? k.fill_rate_13w - k.fill_rate_prev_13w : null
  const maxExp = Math.max(...(s?.top_risks || []).map((r) => r.expected_exposure), 1)
  const peak = out?.[out.length - 1]

  return (
    <div className="space-y-5">
      {/* KPI row */}
      <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4 xl:grid-cols-4">
        <KpiCard index={0} icon={Layers} label="Financial Exposure" loading={!k} value={k?.expected_exposure_12w} format={fmt.usd}
          spark={out?.map((w) => w.cumulative_exposure)} sparkLabel="Cumulative projected exposure by week"
          sub={`Probability-weighted · 12 weeks · ${fmt.usd(k?.revenue_at_risk_12w)} revenue at risk`} info={EXPOSURE_FORMULA} onClick={() => nav('/risk?sort=exposure')} />
        <KpiCard index={1} icon={AlertTriangle} tone="crit" label="High-Risk SKUs" loading={!k} value={k?.high_risk} format={(v) => fmt.num(v)}
          spark={s?.stockout_timeline.map((t) => t.skus)} sparkColor="#FF6B72" sparkLabel="SKUs projected out of stock, cumulative by week"
          sub={`of ${k?.skus_total ?? '–'} SKUs · ${k?.projected_stockouts_4w ?? '–'} projected stock-outs ≤ 4 wks`} info="P(stock-out within 8 weeks) ≥ 50%. Sparkline: SKUs projected out of stock by week on the expected path." onClick={() => nav('/risk?band=High')} />
        <KpiCard index={2} icon={Boxes} tone="cyan" label="Fill Rate" loading={!k} value={k?.fill_rate_13w} format={(v) => `${v.toFixed(1)}%`}
          delta={frDelta != null ? { text: `${Math.abs(frDelta).toFixed(1)} pts`, good: frDelta >= 0, up: frDelta >= 0 } : null}
          spark={s?.fill_rate_trend.slice(-26).map((t) => t.fill_rate)} sparkColor="#22D3EE" sparkLabel="Weekly fill rate, last 26 weeks"
          sub="Network fulfillment · last 13 weeks vs prior 13" onClick={() => setFrOpen(true)} />
        <KpiCard index={3} icon={ClipboardCheck} tone="med" label="Pending Approvals" loading={!k} value={k?.pending_approvals} format={(v) => fmt.num(v)}
          sub={`${fmt.usd(pendingValue)} projected avoided loss awaiting signature`} onClick={() => nav('/approvals')}
          extra={pendingByType.length > 0 && (
            <div className="space-y-1" aria-label="Pending by action type">
              {pendingByType.slice(0, 3).map(([t, n]) => (
                <div key={t} className="flex items-center gap-1.5 text-[10px] text-fg-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.05]"><div className="h-full rounded-full bg-med/80" style={{ width: `${(n / (k?.pending_approvals || 1)) * 100}%` }} /></div>
                  <span className="w-7 text-right tnum">{n}</span>
                </div>
              ))}
            </div>
          )} />
      </div>

      {/* Globe + briefing */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="Global Supply Risk" icon={Globe2} bodyClass="relative min-h-[440px] flex-1 p-0 sm:min-h-[500px]" className="flex flex-col overflow-hidden"
          actions={focus && <Chip tone="crit"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-crit" />Focus: {focus.name} · {focus.city}, {focus.country}</Chip>}>
          <div className="absolute inset-0 top-3">
            {cmos.isLoading ? <div className="grid h-full place-items-center"><Skeleton className="h-72 w-72 rounded-full" /></div> : (
              <NetworkGlobe sites={sites} selectedId={selected} onSelect={setSelected} className="h-full" />
            )}
            {selSite && (
              <motion.div initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} className="glass absolute right-3 top-3 z-10 w-64 rounded-2xl p-4 text-sm">
                <div className="flex items-start justify-between gap-2"><div><div className="font-semibold">{selSite.name}</div><div className="text-xs text-fg-3">{selSite.city}, {selSite.country} · {selSite.site_type}</div></div><RiskBadge band={selSite.risk_level} size="xs" /></div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div><div className="text-fg-3">Risk index</div><div className="tnum text-fg">{selSite.risk_index.toFixed(1)}</div></div>
                  <div><div className="text-fg-3">OTIF 26w</div><div className="tnum text-fg">{fmt.pct(selSite.otif_26w)}</div></div>
                  <div><div className="text-fg-3">SKUs</div><div className="tnum text-fg">{selSite.skus_primary} ({selSite.high_risk_skus} high)</div></div>
                  <div><div className="text-fg-3">Exposure</div><div className="tnum text-fg">{fmt.usd(selSite.expected_exposure)}</div></div>
                </div>
                <div className="mt-3 flex gap-2">
                  <button className="btn-ghost flex-1 px-2 py-1.5 text-xs" onClick={() => nav(`/network?id=${selSite.id}`)}><Eye size={13} />Inspect</button>
                  <button className="btn-primary flex-1 px-2 py-1.5 text-xs" onClick={() => nav(`/scenarios?cmo=${selSite.id}&weeks=4`)}><Play size={12} />Simulate</button>
                </div>
              </motion.div>
            )}
          </div>
        </Panel>
        <Briefing cmo={focus} skus={focusSkus.data?.items} recs={recs.data?.items} brief={brief.data} totalExposure={k?.expected_exposure_12w} loading={cmos.isLoading || summary.isLoading} />
      </div>

      {/* Trend + ranked products */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Panel title="Supply Risk Trend" subtitle="Cumulative probability-weighted exposure, next 12 weeks" icon={TrendingUp}
          actions={<Legend items={[{ label: 'Exposure (USD)', color: '#36F5C4' }, { label: 'Adverse path', color: '#FF6B72', dashed: true }]} />}>
          {!out ? <Skeleton className="h-64" /> : (
            <div className="h-64 sm:h-72">
              <ResponsiveContainer>
                <AreaChart data={out} margin={{ left: 0, right: 12, top: 18 }}>
                  <defs><linearGradient id="expg" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#36F5C4" stopOpacity={0.45} /><stop offset="100%" stopColor="#36F5C4" stopOpacity={0.02} /></linearGradient></defs>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="week" tick={AX} tickFormatter={(w) => `Wk ${w}`} tickLine={false} axisLine={false} />
                  <YAxis tick={AX} tickFormatter={fmt.usd} tickLine={false} axisLine={false} width={64} />
                  <Tooltip content={<ChartTooltip formatter={(v) => fmt.usdFull(v)} labelFormatter={(w, p) => `Week ${w} · ${fmt.date(p?.[0]?.payload?.date)}`} />} />
                  <Line dataKey="cumulative_adverse_path" name="Adverse path (if stock-out materialises)" stroke="#FF6B72" strokeDasharray="5 5" strokeWidth={1.4} dot={false} />
                  <Area dataKey="cumulative_exposure" name="Expected exposure" stroke="#36F5C4" strokeWidth={2.4} fill="url(#expg)" animationDuration={1200} />
                  {peak && <ReferenceDot x={peak.week} y={peak.cumulative_exposure} r={5} fill="#36F5C4" stroke="#030D12" strokeWidth={2} label={{ value: fmt.usd(peak.cumulative_exposure), position: 'top', fill: '#F4FAFC', fontSize: 12, fontWeight: 600 }} />}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="mt-2 text-[11px] text-fg-3">Same model inputs as the SKU risk scores; week 12 reconciles with total portfolio exposure.</p>
        </Panel>

        <Panel title="Risk-Ranked Products" subtitle="Top expected exposure" icon={Package} actions={<Link to="/risk" className="btn-subtle px-2 py-1 text-xs">View all<ArrowRight size={13} /></Link>} bodyClass="px-2 pb-3 pt-2 sm:px-3">
          {!s ? <div className="space-y-2 p-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead><tr className="border-b border-line-soft"><th className="px-3 py-2">#</th><th className="py-2">Product (SKU)</th><th>Therapeutic area</th><th>Risk</th><th className="text-right">Exposure</th><th className="px-3 text-right">Est. impact</th></tr></thead>
                <tbody>
                  {s.top_risks.slice(0, 7).map((r, i) => (
                    <tr key={r.id} onClick={() => nav(`/sku/${r.id}`)} className="cursor-pointer border-b border-line-soft/60 transition hover:bg-accent/[0.04]">
                      <td className="px-3 py-2.5 text-fg-3 tnum">{i + 1}</td>
                      <td className="py-2.5"><div className="max-w-[220px] truncate text-fg">{r.molecule}</div><div className="font-mono text-[11px] text-fg-3">{r.sku_code} · {r.strength}</div></td>
                      <td className="text-fg-2">{r.therapeutic_area}</td>
                      <td><RiskBadge band={r.risk_band} prob={r.prob_backorder} size="xs" /></td>
                      <td><ValueBar value={r.expected_exposure} max={maxExp} color={riskColor(r.risk_band)} /></td>
                      <td className="px-3 text-right text-xs text-fg-2">{r.projected_stockout_week != null ? (r.projected_stockout_week === 0 ? 'Stock-out this week' : `Stock-out in ${r.projected_stockout_week * 7} days`) : `${r.weeks_of_supply.toFixed(1)} wks supply`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      {/* analytics row */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="Inventory Shortage Timeline" subtitle="SKUs projected out of stock (cumulative)" icon={CalendarClock}>
          {!s ? <Skeleton className="h-56" /> : (
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={s.stockout_timeline} margin={{ left: -18, right: 4 }} barCategoryGap={5}>
                  <defs><linearGradient id="sog" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#FF6B72" /><stop offset="100%" stopColor="#FF6B72" stopOpacity={0.25} /></linearGradient></defs>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="week" tick={AX} tickFormatter={(w) => `W${w}`} tickLine={false} axisLine={false} />
                  <YAxis tick={AX} allowDecimals={false} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: 'rgba(255,255,255,0.03)' }} content={<ChartTooltip labelFormatter={(w) => `Week ${w}`} />} />
                  <Bar dataKey="skus" name="SKUs out of stock" fill="url(#sog)" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
        <Panel title="Manufacturer Risk Distribution" subtitle="CMO risk index, all sites" icon={Factory} actions={<InfoTip label={CMO_FORMULA} />}>
          {!cmos.data ? <Skeleton className="h-56" /> : (
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={cmos.data.items} margin={{ left: -18, right: 4 }} barCategoryGap={3}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="name" tick={{ ...AX, fontSize: 9 }} tickFormatter={(n) => n.replace('CMO ', '')} interval={0} angle={-40} textAnchor="end" height={42} tickLine={false} axisLine={false} />
                  <YAxis tick={AX} domain={[0, 100]} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: 'rgba(255,255,255,0.03)' }} content={<ChartTooltip formatter={(v) => v.toFixed(1)} labelFormatter={(n, p) => `${n} · ${p?.[0]?.payload?.city}`} />} />
                  <Bar dataKey="risk_index" name="Risk index" radius={[4, 4, 0, 0]} onClick={(d) => nav(`/cmos?id=${d.id}`)} cursor="pointer">
                    {cmos.data.items.map((c) => <Cell key={c.id} fill={riskColor(c.risk_level)} fillOpacity={0.85} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
        <Panel title="Exposure by Therapeutic Area" subtitle="Expected exposure, 12 weeks" icon={PieChart}>
          {!s ? <Skeleton className="h-56" /> : (
            <div className="h-56">
              <ResponsiveContainer>
                <BarChart data={s.risk_by_area.slice(0, 8)} layout="vertical" margin={{ left: 4, right: 12 }} barCategoryGap={4}>
                  <defs><linearGradient id="areag" x1="0" x2="1" y1="0" y2="0"><stop offset="0%" stopColor="#14D9B1" stopOpacity={0.35} /><stop offset="100%" stopColor="#36F5C4" /></linearGradient></defs>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="area" width={104} tick={{ ...AX, fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: 'rgba(255,255,255,0.03)' }} content={<ChartTooltip formatter={(v) => fmt.usdFull(v)} labelFormatter={(a, p) => `${a} · ${p?.[0]?.payload?.High ?? 0} high-risk SKUs`} />} />
                  <Bar dataKey="exposure" name="Exposure" fill="url(#areag)" radius={[0, 5, 5, 0]} onClick={(d) => nav(`/risk?area=${encodeURIComponent(d.area)}`)} cursor="pointer" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Supplier Watchlist" subtitle="Highest-risk contract manufacturers" icon={Eye} actions={<Link to="/cmos" className="btn-subtle px-2 py-1 text-xs">Manufacturer network<ArrowRight size={13} /></Link>} bodyClass="px-2 pb-3 pt-2 sm:px-3">
        {!cmos.data ? <Skeleton className="m-3 h-40" /> : cmos.data.items.length === 0 ? <EmptyState title="No manufacturers" /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="border-b border-line-soft"><th className="px-3 py-2">Manufacturer</th><th>Location</th><th className="text-right">Risk index</th><th className="text-right">OTIF 26w</th><th className="text-right">Avg delay</th><th className="text-right">Quality 13w</th><th className="text-right">Critical 26w</th><th>Inspection</th><th className="px-3 text-right">Exposure</th></tr></thead>
              <tbody>
                {cmos.data.items.slice(0, 6).map((c) => (
                  <tr key={c.id} onClick={() => nav(`/cmos?id=${c.id}`)} className="cursor-pointer border-b border-line-soft/60 transition hover:bg-accent/[0.04]">
                    <td className="px-3 py-2.5"><span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: riskColor(c.risk_level) }} />{c.name}</span></td>
                    <td className="text-fg-2">{c.city}, {c.country}</td>
                    <td className="text-right tnum" style={{ color: riskColor(c.risk_level) }}>{c.risk_index.toFixed(1)}</td>
                    <td className="text-right tnum">{fmt.pct(c.otif_26w)}</td>
                    <td className="text-right tnum">{c.avg_delay_weeks.toFixed(1)} wk</td>
                    <td className="text-right tnum">{c.quality_events_13w}</td>
                    <td className="text-right tnum">{c.critical_events_26w}</td>
                    <td>{c.inspection_outcome ? <Chip tone={c.inspection_outcome === 'OAI' ? 'crit' : c.inspection_outcome === 'VAI' ? 'med' : 'low'}>{c.inspection_outcome}</Chip> : <span className="text-fg-3">–</span>}</td>
                    <td className="px-3 text-right tnum">{fmt.usd(c.expected_exposure)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <FillRateDrawer open={frOpen} onClose={() => setFrOpen(false)} trend={s?.fill_rate_trend} k={k} />
    </div>
  )
}

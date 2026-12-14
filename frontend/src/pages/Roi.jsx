import { useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Landmark, SlidersHorizontal, Waves, Scale, Sigma, RotateCcw, Info, ArrowLeftRight, Loader2 } from 'lucide-react'
import { api } from '../api'
import { useApiQuery } from '../lib/query'
import { fmt } from '../lib/format'
import { AX, AnimatedNumber, ChartTooltip, ErrorState, PageHeader, Panel, Skeleton, Slider, Stat } from '../components/ui'

const FIELDS = [
  ['Business baseline', [
    ['annual_net_revenue_usd', 'Annual net revenue', 10e6, 1e9, 5e6, fmt.usd],
    ['current_fill_rate_pct', 'Current fill rate', 80, 99.5, 0.5, (v) => `${v}%`],
    ['gross_margin_pct', 'Gross margin', 10, 70, 1, (v) => `${v}%`],
  ]],
  ['Improvement levers', [
    ['target_fill_rate_improvement_pts', 'Fill-rate improvement', 0, 5, 0.1, (v) => `+${v.toFixed(1)} pts`],
    ['share_of_shortfall_with_fts_penalty_pct', 'Shortfall under FTS contracts', 0, 100, 5, (v) => `${v}%`],
    ['avg_fts_penalty_pct_of_shortfall_value', 'Avg FTS penalty (of shortfall value)', 0, 100, 5, (v) => `${v}%`],
    ['expedite_spend_usd', 'Annual expedite spend', 0, 5e6, 50e3, fmt.usd],
    ['expedite_spend_reduction_pct', 'Expedite spend reduction', 0, 60, 5, (v) => `${v}%`],
  ]],
  ['Planning effort', [
    ['planners', 'Supply planners', 1, 40, 1, (v) => `${v}`],
    ['planner_hours_per_week_on_risk_review', 'Hours / week on risk review', 1, 30, 1, (v) => `${v} h`],
    ['loaded_cost_per_hour_usd', 'Loaded cost per hour', 30, 200, 5, (v) => `$${v}`],
    ['time_saved_pct', 'Time saved', 0, 90, 5, (v) => `${v}%`],
  ]],
  ['Investment', [
    ['implementation_cost_usd', 'Implementation cost', 20e3, 2e6, 10e3, fmt.usd],
    ['annual_run_cost_usd', 'Annual run cost', 0, 500e3, 5e3, fmt.usd],
  ]],
]
const SENS = [
  ['target_fill_rate_improvement_pts', 'Fill-rate improvement'],
  ['gross_margin_pct', 'Gross margin'],
  ['annual_net_revenue_usd', 'Annual net revenue'],
  ['avg_fts_penalty_pct_of_shortfall_value', 'FTS penalty rate'],
  ['implementation_cost_usd', 'Implementation cost'],
  ['time_saved_pct', 'Planner time saved'],
]

function useDebounced(v, ms) {
  const [d, setD] = useState(v)
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t) }, [v, ms])
  return d
}

export default function Roi() {
  const defs = useApiQuery('/api/roi/defaults', { staleTime: Infinity })
  const summary = useApiQuery('/api/dashboard/summary')
  const [inp, setInp] = useState(null)
  const [res, setRes] = useState(null)
  const [sens, setSens] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (defs.data && !inp) { setInp(defs.data.defaults); setRes(defs.data.result) } }, [defs.data, inp])
  const d = useDebounced(inp, 250)
  useEffect(() => {
    if (!d) return
    let live = true
    setBusy(true)
    api('/api/roi/calculate', { method: 'POST', body: d }).then((r) => { if (live) { setRes(r); setErr(null) } }).catch((e) => live && setErr(e)).finally(() => live && setBusy(false))
    return () => { live = false }
  }, [d])
  const dSens = useDebounced(inp, 700)
  useEffect(() => {
    if (!dSens) return
    let live = true
    Promise.all(SENS.flatMap(([k]) => [0.75, 1.25].map((m) => api('/api/roi/calculate', { method: 'POST', body: { ...dSens, [k]: dSens[k] * m } }))))
      .then((rs) => { if (live) setSens(SENS.map(([k, l], i) => ({ key: k, label: l, low: rs[2 * i].three_year_net, high: rs[2 * i + 1].three_year_net }))) })
      .catch(() => {})
    return () => { live = false }
  }, [dSens])

  const waterfall = useMemo(() => {
    if (!res) return []
    const b = res.benefits
    const steps = [['Margin', b.recovered_gross_margin], ['FTS avoided', b.fts_penalties_avoided], ['Planner time', b.planner_time_value], ['Expedite', b.expedite_savings]]
    let run = 0
    const out = steps.map(([n, v]) => { const r = { n, base: run, v, c: '#36F5C4' }; run += v; return r })
    out.push({ n: 'Annual benefit', base: 0, v: res.annual_benefit, c: '#22D3EE', total: true })
    out.push({ n: 'Implementation', base: res.annual_benefit - res.inputs.implementation_cost_usd, v: res.inputs.implementation_cost_usd, c: '#FF6B72', neg: true })
    out.push({ n: 'Run cost (yr 1)', base: res.year1_net, v: res.inputs.annual_run_cost_usd, c: '#FFB547', neg: true })
    out.push({ n: 'Year-1 net', base: Math.min(0, res.year1_net), v: Math.abs(res.year1_net), c: res.year1_net >= 0 ? '#14D9B1' : '#FF6B72', total: true, signed: res.year1_net })
    return out
  }, [res])

  if (defs.error) return <ErrorState error={defs.error} onRetry={defs.refetch} />
  if (!inp || !res) return <div className="grid gap-5 lg:grid-cols-3"><Skeleton className="h-96" /><Skeleton className="h-96 lg:col-span-2" /></div>
  const set = (k, v) => setInp({ ...inp, [k]: v })
  const k = summary.data?.kpis
  const baseNet = res.three_year_net
  const sensRows = (sens || []).map((s) => ({ ...s, lowD: s.low - baseNet, highD: s.high - baseNet })).sort((a, b) => Math.abs(b.highD - b.lowD) - Math.abs(a.highD - a.lowD))
  return (
    <div>
      <PageHeader eyebrow="Financial impact" title="Financial Impact & ROI" subtitle="An executive business case with every assumption editable. Outputs are recalculated by the backend ROI model on each change.">
        <button className="btn-ghost" onClick={() => setInp(defs.data.defaults)}><RotateCcw size={15} />Reset assumptions</button>
      </PageHeader>
      <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-med/25 bg-med/[0.05] px-4 py-3 text-xs leading-relaxed text-fg-2">
        <Info size={15} className="mt-0.5 shrink-0 text-med" />
        <span><b className="text-fg">Directional model.</b> Defaults are industry-typical placeholders, not any company’s financials. Replace them with finance-approved figures before using the outputs for decisions. Projected benefits are not realised savings.</span>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
        <Stat label="Portfolio exposure (synthetic)" value={fmt.usd(k?.expected_exposure_12w)} sub="Model, next 12 weeks" tone="crit" />
        <Stat label="Approved avoided loss (proj.)" value={fmt.usd(k?.approved_avoided_loss)} sub="Signed recommendations" tone="low" />
        <div className="panel p-4"><div className="label-xs">Annual benefit</div><AnimatedNumber value={res.annual_benefit} format={fmt.usd} className="mt-1.5 block text-xl font-semibold text-accent" /><div className="mt-1 text-[11px] text-fg-3">Projected, steady state</div></div>
        <div className="panel p-4"><div className="label-xs">3-year net benefit</div><AnimatedNumber value={res.three_year_net} format={fmt.usd} className="mt-1.5 block text-xl font-semibold" /><div className="mt-1 text-[11px] text-fg-3">After implementation + run cost</div></div>
        <div className="panel p-4"><div className="label-xs">3-year ROI</div><AnimatedNumber value={res.three_year_roi_pct} format={(v) => `${v.toFixed(0)}%`} className="mt-1.5 block text-xl font-semibold text-low" /><div className="mt-1 text-[11px] text-fg-3">Net ÷ total cost</div></div>
        <div className="panel p-4"><div className="label-xs">Payback</div><div className="mt-1.5 text-xl font-semibold tnum">{res.payback_months == null ? 'n/a' : `${res.payback_months} mo`}</div><div className="mt-1 text-[11px] text-fg-3">Implementation ÷ monthly net</div></div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
        <Panel title="Assumptions" icon={SlidersHorizontal} actions={busy && <Loader2 size={15} className="animate-spin text-accent" />}>
          <div className="space-y-6">
            {FIELDS.map(([g, fs]) => (
              <div key={g}>
                <div className="label-xs mb-3">{g}</div>
                <div className="space-y-4">{fs.map(([key, label, min, max, step, f]) => <Slider key={key} label={label} value={inp[key]} min={min} max={max} step={step} format={f} onChange={(v) => set(key, v)} />)}</div>
                {g === 'Business baseline' && k && (
                  <button className="mt-3 text-xs text-accent hover:underline" onClick={() => set('annual_net_revenue_usd', Math.round(k.annual_net_revenue))}>Use synthetic portfolio revenue ({fmt.usd(k.annual_net_revenue)})</button>
                )}
              </div>
            ))}
          </div>
          {err && <div className="mt-4"><ErrorState error={err} compact /></div>}
        </Panel>

        <div className="min-w-0 space-y-5">
          <Panel title="Year-1 value waterfall" icon={Waves} subtitle="Benefit components build the annual benefit; investment reduces it to year-1 net">
            <div className="h-80">
              <ResponsiveContainer>
                <BarChart data={waterfall} margin={{ top: 24, left: 4, right: 8 }} barCategoryGap="18%">
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="n" tick={{ ...AX, fontSize: 10 }} interval={0} tickLine={false} axisLine={false} />
                  <YAxis tick={AX} tickFormatter={fmt.usd} tickLine={false} axisLine={false} width={62} />
                  <ReferenceLine y={0} stroke="rgba(148,174,184,0.3)" />
                  <Tooltip cursor={{ fill: 'rgba(255,255,255,0.03)' }} content={({ active, payload }) => active && payload?.length ? (
                    <div className="rounded-xl border border-line bg-ink-900/95 px-3 py-2 text-xs shadow-2xl"><div className="text-fg">{payload[0].payload.n}</div><div className="tnum text-fg-2">{payload[0].payload.neg ? '−' : ''}{fmt.usdFull(payload[0].payload.signed ?? payload[0].payload.v)}</div></div>
                  ) : null} />
                  <Bar dataKey="base" stackId="w" fill="transparent" />
                  <Bar dataKey="v" stackId="w" radius={[6, 6, 0, 0]} animationDuration={900}>
                    {waterfall.map((w) => <Cell key={w.n} fill={w.c} fillOpacity={w.total ? 0.95 : 0.75} />)}
                    <LabelList dataKey="v" position="top" content={({ x, y, width, index }) => { const w = waterfall[index]; return <text x={x + width / 2} y={y - 6} textAnchor="middle" fill="#F4FAFC" fontSize={11}>{w.neg ? '−' : ''}{fmt.usd(w.signed ?? w.v)}</text> }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <div className="grid gap-5 2xl:grid-cols-2">
            <Panel title="Sensitivity · 3-year net" icon={Scale} subtitle="Each assumption moved −25% / +25% (others held), recalculated by the backend">
              {!sens ? <Skeleton className="h-64" /> : (
                <div className="h-64">
                  <ResponsiveContainer>
                    <BarChart data={sensRows} layout="vertical" margin={{ left: 4, right: 16 }} barCategoryGap={6} stackOffset="sign">
                      <XAxis type="number" tick={AX} tickFormatter={fmt.usd} tickLine={false} axisLine={false} />
                      <YAxis type="category" dataKey="label" width={136} tick={{ ...AX, fontSize: 11 }} tickLine={false} axisLine={false} />
                      <ReferenceLine x={0} stroke="rgba(148,174,184,0.4)" />
                      <Tooltip cursor={{ fill: 'rgba(255,255,255,0.03)' }} content={<ChartTooltip formatter={(v) => `${v >= 0 ? '+' : ''}${fmt.usd(v)}`} />} />
                      <Bar dataKey="lowD" name="−25%" fill="#FF6B72" fillOpacity={0.8} radius={4} />
                      <Bar dataKey="highD" name="+25%" fill="#36F5C4" fillOpacity={0.8} radius={4} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
              <div className="mt-1 text-[11px] text-fg-3">Change vs current 3-year net of {fmt.usd(baseNet)}.</div>
            </Panel>
            <Panel title="Before and after" icon={ArrowLeftRight} subtitle="Operating metrics implied by the assumptions">
              <div className="space-y-4">
                {[
                  ['Fill rate', inp.current_fill_rate_pct, Math.min(100, inp.current_fill_rate_pct + inp.target_fill_rate_improvement_pts), (v) => `${v.toFixed(1)}%`, 100],
                  ['Planner hours on risk review / yr', inp.planners * inp.planner_hours_per_week_on_risk_review * 48, inp.planners * inp.planner_hours_per_week_on_risk_review * 48 * (1 - inp.time_saved_pct / 100), (v) => fmt.num(v), null],
                  ['Expedite spend / yr', inp.expedite_spend_usd, inp.expedite_spend_usd * (1 - inp.expedite_spend_reduction_pct / 100), fmt.usd, null],
                ].map(([l, a, b, f, cap]) => {
                  const max = cap || Math.max(a, b, 1)
                  return (
                    <div key={l}>
                      <div className="mb-1.5 text-xs text-fg-2">{l}</div>
                      {[['Today', a, 'rgba(148,174,184,0.5)'], ['With SupplyGuard', b, '#36F5C4']].map(([n, v, c]) => (
                        <div key={n} className="mb-1 grid grid-cols-[110px_1fr_72px] items-center gap-2 text-xs">
                          <span className="text-fg-3">{n}</span>
                          <div className="h-2 overflow-hidden rounded-full bg-white/[0.05]"><div className="h-full rounded-full transition-all duration-500" style={{ width: `${(v / max) * 100}%`, background: c }} /></div>
                          <span className="text-right tnum text-fg">{f(v)}</span>
                        </div>
                      ))}
                    </div>
                  )
                })}
              </div>
            </Panel>
          </div>

          <Panel title="Formulas" icon={Sigma}>
            <div className="grid gap-3 font-mono text-[11.5px] leading-relaxed text-fg-2 lg:grid-cols-2">
              {[
                ['Recovered sales', 'revenue × fill-rate improvement pts / 100', res.inputs.annual_net_revenue_usd * res.inputs.target_fill_rate_improvement_pts / 100],
                ['Recovered margin', 'recovered sales × gross margin %', res.benefits.recovered_gross_margin],
                ['FTS penalties avoided', 'recovered sales × FTS share % × penalty %', res.benefits.fts_penalties_avoided],
                ['Planner time value', 'planners × hrs/wk × 48 × $/hr × time saved %', res.benefits.planner_time_value],
                ['Expedite savings', 'expedite spend × reduction %', res.benefits.expedite_savings],
                ['3-year net', '3 × annual benefit − implementation − 3 × run cost', res.three_year_net],
                ['3-year ROI', '3-year net ÷ (implementation + 3 × run cost)', null],
                ['Payback (months)', 'implementation ÷ ((annual benefit − run cost) ÷ 12)', null],
              ].map(([n, f, v]) => (
                <div key={n} className="rounded-xl border border-line-soft bg-ink-950/40 px-3 py-2">
                  <div className="font-sans text-xs text-fg">{n}{v != null && <span className="float-right tnum text-accent">{fmt.usdFull(v)}</span>}</div>
                  <div>{f}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-1.5 text-[11px] text-fg-3"><Landmark size={12} />Source: backend/app/services/finance.py · {res.note}</div>
          </Panel>
        </div>
      </div>
    </div>
  )
}

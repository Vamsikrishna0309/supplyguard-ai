import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, XAxis, YAxis, Tooltip } from 'recharts'
import { ChevronLeft, ChevronRight, Maximize, Minimize, RotateCcw, X, Loader2, ArrowRight, PenLine, ScrollText, UserCheck, Cpu, Lock } from 'lucide-react'
import { api } from '../api'
import { useApiQuery } from '../lib/query'
import { fmt } from '../lib/format'
import { ACTION_LABEL, cmoRiskComponents } from '../lib/domain'
import NetworkGlobe, { useSites } from '../components/globe/NetworkGlobe'
import { LogoMark } from '../components/Logo'
import { AX, AnimatedNumber, ChartTooltip, Chip, ErrorState, Kbd, RiskBadge } from '../components/ui'

const WEEKS = 4
const STEPS = [
  'Global portfolio overview',
  'Select the highest-risk manufacturer',
  `Simulate a ${WEEKS}-week manufacturing disruption`,
  'Affected products and projected shortages',
  'Projected financial exposure',
  'Mitigation supported by the engine',
  'Baseline vs disruption vs mitigation',
  'Human approval workflow',
  'Executive summary',
]

function Big({ label, value, format, tone = 'text-fg', sub }) {
  return (
    <div className="rounded-2xl border border-line bg-ink-900/60 p-5">
      <div className="label-xs">{label}</div>
      <AnimatedNumber value={value} format={format} className={`mt-2 block text-[clamp(26px,2.6vw,40px)] font-semibold leading-none tracking-tight ${tone}`} />
      {sub && <div className="mt-2 text-xs text-fg-3">{sub}</div>}
    </div>
  )
}

export default function Presentation() {
  const nav = useNavigate()
  const [step, setStep] = useState(0)
  const [run, setRun] = useState(0)
  const [fs, setFs] = useState(!!document.fullscreenElement)
  const summary = useApiQuery('/api/dashboard/summary')
  const cmos = useApiQuery('/api/cmos')
  const recs = useApiQuery('/api/recommendations?status=pending')
  const roi = useApiQuery('/api/roi/defaults', { staleTime: Infinity })
  const sites = useSites(cmos.data?.items)
  const cmo = cmos.data?.items?.[0]
  const [sc, setSc] = useState({ data: null, error: null, loading: false })

  // Scenario runs (read-only simulation; the API records a SCENARIO_RUN audit entry) once per demo run.
  useEffect(() => {
    if (step < 2 || !cmo || sc.data || sc.loading || sc.error) return
    setSc({ data: null, error: null, loading: true })
    api('/api/scenarios/run', { method: 'POST', body: { cmo_id: cmo.id, outage_weeks: WEEKS, demand_shock_pct: 0, therapeutic_area: null } })
      .then((d) => setSc({ data: d, error: null, loading: false }))
      .catch((e) => setSc({ data: null, error: e, loading: false }))
  }, [step, cmo, sc])

  const total = STEPS.length
  const next = useCallback(() => setStep((s) => Math.min(s + 1, total - 1)), [total])
  const prev = useCallback(() => setStep((s) => Math.max(s - 1, 0)), [])
  const restart = useCallback(() => { setStep(0); setSc({ data: null, error: null, loading: false }); setRun((r) => r + 1) }, [])
  const toggleFs = () => (document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.().catch(() => {}))
  useEffect(() => { const h = () => setFs(!!document.fullscreenElement); document.addEventListener('fullscreenchange', h); return () => document.removeEventListener('fullscreenchange', h) }, [])
  useEffect(() => {
    const h = (e) => {
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); next() }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); prev() }
      else if (e.key.toLowerCase() === 'f') toggleFs()
      else if (e.key.toLowerCase() === 'r') restart()
      else if (e.key === 'Escape' && !document.fullscreenElement) nav('/')
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [next, prev, restart, nav])

  const k = summary.data?.kpis
  const res = sc.data
  const rows = useMemo(() => res?.rows || [], [res])
  const affectedIds = useMemo(() => new Set(rows.map((r) => r.product_id)), [rows])
  const related = (recs.data?.items || []).filter((r) => affectedIds.has(r.product_id))
  const totals = res && {
    baseline: rows.reduce((a, r) => a + r.scenario_loss - r.incremental_loss, 0),
    scenario: rows.reduce((a, r) => a + r.scenario_loss, 0),
    mitigated: rows.reduce((a, r) => a + (r.mitigated_loss ?? r.scenario_loss), 0),
  }
  const highlight = useMemo(() => new Set(step >= 1 && cmo ? [cmo.id] : []), [step, cmo])
  const loading = summary.isLoading || cmos.isLoading
  const err = summary.error || cmos.error

  const needScenario = step >= 2 && step <= 6
  const body = () => {
    if (err) return <ErrorState error={err} />
    if (loading || !k || !cmo) return <div className="grid h-60 place-items-center text-sm text-fg-3"><Loader2 className="animate-spin text-accent" /></div>
    if (needScenario && sc.loading) return <div className="flex h-60 flex-col items-center justify-center gap-3 text-sm text-fg-2"><Loader2 size={26} className="animate-spin text-accent" />Running the scenario engine for every SKU sourced from {cmo.name}…</div>
    if (needScenario && sc.error) return <ErrorState error={sc.error} />
    switch (step) {
      case 0: return (
        <div className="space-y-4">
          <p className="text-lg leading-relaxed text-fg-2">{k.skus_total} generic SKUs supplied by {k.cmos_total} contract manufacturers across {new Set(sites.map((s) => s.country)).size} countries. Every SKU is scored weekly for stock-out risk and priced in dollars.</p>
          <div className="grid grid-cols-2 gap-3">
            <Big label="Expected exposure · 12 wks" value={k.expected_exposure_12w} format={fmt.usd} tone="text-accent" sub="Probability-weighted" />
            <Big label="High-risk SKUs" value={k.high_risk} format={(v) => fmt.num(v)} tone="text-crit" sub={`${k.projected_stockouts_4w} projected stock-outs within 4 wks`} />
            <Big label="Fill rate · 13 wks" value={k.fill_rate_13w} format={(v) => `${v.toFixed(1)}%`} sub={`Prior 13 wks: ${k.fill_rate_prev_13w.toFixed(1)}%`} />
            <Big label="Actions awaiting approval" value={k.pending_approvals} format={(v) => fmt.num(v)} tone="text-med" />
          </div>
        </div>
      )
      case 1: return (
        <div className="space-y-4">
          <div className="flex items-center gap-3"><span className="text-2xl font-semibold">{cmo.name}</span><RiskBadge band={cmo.risk_level} /><span className="text-fg-2">{cmo.city}, {cmo.country} · {cmo.site_type}</span></div>
          <div className="grid grid-cols-3 gap-3">
            <Big label="Risk index" value={cmo.risk_index} format={(v) => v.toFixed(0)} tone="text-crit" sub="of 100" />
            <Big label="OTIF · 26 wks" value={(cmo.otif_26w ?? 0) * 100} format={(v) => `${v.toFixed(0)}%`} />
            <Big label="SKUs · high risk" value={cmo.skus_primary} format={(v) => `${Math.round(v)} · ${cmo.high_risk_skus}`} />
          </div>
          <div className="space-y-2">
            {cmoRiskComponents(cmo).map((c) => (
              <div key={c.key} className="grid grid-cols-[220px_1fr_60px] items-center gap-3 text-sm">
                <span className="text-fg-2">{c.label}</span>
                <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]"><motion.div initial={{ width: 0 }} animate={{ width: `${(c.points / c.weight) * 100}%` }} transition={{ duration: 0.9 }} className="h-full rounded-full bg-crit" /></div>
                <span className="text-right tnum">{c.points.toFixed(1)}</span>
              </div>
            ))}
          </div>
          <div className="text-xs text-fg-3">Transparent weighted index: OTIF, delays, quality and critical events, last inspection. Synthetic site; location at city level.</div>
        </div>
      )
      case 2: return res && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-crit/30 bg-crit/[0.07] p-5 text-lg">All open and planned receipts from <b>{cmo.name}</b> slip by <b>{WEEKS} weeks ({WEEKS * 7} days)</b>. Stock already in the warehouse is unaffected.</div>
          <div className="grid grid-cols-3 gap-3">
            <Big label="SKUs affected" value={res.affected_skus} format={(v) => fmt.num(v)} />
            <Big label="Stock out within 12 wks" value={res.skus_stocking_out} format={(v) => fmt.num(v)} tone="text-crit" />
            <Big label="Dual-sourced" value={res.dual_sourced_affected} format={(v) => fmt.num(v)} tone="text-low" />
          </div>
          <div className="text-xs text-fg-3">Computed live by the scenario engine (inventory projection for each affected SKU). No data is modified.</div>
        </div>
      )
      case 3: return res && (
        <div className="space-y-4">
          <div className="h-44">
            <ResponsiveContainer>
              <AreaChart data={res.stockout_timeline} margin={{ left: -18, right: 8, top: 8 }}>
                <defs><linearGradient id="pcg" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#FF6B72" stopOpacity={0.5} /><stop offset="100%" stopColor="#FF6B72" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="week" tick={AX} tickFormatter={(w) => `Wk ${w}`} tickLine={false} axisLine={false} />
                <YAxis tick={AX} allowDecimals={false} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip labelFormatter={(w) => `Week ${w}`} />} />
                <Area dataKey="skus_out" name="SKUs out of stock" stroke="#FF6B72" strokeWidth={2} fill="url(#pcg)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line-soft"><th className="py-2">Product</th><th>Sourcing</th><th className="text-right">Stock-out base → scenario</th><th className="text-right">Incr. loss</th></tr></thead>
            <tbody>{rows.slice(0, 6).map((r) => (
              <tr key={r.product_id} className="border-b border-line-soft/50"><td className="py-2">{r.name} <span className="font-mono text-xs text-fg-3">{r.sku_code}</span></td><td>{r.dual_sourced ? <Chip tone="low">Dual</Chip> : <Chip tone="med">Single</Chip>}</td><td className="text-right tnum">{fmt.week(r.baseline_stockout_week)} → <b>{fmt.week(r.scenario_stockout_week)}</b></td><td className="text-right tnum">{fmt.usd(r.incremental_loss)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )
      case 4: return res && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Big label="Incremental loss" value={res.incremental_loss} format={fmt.usd} tone="text-crit" sub="Lost margin + failure-to-supply penalties" />
            <Big label="Incremental lost revenue" value={res.incremental_lost_revenue} format={fmt.usd} sub="vs baseline plan" />
            <Big label="FTS penalties in scenario" value={res.scenario_penalties} format={fmt.usd} />
            <Big label="Portfolio exposure today" value={k.expected_exposure_12w} format={fmt.usd} tone="text-accent" sub="Before the disruption" />
          </div>
          <div className="text-xs text-fg-3">Loss = unfilled units × (net price − unit cost) + contractual penalty where a failure-to-supply clause applies. Prices are synthetic.</div>
        </div>
      )
      case 5: return res && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-accent/30 bg-accent/[0.06] p-5">
            <div className="label-xs text-accent/80">Bridge orders with qualified alternate CMOs</div>
            <AnimatedNumber value={res.alternate_cmo_saves} format={fmt.usd} className="mt-2 block text-4xl font-semibold text-accent" />
            <div className="mt-1 text-sm text-fg-2">of projected loss protected across {rows.filter((r) => r.alternate_cmo_saves > 0).length} dual-sourced SKUs.</div>
          </div>
          <div className="label-xs">Pending engine recommendations for affected SKUs</div>
          {related.length === 0 ? <div className="text-sm text-fg-3">None pending for these SKUs.</div> : related.slice(0, 4).map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-3 rounded-xl border border-line-soft px-4 py-3 text-sm">
              <span className="min-w-0"><Chip tone="cyan">{ACTION_LABEL[r.action_type]}</Chip> <span className="ml-1 text-fg">{r.title}</span></span>
              <span className="shrink-0 tnum text-low">+{fmt.usd(r.net_benefit)}</span>
            </div>
          ))}
        </div>
      )
      case 6: return totals && (
        <div className="space-y-3">
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={[{ n: 'Baseline', v: totals.baseline }, { n: `Disruption (${WEEKS} wks)`, v: totals.scenario }, { n: 'With mitigation', v: totals.mitigated }]} margin={{ top: 28, left: 0, right: 8 }} barCategoryGap="26%">
                <CartesianGrid vertical={false} />
                <XAxis dataKey="n" tick={{ ...AX, fontSize: 13 }} tickLine={false} axisLine={false} />
                <YAxis tick={AX} tickFormatter={fmt.usd} tickLine={false} axisLine={false} width={64} />
                <Bar dataKey="v" radius={[10, 10, 0, 0]} animationDuration={1100}>
                  {['#94AEB8', '#FF6B72', '#36F5C4'].map((c) => <Cell key={c} fill={c} fillOpacity={0.85} />)}
                  <LabelList dataKey="v" position="top" formatter={fmt.usd} fill="#F4FAFC" fontSize={15} fontWeight={600} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="text-xs text-fg-3">12-week loss across affected SKUs. Mitigation = bridge order from each SKU’s qualified alternate CMO, where one exists. Single-sourced SKUs cannot be bridged.</div>
        </div>
      )
      case 7: {
        const r = related[0] || recs.data?.items?.[0]
        return (
          <div className="space-y-4">
            {r && (
              <div className="rounded-2xl border border-line bg-ink-900/60 p-5">
                <div className="flex flex-wrap items-center gap-2"><Chip tone="cyan">{ACTION_LABEL[r.action_type]}</Chip><span className="font-mono text-xs text-fg-3">{r.sku_code}</span><Chip tone="med">pending · {r.approver_role}</Chip></div>
                <div className="mt-2 text-lg text-fg">{r.title}</div>
                <div className="mt-3 grid grid-cols-3 gap-3 text-sm"><div><div className="text-fg-3">Est. cost</div><div className="tnum">{fmt.usd(r.est_cost)}</div></div><div><div className="text-fg-3">Avoided (projected)</div><div className="tnum text-low">{fmt.usd(r.est_avoided_loss)}</div></div><div><div className="text-fg-3">Net benefit</div><div className="tnum">{fmt.usd(r.net_benefit)}</div></div></div>
              </div>
            )}
            <div className="grid grid-cols-4 gap-2">
              {[[Cpu, 'Engine proposes', 'Simulated & ranked'], [UserCheck, 'Routed by role', 'planner · qa · admin'], [PenLine, 'E-signature', 'Password + meaning'], [ScrollText, 'Audit trail', 'SHA-256 chained']].map(([I, a, b], i) => (
                <motion.div key={a} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.12 }} className="rounded-2xl border border-line-soft p-4 text-center">
                  <I size={22} className="mx-auto text-accent" /><div className="mt-2 text-sm font-medium">{a}</div><div className="text-[11px] text-fg-3">{b}</div>
                </motion.div>
              ))}
            </div>
            <div className="flex items-center gap-2 text-xs text-fg-3"><Lock size={13} />Nothing is approved during this demonstration. Approvals are decision records; no ERP transaction is executed.</div>
          </div>
        )
      }
      case 8: return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Big label="Portfolio exposure identified" value={k.expected_exposure_12w} format={fmt.usd} tone="text-accent" sub="12 weeks, probability-weighted" />
            <Big label={`Scenario impact · ${cmo.name}`} value={res?.incremental_loss ?? 0} format={fmt.usd} tone="text-crit" sub={`${WEEKS}-week disruption`} />
            <Big label="Protectable with alternates" value={res?.alternate_cmo_saves ?? 0} format={fmt.usd} tone="text-low" sub="Projected, not realised" />
            <Big label="Pending net benefit" value={(recs.data?.items || []).reduce((a, r) => a + r.net_benefit, 0)} format={fmt.usd} sub={`${k.pending_approvals} actions awaiting signature`} />
          </div>
          {roi.data && (
            <div className="rounded-2xl border border-line-soft p-4 text-sm text-fg-2">
              Directional business case with placeholder assumptions: <b className="text-fg">{fmt.usd(roi.data.result.annual_benefit)}</b> annual benefit, <b className="text-fg">{roi.data.result.three_year_roi_pct}%</b> 3-year ROI, payback <b className="text-fg">{roi.data.result.payback_months} months</b>. Replace with finance-approved inputs on the Financial Impact page.
            </div>
          )}
          <div className="text-xs text-fg-3">Independent prototype on synthetic data. Decision support only; not a validated system.</div>
        </div>
      )
      default: return null
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-ink-950">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(1000px_600px_at_30%_50%,rgba(20,217,177,0.09),transparent_70%)]" />
      <header className="relative z-10 flex items-center gap-4 px-6 py-4">
        <LogoMark size={30} />
        <div className="min-w-0"><div className="truncate text-sm font-semibold">SupplyGuard AI<span className="hidden sm:inline"> · Executive Demo</span></div><div className="truncate text-[11px] text-fg-3"><span className="hidden sm:inline">Pharmaceutical Supply Chain Intelligence · </span>synthetic data</div></div>
        <div className="flex flex-1 items-center gap-1.5 px-4" role="tablist" aria-label="Presentation progress">
          {STEPS.map((s, i) => (
            <button key={s} role="tab" aria-selected={i === step} aria-label={`Step ${i + 1}: ${s}`} onClick={() => setStep(i)} className="group h-6 flex-1">
              <span className={`block h-1 rounded-full transition-all ${i < step ? 'bg-accent/70' : i === step ? 'bg-accent shadow-[0_0_10px_#36F5C4]' : 'bg-white/10 group-hover:bg-white/20'}`} />
            </button>
          ))}
        </div>
        <button className="icon-btn" onClick={restart} aria-label="Restart demo (R)"><RotateCcw size={17} /></button>
        <button className="icon-btn" onClick={toggleFs} aria-label="Toggle fullscreen (F)">{fs ? <Minimize size={17} /> : <Maximize size={17} />}</button>
        <button className="icon-btn" onClick={() => nav('/')} aria-label="Exit demo (Esc)"><X size={18} /></button>
      </header>

      <div className="relative z-0 grid min-h-0 flex-1 gap-6 px-6 pb-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="relative hidden min-h-0 overflow-hidden rounded-3xl border border-line-soft lg:block">
          {sites.length > 0 && <NetworkGlobe key={run} sites={sites} selectedId={step >= 1 ? cmo?.id : null} focusId={step >= 1 ? cmo?.id : null} highlightIds={step >= 2 ? highlight : null} onSelect={() => {}} toolbar={false} className="h-full" />}
        </div>
        <div className="flex min-h-0 flex-col">
          <AnimatePresence mode="wait">
            <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className="flex min-h-0 flex-1 flex-col">
              <div className="label-xs text-accent/80">Step {step + 1} of {total}</div>
              <h1 className="mt-2 text-[clamp(24px,2.4vw,38px)] font-semibold leading-tight tracking-tight">{STEPS[step]}</h1>
              <div className="mt-6 min-h-0 flex-1 overflow-y-auto pr-1">{body()}</div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <footer className="relative z-10 flex items-center justify-between gap-4 border-t border-line-soft px-6 py-3">
        <div className="hidden items-center gap-2 text-[11px] text-fg-3 sm:flex"><Kbd>←</Kbd><Kbd>→</Kbd> navigate · <Kbd>F</Kbd> fullscreen · <Kbd>R</Kbd> restart · <Kbd>Esc</Kbd> exit</div>
        <div className="flex items-center gap-2">
          <button className="btn-ghost" onClick={prev} disabled={step === 0}><ChevronLeft size={16} />Previous</button>
          {step < total - 1
            ? <button className="btn-primary" onClick={next}>Next<ChevronRight size={16} /></button>
            : <button className="btn-primary" onClick={() => nav('/approvals')}>Open approvals workspace<ArrowRight size={16} /></button>}
        </div>
      </footer>
      <div className="sr-only" aria-live="polite">{`Step ${step + 1} of ${total}: ${STEPS[step]}`}</div>
    </div>
  )
}

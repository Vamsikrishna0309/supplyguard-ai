import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Legend as RLegend, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AnimatePresence, motion } from 'motion/react'
import { Play, RotateCcw, Factory, Clock, Truck, TrendingUp, Layers, Loader2, Ban, FlaskConical, GitCompare, ShieldCheck, Globe2, Trash2 } from 'lucide-react'
import { api } from '../api'
import { useApiQuery, useApiMutation } from '../lib/query'
import { toast } from '../lib/store'
import { fmt } from '../lib/format'
import NetworkGlobe, { useSites } from '../components/globe/NetworkGlobe'
import { AX, AnimatedNumber, ChartTooltip, Chip, EmptyState, ErrorState, InfoTip, PageHeader, Panel, Slider } from '../components/ui'

const TYPES = [
  { key: 'shutdown', label: 'Manufacturer shutdown', icon: Factory, cmo: true, shock: false, help: 'All open and planned receipts from the site slip by the outage duration. Stock already in the warehouse is unaffected.' },
  { key: 'production', label: 'Production delay', icon: Clock, cmo: true, shock: false, help: 'Modelled as the site’s receipts arriving N weeks late (same engine mechanism as a shutdown).' },
  { key: 'shipment', label: 'Shipment delay', icon: Truck, cmo: true, shock: false, help: 'Modelled as the site’s inbound receipts arriving N weeks late.' },
  { key: 'demand', label: 'Demand increase', icon: TrendingUp, cmo: false, shock: true, help: 'Demand for all SKUs (or one therapeutic area) is multiplied for the full 12-week horizon.' },
  { key: 'combined', label: 'Combined disruption', icon: Layers, cmo: true, shock: true, help: 'Site outage and demand shock at the same time.' },
]
const UNSUPPORTED = [
  ['Reduced manufacturing capacity (%)', 'The engine models delays of whole receipts, not partial capacity.'],
  ['API / raw-material supplier disruption', 'API suppliers are recorded per SKU (country only) but not linked to receipts.'],
  ['Inventory write-off / shortage', 'Can be approximated by uploading a reduced inventory snapshot under Reports.'],
]

const sumBy = (rows, f) => rows.reduce((a, r) => a + (f(r) || 0), 0)

export default function Scenarios() {
  const [params] = useSearchParams()
  const cmos = useApiQuery('/api/cmos')
  const areas = useApiQuery('/api/skus?limit=1')
  const sites = useSites(cmos.data?.items)
  const recs = useApiQuery('/api/recommendations?status=pending')
  const [type, setType] = useState(params.get('cmo') ? 'shutdown' : 'shutdown')
  const [f, setF] = useState({ cmo_id: params.get('cmo') || '', outage_weeks: Number(params.get('weeks') || 4), demand_shock_pct: 30, therapeutic_area: '' })
  const [res, setRes] = useState(null)
  const [history, setHistory] = useState([])
  const t = TYPES.find((x) => x.key === type)
  const run = useApiMutation((body) => api('/api/scenarios/run', { method: 'POST', body }), {
    invalidate: ['/api/audit'],
    onSuccess: (r) => {
      setRes(r)
      setHistory((h) => [{ id: Date.now(), type: t.label, r }, ...h].slice(0, 5))
      toast({ tone: 'success', title: 'Simulation complete', body: `${r.affected_skus} SKUs affected · ${fmt.usd(r.incremental_loss)} incremental loss` })
    },
  })
  const body = () => ({
    cmo_id: t.cmo && f.cmo_id ? Number(f.cmo_id) : null,
    outage_weeks: t.cmo ? Number(f.outage_weeks) : 0,
    demand_shock_pct: t.shock ? Number(f.demand_shock_pct) : 0,
    therapeutic_area: t.shock && f.therapeutic_area ? f.therapeutic_area : null,
  })
  const valid = (t.cmo ? !!f.cmo_id && f.outage_weeks > 0 : true) && (t.shock ? f.demand_shock_pct !== 0 : true)
  const auto = useRef(false)
  useEffect(() => {
    if (!auto.current && params.get('cmo') && cmos.data) { auto.current = true; run.mutate(body()) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmos.data])
  const reset = () => { setRes(null); run.reset(); setF({ cmo_id: '', outage_weeks: 4, demand_shock_pct: 30, therapeutic_area: '' }); setType('shutdown') }

  const rows = useMemo(() => res?.rows || [], [res])
  const totals = useMemo(() => {
    if (!res) return null
    const scenario = sumBy(rows, (r) => r.scenario_loss)
    const baseline = sumBy(rows, (r) => r.scenario_loss - r.incremental_loss)
    const mitigated = sumBy(rows, (r) => (r.mitigated_loss ?? r.scenario_loss))
    return { baseline, scenario, mitigated }
  }, [res, rows])
  const cascade = useMemo(() => res?.stockout_timeline.map((w, i) => ({ ...w, baseline: rows.filter((r) => r.baseline_stockout_week != null && r.baseline_stockout_week <= i).length })), [res, rows])
  const inventory = useMemo(() => {
    if (!rows.length) return []
    return res.stockout_timeline.map((w, i) => ({ week: w.week, on_hand: sumBy(rows, (r) => r.weekly_on_hand?.[i]) }))
  }, [res, rows])
  const affectedIds = new Set(rows.map((r) => r.product_id))
  const relatedRecs = (recs.data?.items || []).filter((r) => affectedIds.has(r.product_id))
  const highlight = useMemo(() => new Set(res?.inputs.cmo_id ? [res.inputs.cmo_id] : []), [res])
  const altCount = rows.filter((r) => r.alternate_cmo_saves > 0).length
  const singleOut = rows.filter((r) => !r.dual_sourced && r.scenario_stockout_week != null).length

  return (
    <div>
      <PageHeader eyebrow="Simulation lab" title="Scenario Simulator" subtitle="Run supported disruptions through the inventory digital twin for every affected SKU and compare baseline, disruption and mitigation outcomes.">
        {res && <button className="btn-ghost" onClick={reset}><RotateCcw size={15} />Reset</button>}
      </PageHeader>

      <div className="grid gap-5 xl:grid-cols-[400px_minmax(0,1fr)]">
        <div className="space-y-5">
          <Panel title="Configure scenario" icon={FlaskConical}>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              {TYPES.map((x) => (
                <button key={x.key} onClick={() => setType(x.key)} aria-pressed={type === x.key}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm transition ${type === x.key ? 'border-accent/50 bg-accent/10 text-fg shadow-[0_0_20px_-8px_#36F5C4]' : 'border-line-soft text-fg-2 hover:border-accent/30 hover:text-fg'}`}>
                  <x.icon size={16} className={type === x.key ? 'text-accent' : 'text-fg-3'} />{x.label}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-fg-3">{t.help}</p>
            <div className="mt-4 space-y-5">
              {t.cmo && (
                <>
                  <label className="block">
                    <span className="text-xs text-fg-2">Manufacturer</span>
                    <select className="input mt-1.5 w-full" value={f.cmo_id} onChange={(e) => setF({ ...f, cmo_id: e.target.value })}>
                      <option value="">Select a site…</option>
                      {cmos.data?.items.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.city}, {c.country} · {c.skus_primary} SKUs · {c.risk_level}</option>)}
                    </select>
                  </label>
                  <Slider label="Disruption duration" value={f.outage_weeks} min={1} max={16} onChange={(v) => setF({ ...f, outage_weeks: v })} format={(v) => `${v} wk${v > 1 ? 's' : ''} (${v * 7} days)`} hint="Engine supports up to 26 weeks; projection horizon is 12 weeks." />
                </>
              )}
              {t.shock && (
                <>
                  <Slider label="Demand change" value={f.demand_shock_pct} min={-50} max={150} step={5} onChange={(v) => setF({ ...f, demand_shock_pct: v })} format={(v) => `${v > 0 ? '+' : ''}${v}%`} />
                  <label className="block">
                    <span className="text-xs text-fg-2">Applies to</span>
                    <select className="input mt-1.5 w-full" value={f.therapeutic_area} onChange={(e) => setF({ ...f, therapeutic_area: e.target.value })}>
                      <option value="">All therapeutic areas</option>
                      {areas.data?.areas.map((a) => <option key={a}>{a}</option>)}
                    </select>
                  </label>
                </>
              )}
              <button className="btn-primary h-12 w-full text-[15px]" disabled={!valid || run.isPending} onClick={() => run.mutate(body())}>
                {run.isPending ? <><Loader2 size={17} className="animate-spin" />Projecting affected SKUs…</> : <><Play size={16} fill="currentColor" />Run Simulation</>}
              </button>
              {run.error && <ErrorState error={run.error} compact />}
            </div>
          </Panel>
          <Panel title="Not modelled by this engine" icon={Ban} subtitle="Listed so results are never over-interpreted">
            <ul className="space-y-2.5 text-xs">
              {UNSUPPORTED.map(([a, b]) => <li key={a}><div className="text-fg-2">{a}</div><div className="text-fg-3">{b}</div></li>)}
            </ul>
          </Panel>
          {history.length > 1 && (
            <Panel title="Compare runs" icon={GitCompare} actions={<button className="icon-btn h-8 w-8" onClick={() => setHistory([])} aria-label="Clear history"><Trash2 size={14} /></button>}>
              <table className="w-full text-xs">
                <thead><tr><th className="pb-2">Run</th><th className="text-right">SKUs out</th><th className="text-right">Incr. loss</th></tr></thead>
                <tbody>
                  {history.map((h) => (
                    <tr key={h.id} onClick={() => setRes(h.r)} className={`cursor-pointer border-t border-line-soft ${h.r === res ? 'text-accent' : 'text-fg-2 hover:text-fg'}`}>
                      <td className="py-1.5">{h.type}<div className="text-[10px] text-fg-3">{h.r.inputs.cmo || 'All sites'}{h.r.inputs.outage_weeks ? ` · ${h.r.inputs.outage_weeks}w` : ''}{h.r.inputs.demand_shock_pct ? ` · ${h.r.inputs.demand_shock_pct > 0 ? '+' : ''}${h.r.inputs.demand_shock_pct}%` : ''}</div></td>
                      <td className="text-right tnum">{h.r.skus_stocking_out}</td>
                      <td className="text-right tnum">{fmt.usd(h.r.incremental_loss)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          <AnimatePresence mode="wait">
            {!res ? (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                {run.isPending ? (
                  <div className="panel grid h-[420px] place-items-center"><div className="flex flex-col items-center gap-3 text-sm text-fg-2"><Loader2 size={28} className="animate-spin text-accent" />Projecting inventory for every affected SKU…</div></div>
                ) : <EmptyState icon={FlaskConical} title="Configure a scenario and run the simulation" body="Results come directly from the scenario engine: baseline vs disrupted projections, stock-out cascade, dollar impact and the value of qualified alternate sources." className="h-[420px]" />}
              </motion.div>
            ) : (
              <motion.div key={JSON.stringify(res.inputs)} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-5">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Chip tone="accent">Scenario</Chip>
                  <span className="text-fg">{res.inputs.cmo ? `${res.inputs.cmo} receipts delayed ${res.inputs.outage_weeks} week${res.inputs.outage_weeks > 1 ? 's' : ''}` : ''}{res.inputs.cmo && res.inputs.demand_shock_pct ? ' + ' : ''}{res.inputs.demand_shock_pct ? `demand ${res.inputs.demand_shock_pct > 0 ? '+' : ''}${res.inputs.demand_shock_pct}% (${res.inputs.therapeutic_area || 'all areas'})` : ''}</span>
                </div>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
                  {[
                    ['SKUs affected', res.affected_skus, (v) => fmt.num(v), `${res.dual_sourced_affected} dual-sourced`],
                    ['Stocking out', res.skus_stocking_out, (v) => fmt.num(v), 'within 12 weeks', 'text-crit'],
                    ['Incremental lost revenue', res.incremental_lost_revenue, fmt.usd, 'vs baseline plan'],
                    ['Incremental loss', res.incremental_loss, fmt.usd, 'Margin + FTS penalties', 'text-crit'],
                    ['FTS penalties', res.scenario_penalties, fmt.usd, 'In scenario'],
                    ['Alternate CMO protects', res.alternate_cmo_saves, fmt.usd, 'If bridge orders placed now', 'text-low'],
                  ].map(([l, v, f2, s, c]) => (
                    <div key={l} className="panel p-4">
                      <div className="label-xs">{l}</div>
                      <AnimatedNumber value={v} format={f2} className={`mt-1.5 block text-xl font-semibold ${c || 'text-fg'}`} />
                      <div className="mt-1 text-[11px] text-fg-3">{s}</div>
                    </div>
                  ))}
                </div>

                <div className="grid gap-5 2xl:grid-cols-2">
                  <Panel title="Baseline vs disruption vs mitigation" subtitle="Total loss across affected SKUs, 12 weeks" actions={<InfoTip label="Baseline = projected loss without the disruption. Mitigated = disruption plus a bridge order from each SKU's qualified alternate CMO (where one exists)." />}>
                    <div className="h-64">
                      <ResponsiveContainer>
                        <BarChart data={[{ n: 'Baseline', v: totals.baseline, c: '#94AEB8' }, { n: 'Disruption', v: totals.scenario, c: '#FF6B72' }, { n: 'With mitigation', v: totals.mitigated, c: '#36F5C4' }]} margin={{ top: 24, left: 0, right: 8 }} barCategoryGap="28%">
                          <CartesianGrid vertical={false} />
                          <XAxis dataKey="n" tick={AX} tickLine={false} axisLine={false} />
                          <YAxis tick={AX} tickFormatter={fmt.usd} tickLine={false} axisLine={false} width={60} />
                          <Tooltip cursor={{ fill: 'rgba(255,255,255,0.03)' }} content={<ChartTooltip formatter={(v) => fmt.usdFull(v)} />} />
                          <Bar dataKey="v" name="Loss" radius={[8, 8, 0, 0]} animationDuration={900}>
                            {['#94AEB8', '#FF6B72', '#36F5C4'].map((c) => <Cell key={c} fill={c} fillOpacity={0.85} />)}
                            <LabelList dataKey="v" position="top" formatter={fmt.usd} fill="#F4FAFC" fontSize={12} />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </Panel>
                  <Panel title="Stock-out cascade" subtitle="Cumulative affected SKUs out of stock, baseline vs scenario">
                    <div className="h-64">
                      <ResponsiveContainer>
                        <ComposedChart data={cascade} margin={{ left: -16, right: 8, top: 8 }}>
                          <defs><linearGradient id="casg" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#FF6B72" stopOpacity={0.45} /><stop offset="100%" stopColor="#FF6B72" stopOpacity={0.02} /></linearGradient></defs>
                          <CartesianGrid vertical={false} />
                          <XAxis dataKey="week" tick={AX} tickFormatter={(w) => `Wk ${w}`} tickLine={false} axisLine={false} />
                          <YAxis tick={AX} allowDecimals={false} tickLine={false} axisLine={false} />
                          <Tooltip content={<ChartTooltip labelFormatter={(w, p) => `Week ${w} · ${fmt.date(p?.[0]?.payload?.date)}`} />} />
                          <RLegend wrapperStyle={{ fontSize: 11, color: '#94AEB8' }} />
                          <Area dataKey="skus_out" name="Scenario" stroke="#FF6B72" strokeWidth={2} fill="url(#casg)" animationDuration={1000} />
                          <Line dataKey="baseline" name="Baseline" stroke="#94AEB8" strokeDasharray="5 4" dot={false} />
                        </ComposedChart>
                      </ResponsiveContainer>
                    </div>
                  </Panel>
                </div>

                <div className="grid gap-5 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <Panel title="Inventory impact" subtitle="Projected on-hand units across affected SKUs under the scenario">
                    <div className="h-56">
                      <ResponsiveContainer>
                        <AreaChart data={inventory} margin={{ left: -6, right: 8, top: 8 }}>
                          <defs><linearGradient id="invg" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#22D3EE" stopOpacity={0.4} /><stop offset="100%" stopColor="#22D3EE" stopOpacity={0} /></linearGradient></defs>
                          <CartesianGrid vertical={false} />
                          <XAxis dataKey="week" tick={AX} tickFormatter={(w) => `Wk ${w}`} tickLine={false} axisLine={false} />
                          <YAxis tick={AX} tickFormatter={fmt.compact} tickLine={false} axisLine={false} />
                          <Tooltip content={<ChartTooltip formatter={(v) => `${fmt.num(v)} units`} labelFormatter={(w) => `Week ${w}`} />} />
                          <Area dataKey="on_hand" name="On hand" stroke="#22D3EE" strokeWidth={2} fill="url(#invg)" />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </Panel>
                  <Panel title="Network impact" icon={Globe2} bodyClass="p-0">
                    <div className="relative mt-2 h-60 overflow-hidden rounded-b-[18px]">
                      <NetworkGlobe sites={sites} selectedId={res.inputs.cmo_id} highlightIds={highlight} focusId={res.inputs.cmo_id} onSelect={() => {}} toolbar={false} legend={false} className="h-full" />
                    </div>
                  </Panel>
                </div>

                <Panel title="Recommended mitigation" icon={ShieldCheck} subtitle="From the scenario engine and the pending recommendation queue">
                  <div className="grid gap-4 lg:grid-cols-3">
                    <div className="rounded-2xl border border-accent/25 bg-accent/[0.05] p-4">
                      <div className="text-sm font-medium text-fg">Bridge orders with qualified alternates</div>
                      <div className="mt-1 text-xs text-fg-2">{altCount} affected SKUs have a qualified alternate CMO. Placing bridge orders now protects a projected <b className="tnum text-low">{fmt.usd(res.alternate_cmo_saves)}</b> of the scenario loss.</div>
                    </div>
                    <div className="rounded-2xl border border-med/25 bg-med/[0.05] p-4">
                      <div className="text-sm font-medium text-fg">Single-source exposure</div>
                      <div className="mt-1 text-xs text-fg-2">{singleOut} single-sourced SKUs stock out in this scenario and cannot be bridged from an alternate site. Candidates for allocation, expediting or dual-source qualification.</div>
                    </div>
                    <div className="rounded-2xl border border-line-soft p-4">
                      <div className="text-sm font-medium text-fg">Pending actions on affected SKUs</div>
                      <div className="mt-1 text-xs text-fg-2">{relatedRecs.length} recommendation{relatedRecs.length === 1 ? '' : 's'} already await approval ({fmt.usd(sumBy(relatedRecs, (r) => r.net_benefit))} projected net benefit).</div>
                      <Link to={`/approvals${res.inputs.cmo_id ? `?cmo=${res.inputs.cmo_id}` : ''}`} className="mt-2 inline-block text-xs text-accent hover:underline">Review in Recommendations →</Link>
                    </div>
                  </div>
                </Panel>

                <Panel title="Affected SKUs" subtitle={`Sorted by incremental loss · ${rows.length} shown`} bodyClass="px-2 pb-3 pt-2 sm:px-3">
                  <div className="max-h-[420px] overflow-auto">
                    <table className="w-full min-w-[780px] text-sm">
                      <thead className="sticky top-0 bg-ink-850/95 backdrop-blur"><tr className="border-b border-line-soft"><th className="px-3 py-2">Product</th><th>Sourcing</th><th>Status</th><th className="text-right">Stock-out: base → scenario</th><th className="text-right">Incr. loss</th><th className="px-3 text-right">Alt-CMO protects</th></tr></thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.product_id} className="border-b border-line-soft/50">
                            <td className="px-3 py-2"><Link to={`/sku/${r.product_id}`} className="text-fg hover:text-accent">{r.name}</Link><div className="font-mono text-[11px] text-fg-3">{r.sku_code} · {r.therapeutic_area}</div></td>
                            <td>{r.dual_sourced ? <Chip tone="low">Dual</Chip> : <Chip tone="med">Single</Chip>}</td>
                            <td>{r.status === 'Covered' ? <Chip tone="low">Covered</Chip> : <Chip tone="crit">Stock-out</Chip>}</td>
                            <td className="text-right text-xs tnum text-fg-2">{fmt.week(r.baseline_stockout_week)} → <b className="text-fg">{fmt.week(r.scenario_stockout_week)}</b></td>
                            <td className="text-right tnum">{fmt.usd(r.incremental_loss)}</td>
                            <td className="px-3 text-right tnum text-low">{r.alternate_cmo_saves ? fmt.usd(r.alternate_cmo_saves) : '–'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Panel>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}

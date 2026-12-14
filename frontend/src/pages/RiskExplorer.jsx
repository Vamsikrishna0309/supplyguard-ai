import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { Search, Download, Table2, LayoutGrid, Grid3x3, ArrowUpDown, ArrowUp, ArrowDown, FileSpreadsheet, ExternalLink, X, SearchX } from 'lucide-react'
import { download, downloadCsv } from '../api'
import { useApiQuery } from '../lib/query'
import { fmt, riskColor } from '../lib/format'
import { EXPOSURE_FORMULA } from '../lib/domain'
import MultiSelect from '../components/MultiSelect'
import { Chip, Drawer, EmptyState, ErrorState, InfoTip, PageHeader, ProbBar, RiskBadge, Segmented, Skeleton, Stat, ValueBar } from '../components/ui'

const COVER = [
  { key: '<2', label: '< 2 weeks', test: (w) => w < 2 },
  { key: '2-4', label: '2 – 4 weeks', test: (w) => w >= 2 && w < 4 },
  { key: '4-8', label: '4 – 8 weeks', test: (w) => w >= 4 && w < 8 },
  { key: '8+', label: '8+ weeks', test: (w) => w >= 8 },
]
const BANDS = ['High', 'Medium', 'Low']
const COLS = [
  { key: 'sku_code', label: 'SKU', get: (r) => r.sku_code },
  { key: 'name', label: 'Product', get: (r) => r.name },
  { key: 'primary_cmo', label: 'Manufacturer', get: (r) => r.primary_cmo },
  { key: 'weeks_of_supply', label: 'Coverage', get: (r) => r.weeks_of_supply, num: true },
  { key: 'prob_backorder', label: 'Stock-out prob.', get: (r) => r.prob_backorder, num: true },
  { key: 'projected_stockout_week', label: 'Projected stock-out', get: (r) => r.projected_stockout_week ?? 99, num: true },
  { key: 'expected_exposure', label: 'Exposure', get: (r) => r.expected_exposure, num: true },
  { key: 'top_driver', label: 'Primary driver', get: (r) => r.top_driver || '' },
  { key: 'risk_band', label: 'Risk', get: (r) => ({ High: 0, Medium: 1, Low: 2 })[r.risk_band] },
]
const SORT_PARAM = { exposure: 'expected_exposure', probability: 'prob_backorder', wos: 'weeks_of_supply' }

function SortTh({ col, sort, setSort, className = '' }) {
  const active = sort.key === col.key
  const Icon = active ? (sort.dir === 'desc' ? ArrowDown : ArrowUp) : ArrowUpDown
  return (
    <th className={`py-2.5 ${className}`} aria-sort={active ? (sort.dir === 'desc' ? 'descending' : 'ascending') : 'none'}>
      <button className={`inline-flex items-center gap-1 uppercase tracking-[0.08em] transition hover:text-fg ${active ? 'text-accent' : ''} ${col.num ? 'flex-row-reverse' : ''}`}
        onClick={() => setSort({ key: col.key, dir: active && sort.dir === 'desc' ? 'asc' : 'desc' })}>{col.label}<Icon size={11} /></button>
    </th>
  )
}

const stockoutText = (w) => (w == null ? 'Not in 12 wks' : w === 0 ? 'This week' : `Week ${w + 1}`)

export default function RiskExplorer() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { data, error, isLoading, refetch } = useApiQuery('/api/skus?limit=1000')
  const [q, setQ] = useState('')
  const [bands, setBands] = useState(new Set(params.get('band') ? [params.get('band')] : []))
  const [areas, setAreas] = useState(new Set(params.get('area') ? [params.get('area')] : []))
  const [mfrs, setMfrs] = useState(new Set())
  const [cover, setCover] = useState(new Set())
  const [horizon, setHorizon] = useState(params.get('horizon') ? Number(params.get('horizon')) : null)
  const [sort, setSort] = useState({ key: SORT_PARAM[params.get('sort')] || 'expected_exposure', dir: 'desc' })
  const [view, setView] = useState('table')
  const [open, setOpen] = useState(null)

  const items = useMemo(() => data?.items || [], [data])
  const mfrList = useMemo(() => [...new Set(items.map((i) => i.primary_cmo))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [items])
  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase()
    const col = COLS.find((c) => c.key === sort.key)
    const out = items.filter((r) => (!ql || `${r.sku_code} ${r.name} ${r.primary_cmo} ${r.therapeutic_area}`.toLowerCase().includes(ql))
      && (!bands.size || bands.has(r.risk_band)) && (!areas.size || areas.has(r.therapeutic_area)) && (!mfrs.size || mfrs.has(r.primary_cmo))
      && (!cover.size || COVER.some((c) => cover.has(c.key) && c.test(r.weeks_of_supply)))
      && (horizon == null || (r.projected_stockout_week != null && r.projected_stockout_week < horizon)))
    const g = col.get
    out.sort((a, b) => { const x = g(a), y = g(b); const c = typeof x === 'string' ? x.localeCompare(y) : x - y; return sort.dir === 'desc' ? -c : c })
    return out
  }, [items, q, bands, areas, mfrs, cover, horizon, sort])

  const heat = useMemo(() => {
    const allAreas = data?.areas || []
    return allAreas.map((a) => ({
      area: a,
      cells: COVER.map((c) => {
        const xs = items.filter((r) => r.therapeutic_area === a && c.test(r.weeks_of_supply))
        return { key: c.key, n: xs.length, p: xs.length ? xs.reduce((s, r) => s + r.prob_backorder, 0) / xs.length : null, exp: xs.reduce((s, r) => s + r.expected_exposure, 0) }
      }),
    }))
  }, [items, data])

  const totalExp = rows.reduce((a, r) => a + r.expected_exposure, 0)
  const maxExp = Math.max(...rows.map((r) => r.expected_exposure), 1)
  const filtersOn = q || bands.size || areas.size || mfrs.size || cover.size || horizon != null
  const clear = () => { setQ(''); setBands(new Set()); setAreas(new Set()); setMfrs(new Set()); setCover(new Set()); setHorizon(null) }
  const exportCsv = () => downloadCsv(rows, [
    ...COLS.slice(0, 3), { label: 'Therapeutic area', get: (r) => r.therapeutic_area }, { label: 'Weeks of supply', get: (r) => r.weeks_of_supply.toFixed(2) },
    { label: 'P(stock-out 8w)', get: (r) => r.prob_backorder }, { label: 'Projected stock-out week', get: (r) => (r.projected_stockout_week == null ? '' : r.projected_stockout_week + 1) },
    { label: 'Expected exposure USD', get: (r) => r.expected_exposure.toFixed(2) }, { label: 'Revenue at risk USD', get: (r) => r.revenue_at_risk.toFixed(2) },
    { label: 'Primary driver', get: (r) => r.top_driver || '' }, { label: 'Risk band', get: (r) => r.risk_band },
  ], `supplyguard_risk_view_${new Date().toISOString().slice(0, 10)}.csv`)

  if (error) return <ErrorState error={error} onRetry={refetch} />
  return (
    <div>
      <PageHeader eyebrow="AI risk explorer" title="Risk Explorer" subtitle="Every SKU scored by the calibrated stock-out model, projected through the inventory digital twin and priced in dollars.">
        <button className="btn-ghost" onClick={exportCsv} disabled={!rows.length}><Download size={15} />Export view (CSV)</button>
        <button className="btn-ghost" onClick={() => download('/api/reports/risk-register.csv', 'risk_register.csv')}><FileSpreadsheet size={15} />Full risk register</button>
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="SKUs in view" value={isLoading ? '…' : `${rows.length} / ${items.length}`} />
        <Stat label="Exposure in view" value={fmt.usd(totalExp)} tone="accent" sub={<span className="inline-flex items-center gap-1">Probability-weighted, 12 wks <InfoTip label={EXPOSURE_FORMULA} /></span>} />
        <Stat label="High risk in view" value={rows.filter((r) => r.risk_band === 'High').length} tone="crit" />
        <Stat label="Stock-out ≤ 4 weeks" value={rows.filter((r) => r.projected_stockout_week != null && r.projected_stockout_week < 4).length} tone="med" />
      </div>

      <div className="panel mb-4 flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" />
          <input className="input h-9 w-full pl-9 text-sm" placeholder="Search SKU, molecule, manufacturer…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
        </div>
        <MultiSelect label="Risk" options={BANDS} value={bands} onChange={setBands} width="w-40" render={(b) => <span style={{ color: riskColor(b) }}>● <span className="text-fg-2">{b}</span></span>} />
        <MultiSelect label="Therapeutic area" options={data?.areas || []} value={areas} onChange={setAreas} />
        <MultiSelect label="Manufacturer" options={mfrList} value={mfrs} onChange={setMfrs} />
        <MultiSelect label="Coverage" options={COVER.map((c) => c.key)} value={cover} onChange={setCover} width="w-44" render={(k) => COVER.find((c) => c.key === k).label} />
        <select className="input h-9 py-0 text-xs" value={horizon ?? ''} onChange={(e) => setHorizon(e.target.value ? Number(e.target.value) : null)} aria-label="Projected stock-out within">
          <option value="">Any stock-out timing</option>
          {[1, 2, 4, 8, 12].map((w) => <option key={w} value={w}>Stock-out within {w} wk{w > 1 ? 's' : ''}</option>)}
        </select>
        {filtersOn ? <button className="btn-subtle px-2 py-1 text-xs" onClick={clear}><X size={13} />Clear</button> : null}
        <div className="flex-1" />
        <Segmented label="view" value={view} onChange={setView} options={[{ value: 'table', label: 'Table', icon: Table2 }, { value: 'cards', label: 'Cards', icon: LayoutGrid }, { value: 'heatmap', label: 'Heatmap', icon: Grid3x3 }]} />
      </div>

      {isLoading ? <div className="panel space-y-2 p-4">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
        : rows.length === 0 && view !== 'heatmap' ? <EmptyState icon={SearchX} title="No products match these filters" body="Try widening the risk, coverage or manufacturer filters." action={<button className="btn-ghost" onClick={clear}>Clear filters</button>} />
        : view === 'table' ? (
          <div className="panel overflow-hidden">
            <div className="max-h-[calc(100vh-330px)] min-h-[360px] overflow-auto">
              <table className="w-full min-w-[1080px] text-sm">
                <thead className="sticky top-0 z-10 bg-ink-850/95 backdrop-blur">
                  <tr className="border-b border-line-soft">
                    <SortTh col={COLS[0]} sort={sort} setSort={setSort} className="pl-4" />
                    <SortTh col={COLS[1]} sort={sort} setSort={setSort} />
                    <SortTh col={COLS[2]} sort={sort} setSort={setSort} />
                    <SortTh col={COLS[3]} sort={sort} setSort={setSort} className="pr-6 text-right" />
                    <SortTh col={COLS[4]} sort={sort} setSort={setSort} />
                    <SortTh col={COLS[5]} sort={sort} setSort={setSort} />
                    <SortTh col={COLS[6]} sort={sort} setSort={setSort} className="text-right" />
                    <SortTh col={COLS[7]} sort={sort} setSort={setSort} className="pl-4" />
                    <SortTh col={COLS[8]} sort={sort} setSort={setSort} className="pr-4" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} onClick={() => setOpen(r)} className="cursor-pointer border-b border-line-soft/50 transition hover:bg-accent/[0.04]">
                      <td className="whitespace-nowrap py-2.5 pl-4 pr-3 font-mono text-xs text-fg-2">{r.sku_code}</td>
                      <td className="max-w-[240px]"><div className="truncate text-fg">{r.name}</div><div className="text-[11px] text-fg-3">{r.therapeutic_area} · {r.dosage_form} · {r.pack_size}ct</div></td>
                      <td className="whitespace-nowrap pr-3 text-fg-2"><div>{r.primary_cmo}</div>{!r.dual_sourced && <div className="text-[10px] text-med">single-source</div>}</td>
                      <td className="whitespace-nowrap pr-6 text-right tnum" style={{ color: r.weeks_of_supply < 2 ? '#FF6B72' : r.weeks_of_supply < 4 ? '#FFB547' : undefined }}>{r.weeks_of_supply.toFixed(1)} wks</td>
                      <td><ProbBar value={r.prob_backorder} band={r.risk_band} /></td>
                      <td className="text-xs text-fg-2">{stockoutText(r.projected_stockout_week)}</td>
                      <td><ValueBar value={r.expected_exposure} max={maxExp} color={riskColor(r.risk_band)} /></td>
                      <td className="max-w-[200px] truncate pl-4 pr-3 text-xs text-fg-3" title={r.top_driver || ''}>{r.top_driver || '–'}</td>
                      <td className="pr-4"><RiskBadge band={r.risk_band} size="xs" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : view === 'cards' ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {rows.slice(0, 120).map((r, i) => (
              <motion.button key={r.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.015, 0.4) }}
                onClick={() => setOpen(r)} className="panel panel-hover p-4 text-left">
                <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="truncate font-medium">{r.name}</div><div className="font-mono text-[11px] text-fg-3">{r.sku_code} · {r.primary_cmo}</div></div><RiskBadge band={r.risk_band} size="xs" /></div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div><div className="text-fg-3">P(stock-out)</div><div className="tnum text-fg">{fmt.pct(r.prob_backorder)}</div></div>
                  <div><div className="text-fg-3">Coverage</div><div className="tnum text-fg">{r.weeks_of_supply.toFixed(1)} wks</div></div>
                  <div><div className="text-fg-3">Exposure</div><div className="tnum text-fg">{fmt.usd(r.expected_exposure)}</div></div>
                </div>
                <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/[0.05]"><div className="h-full rounded-full" style={{ width: `${r.prob_backorder * 100}%`, background: riskColor(r.risk_band) }} /></div>
                <div className="mt-2 truncate text-[11px] text-fg-3">{stockoutText(r.projected_stockout_week)} · {r.top_driver || 'No dominant driver'}</div>
              </motion.button>
            ))}
            {rows.length > 120 && <div className="col-span-full text-center text-xs text-fg-3">Showing 120 of {rows.length}. Use the table view or narrow the filters to see all.</div>}
          </div>
        ) : (
          <div className="panel p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div><div className="font-semibold">Risk heatmap · therapeutic area × inventory coverage</div><div className="text-xs text-fg-3">Cell colour = mean stock-out probability; value = SKU count and exposure. Click a cell to filter the table. Covers all {items.length} SKUs.</div></div>
              <div className="flex items-center gap-2 text-[11px] text-fg-3">0%<div className="h-2 w-32 rounded-full" style={{ background: 'linear-gradient(90deg, rgba(52,211,153,0.25), #FFB547, #FF6B72)' }} />100%</div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-separate border-spacing-1.5 text-xs">
                <thead><tr><th className="w-40" />{COVER.map((c) => <th key={c.key} className="text-center">{c.label}</th>)}</tr></thead>
                <tbody>
                  {heat.map((row) => (
                    <tr key={row.area}>
                      <td className="pr-2 text-right text-fg-2">{row.area}</td>
                      {row.cells.map((c) => {
                        const p = c.p ?? 0
                        const bg = c.n === 0 ? 'rgba(148,174,184,0.04)' : p > 0.5 ? `rgba(255,107,114,${0.25 + p * 0.6})` : p > 0.2 ? `rgba(255,181,71,${0.2 + p * 0.8})` : `rgba(52,211,153,${0.12 + p})`
                        return (
                          <td key={c.key} className="p-0">
                            <button disabled={!c.n} onClick={() => { setAreas(new Set([row.area])); setCover(new Set([c.key])); setView('table') }}
                              className="h-14 w-full rounded-xl border border-white/5 text-center transition hover:scale-[1.03] hover:border-accent/50 disabled:cursor-default disabled:hover:scale-100" style={{ background: bg }}
                              aria-label={`${row.area}, ${COVER.find((x) => x.key === c.key).label}: ${c.n} SKUs`}>
                              {c.n > 0 && <><div className="font-semibold tnum text-fg">{c.n} SKU{c.n > 1 ? 's' : ''} · {fmt.pct(c.p)}</div><div className="tnum text-[10px] text-fg/70">{fmt.usd(c.exp)}</div></>}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.name} subtitle={open && <span className="font-mono">{open.sku_code} · {open.therapeutic_area} · {open.dosage_form} · {open.pack_size}ct</span>}
        footer={open && <button className="btn-primary w-full" onClick={() => nav(`/sku/${open.id}`)}>Open product intelligence<ExternalLink size={14} /></button>}>
        {open && (
          <div className="space-y-5">
            <div className="flex items-center gap-2"><RiskBadge band={open.risk_band} prob={open.prob_backorder} />{open.fts_contract && <Chip tone="med">Failure-to-supply contract</Chip>}{open.dual_sourced ? <Chip tone="low">Dual-sourced</Chip> : <Chip tone="med">Single-source</Chip>}</div>
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Expected exposure" value={fmt.usdFull(open.expected_exposure)} tone="accent" />
              <Stat label="Revenue at risk" value={fmt.usdFull(open.revenue_at_risk)} sub="Expected path, 12 wks" />
              <Stat label="Inventory coverage" value={`${open.weeks_of_supply.toFixed(1)} wks`} sub="Released stock ÷ recent demand" />
              <Stat label="Projected stock-out" value={stockoutText(open.projected_stockout_week)} tone={open.projected_stockout_week != null ? 'crit' : 'low'} />
            </div>
            <div><div className="label-xs mb-1">Primary risk driver</div><div className="text-sm text-fg-2">{open.top_driver || 'No driver above threshold'}</div></div>
            <div><div className="label-xs mb-1">Manufacturer</div><Link className="text-sm text-accent hover:underline" to={`/cmos?id=${open.primary_cmo_id}`}>{open.primary_cmo}</Link></div>
            <p className="text-xs leading-relaxed text-fg-3">{EXPOSURE_FORMULA}</p>
          </div>
        )}
      </Drawer>
    </div>
  )
}

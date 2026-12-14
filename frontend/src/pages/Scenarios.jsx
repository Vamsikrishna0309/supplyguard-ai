import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Play, Loader2 } from 'lucide-react'
import { api } from '../api'
import { Card, ChartTooltip, ErrorBox, PageHeader, Pill, StatTile, fmt, useApi } from '../components/ui'

const AX = { fontSize: 11, fill: '#666666' }

export default function Scenarios() {
  const cmos = useApi('/api/cmos')
  const skus = useApi('/api/skus?limit=1')
  const [f, setF] = useState({ cmo_id: '', outage_weeks: 6, demand_shock_pct: 0, therapeutic_area: '' })
  const [res, setRes] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true); setErr(null)
    try {
      setRes(await api('/api/scenarios/run', { method: 'POST', body: {
        cmo_id: f.cmo_id ? Number(f.cmo_id) : null, outage_weeks: Number(f.outage_weeks), demand_shock_pct: Number(f.demand_shock_pct),
        therapeutic_area: f.therapeutic_area || null } }))
    } catch (e) { setErr(e) } finally { setBusy(false) }
  }
  const busiest = () => String([...(cmos.data?.items || [])].sort((a, b) => b.skus_primary - a.skus_primary)[0]?.id ?? '')
  const presets = [
    ['FDA 483 at our largest CMO: 8-week hold', () => setF({ cmo_id: busiest(), outage_weeks: 8, demand_shock_pct: 0, therapeutic_area: '' })],
    ['Competitor exits allergy market: +60% demand', () => setF({ cmo_id: '', outage_weeks: 0, demand_shock_pct: 60, therapeutic_area: 'Allergy' })],
    ['Highest-risk CMO down 4 weeks', () => setF({ cmo_id: String(cmos.data?.items[0]?.id ?? ''), outage_weeks: 4, demand_shock_pct: 0, therapeutic_area: '' })],
  ]
  return (
    <div className="space-y-5">
      <PageHeader title="Scenario simulator" subtitle="What happens to supply, revenue and penalties if a CMO goes down or demand jumps? Runs the inventory digital twin for every affected SKU." />
      <Card title="Scenario">
        <div className="mb-3 flex flex-wrap gap-2">{presets.map(([l, fn]) => <button key={l} className="btn-ghost text-xs" onClick={fn}>{l}</button>)}</div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-slate-600">CMO outage<select className="input mt-1 block w-64" value={f.cmo_id} onChange={(e) => setF({ ...f, cmo_id: e.target.value })}>
            <option value="">None</option>{cmos.data?.items.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.city} ({c.skus_primary} SKUs)</option>)}</select></label>
          <label className="text-xs text-slate-600">Outage weeks: <b>{f.outage_weeks}</b><input type="range" min="0" max="16" className="mt-2 block w-40" value={f.outage_weeks} onChange={(e) => setF({ ...f, outage_weeks: e.target.value })} /></label>
          <label className="text-xs text-slate-600">Demand shock: <b>{f.demand_shock_pct}%</b><input type="range" min="-50" max="150" step="10" className="mt-2 block w-40" value={f.demand_shock_pct} onChange={(e) => setF({ ...f, demand_shock_pct: e.target.value })} /></label>
          <label className="text-xs text-slate-600">Shock applies to<select className="input mt-1 block" value={f.therapeutic_area} onChange={(e) => setF({ ...f, therapeutic_area: e.target.value })}>
            <option value="">All areas</option>{skus.data?.areas.map((a) => <option key={a}>{a}</option>)}</select></label>
          <button className="btn-primary" onClick={run} disabled={busy}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}Run scenario</button>
        </div>
        <div className="mt-3"><ErrorBox error={err} /></div>
      </Card>
      {res && (<>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <StatTile label="SKUs affected" value={res.affected_skus} sub={`${res.dual_sourced_affected} dual-sourced`} />
          <StatTile label="SKUs stocking out" value={res.skus_stocking_out} sub="within 12 weeks" />
          <StatTile label="Incremental lost revenue" value={fmt.usd(res.incremental_lost_revenue)} sub="vs. baseline plan" />
          <StatTile label="Incremental loss" value={fmt.usd(res.incremental_loss)} sub="margin + FTS penalties" />
          <StatTile label="Saved by alternate CMO" value={fmt.usd(res.alternate_cmo_saves)} sub="if bridge orders placed now" />
        </div>
        <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
          <Card title="Stock-out cascade" subtitle="Cumulative SKUs out of stock by week under this scenario">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={res.stockout_timeline} margin={{ left: -10 }} barCategoryGap={4}>
                <CartesianGrid stroke="#e7e7e7" vertical={false} />
                <XAxis dataKey="week" tick={AX} tickFormatter={(w) => `Wk ${w}`} tickLine={false} />
                <YAxis tick={AX} allowDecimals={false} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} content={<ChartTooltip labelFormatter={(w) => `Week ${w}`} />} />
                <Bar dataKey="skus_out" name="SKUs out" fill="#ec4647" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Card>
          <Card title="Affected SKUs" subtitle="Sorted by incremental loss">
            <div className="max-h-80 overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white"><tr><th className="pb-2">SKU</th><th>Sourcing</th><th className="text-right">Stock-out (base → scenario)</th><th className="text-right">Incr. loss</th><th className="text-right">Alt-CMO saves</th></tr></thead>
                <tbody>{res.rows.map((r) => (
                  <tr key={r.product_id} className="border-t border-slate-100">
                    <td className="py-1.5"><Link className="font-medium hover:text-series-1" to={`/sku/${r.product_id}`}>{r.name}</Link><div className="text-xs text-slate-500">{r.sku_code} · {r.pack_size}ct</div></td>
                    <td>{r.dual_sourced ? <Pill tone="green">Dual</Pill> : <Pill tone="amber">Single</Pill>}</td>
                    <td className="text-right tnum">{fmt.week(r.baseline_stockout_week)} → <b>{fmt.week(r.scenario_stockout_week)}</b></td>
                    <td className="text-right font-medium tnum">{fmt.usd(r.incremental_loss)}</td>
                    <td className="text-right tnum">{r.alternate_cmo_saves ? fmt.usd(r.alternate_cmo_saves) : '–'}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          </Card>
        </div>
      </>)}
    </div>
  )
}

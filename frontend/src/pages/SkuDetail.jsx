import { Link, useParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Area, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowLeft } from 'lucide-react'
import { Card, ChartTooltip, ErrorBox, Loading, PageHeader, Pill, RiskBadge, StatTile, fmt, useApi } from '../components/ui'

const AX = { fontSize: 11, fill: '#666666' }

export default function SkuDetail() {
  const { id } = useParams()
  const { data, error, loading } = useApi(`/api/skus/${id}`, [id])
  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} />
  const { product: p, risk, inventory: inv } = data
  const today = data.forecast[0]?.week
  // one continuous timeline: 26 weeks of history + 12-week forecast with interval
  const series = [
    ...data.history.slice(-26).map((h) => ({ week: h.week, demand: h.demand, on_hand: h.on_hand })),
    ...data.forecast.map((f) => ({ week: f.week, forecast: f.mean, band: [f.p10, f.p90], proj_exp: f.on_hand_expected, proj_adv: f.on_hand_adverse })),
  ]
  const drivers = (risk?.drivers || []).map((d) => ({ ...d, name: d.label }))
  const ps = data.projection_summary
  return (
    <div className="space-y-5">
      <Link to="/risk" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"><ArrowLeft size={12} />Risk explorer</Link>
      <PageHeader title={`${p.molecule} ${p.strength} · ${p.pack_size}ct`} subtitle={`${p.sku_code} · ${p.dosage_form} · ${p.therapeutic_area} · ${p.segment} · API from ${p.api_country} · ${p.num_competitors} competitors`}>
        {risk && <RiskBadge band={risk.risk_band} prob={risk.prob_backorder} />}
        {p.secondary_cmo ? <Pill tone="green">Dual-sourced</Pill> : <Pill tone="amber">Single-source</Pill>}
        {p.fts_contract && <Pill tone="violet">FTS clause · {Math.round(p.fts_penalty_pct * 100)}%</Pill>}
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatTile label="P(stock-out ≤ 8 wk)" value={fmt.pct(risk?.prob_backorder)} sub="calibrated ML" />
        <StatTile label="Released on hand" value={fmt.num(inv.on_hand)} sub={`${risk?.weeks_of_supply.toFixed(1)} weeks of supply`} />
        <StatTile label="In QA quarantine" value={fmt.num(inv.quarantine)} sub={`source: ${inv.source}`} />
        <StatTile label="Stock-out (expected / adverse)" value={`${fmt.week(ps.expected.stockout_week)} / ${fmt.week(ps.adverse.stockout_week)}`} sub="12-wk projection" />
        <StatTile label="12-wk exposure" value={fmt.usd(risk?.expected_exposure)} sub={`adverse-path loss ${fmt.usd(ps.adverse.loss)}`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card title="Demand history, forecast and projected inventory" subtitle="Bars: weekly demand (actual, then ML forecast with 80% interval). Lines: on-hand inventory — actual, expected path, adverse path.">
          <ResponsiveContainer width="100%" height={320}>
            <ComposedChart data={series} margin={{ left: 0, right: 8 }}>
              <CartesianGrid stroke="#e7e7e7" vertical={false} />
              <XAxis dataKey="week" tick={AX} tickFormatter={(d) => fmt.date(d).replace(/, \d{4}/, '')} minTickGap={30} axisLine={{ stroke: '#c2c2c2' }} tickLine={false} />
              <YAxis tick={AX} tickFormatter={(v) => fmt.num(v)} axisLine={false} tickLine={false} />
              <Tooltip content={<ChartTooltip labelFormatter={fmt.date} formatter={(v) => Array.isArray(v) ? `${fmt.num(v[0])}–${fmt.num(v[1])}` : fmt.num(v)} />} />
              <ReferenceLine x={today} stroke="#191919" strokeDasharray="3 3" label={{ value: 'Today', fontSize: 10, position: 'insideTopLeft', fill: '#191919' }} />
              <Area dataKey="band" name="Forecast 80% interval" fill="#cce3fd" stroke="none" />
              <Bar dataKey="demand" name="Demand (actual)" fill="#9dc8f7" radius={[3, 3, 0, 0]} barSize={6} />
              <Bar dataKey="forecast" name="Demand (forecast)" fill="#257de0" radius={[3, 3, 0, 0]} barSize={6} />
              <Line dataKey="on_hand" name="On hand (actual)" stroke="#191919" strokeWidth={2} dot={false} />
              <Line dataKey="proj_exp" name="On hand (expected)" stroke="#00b894" strokeWidth={2} dot={false} />
              <Line dataKey="proj_adv" name="On hand (adverse)" stroke="#f47230" strokeWidth={2} strokeDasharray="5 3" dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
          <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600">
            {[['#9dc8f7', 'Demand (actual)'], ['#257de0', 'Demand (forecast)'], ['#cce3fd', '80% interval'], ['#191919', 'On hand (actual)'], ['#00b894', 'On hand · expected path'], ['#f47230', 'On hand · adverse path']].map(([c, l]) => (
              <span key={l} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />{l}</span>))}
          </div>
        </Card>
        <Card title="Why is this SKU at risk?" subtitle="Change in stock-out probability if each factor were at the portfolio median. Right = pushes risk up.">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={drivers} layout="vertical" margin={{ left: 10, right: 20 }} barCategoryGap={4}>
              <XAxis type="number" tick={AX} tickFormatter={(v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}pp`} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={{ ...AX, fontSize: 10 }} width={170} axisLine={false} tickLine={false} />
              <ReferenceLine x={0} stroke="#c2c2c2" />
              <Tooltip cursor={{ fill: '#f1f5f9' }} content={({ active, payload }) => active && payload?.length ? (
                <div className="rounded-lg border bg-white p-2 text-xs shadow"><div className="font-medium">{payload[0].payload.label}</div>
                  <div>This SKU: <b>{payload[0].payload.value}</b> · portfolio median: {payload[0].payload.portfolio_median}</div>
                  <div>Impact: {(payload[0].payload.impact * 100).toFixed(1)} percentage points</div></div>) : null} />
              <Bar dataKey="impact" name="Impact" radius={4}>{drivers.map((d) => <Cell key={d.feature} fill={d.impact >= 0 ? '#ec4647' : '#257de0'} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
          <p className="mt-1 text-xs text-slate-500">Model {risk?.model_version} · scored {fmt.dt(risk?.scored_at)}</p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Purchase orders" subtitle={`Primary ${p.primary_cmo}${p.secondary_cmo ? ` · alternate ${p.secondary_cmo}` : ''}`}>
          <table className="w-full text-sm">
            <thead><tr><th className="pb-2">PO</th><th>CMO</th><th className="text-right">Qty</th><th>Promised</th><th>Status</th><th className="text-right">Days late</th></tr></thead>
            <tbody>{data.purchase_orders.map((po) => (
              <tr key={po.po_number} className="border-t border-slate-100">
                <td className="py-1.5 tnum">{po.po_number}</td><td className="text-xs">{po.cmo}</td><td className="text-right tnum">{fmt.num(po.quantity)}</td>
                <td className="text-xs">{fmt.date(po.promised_date)}</td>
                <td><Pill tone={po.status === 'open' ? 'blue' : po.status === 'rejected' ? 'red' : 'slate'}>{po.status}</Pill></td>
                <td className={`text-right tnum ${po.days_late > 7 ? 'font-medium text-red-700' : ''}`}>{po.days_late > 0 ? po.days_late : '–'}</td>
              </tr>))}</tbody>
          </table>
        </Card>
        <Card title="Quality signals at primary CMO (26 wk)" subtitle="Deviations, complaints, OOS, batch rejections, FDA 483s (synthetic)">
          <ul className="max-h-72 space-y-2 overflow-y-auto text-sm">
            {data.quality_events.length === 0 && <li className="text-slate-500">No events.</li>}
            {data.quality_events.map((e, i) => (
              <li key={i} className="flex gap-3"><span className="w-20 shrink-0 text-xs text-slate-500">{fmt.date(e.date)}</span>
                <div><Pill tone={e.severity === 'Critical' ? 'red' : e.severity === 'Major' ? 'amber' : 'slate'}>{e.type} · {e.severity}</Pill>{e.this_sku && <span className="ml-1"><Pill tone="violet">this SKU</Pill></span>}
                  <div className="text-xs text-slate-600">{e.description}</div></div></li>))}
          </ul>
        </Card>
      </div>
      {data.recommendations.length > 0 && (
        <Card title="Agent recommendations for this SKU" action={<Link to="/approvals" className="text-xs font-medium text-series-1">Review →</Link>}>
          <ul className="space-y-1 text-sm">{data.recommendations.map((r) => <li key={r.id} className="flex justify-between"><span>{r.title}</span><span className="text-xs"><Pill>{r.status}</Pill> net {fmt.usd(r.net_benefit)}</span></li>)}</ul>
        </Card>)}
    </div>
  )
}

import { Link } from 'react-router-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts'
import { AlertTriangle, DollarSign, Gauge, Factory, ClipboardCheck, Sparkles, Activity } from 'lucide-react'
import { Card, ChartTooltip, ErrorBox, Loading, PageHeader, RiskBadge, StatTile, fmt, useApi } from '../components/ui'

const AX = { fontSize: 11, fill: '#666666' }

export default function Dashboard() {
  const { data, error, loading } = useApi('/api/dashboard/summary')
  const brief = useApi('/api/dashboard/brief')
  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} />
  const k = data.kpis
  const frDelta = k.fill_rate_13w - k.fill_rate_prev_13w
  return (
    <div className="space-y-5">
      <PageHeader title="Executive overview" subtitle={`Portfolio of ${k.skus_total} SKUs · ${k.cmos_total} contract manufacturers · model ${data.model_version}`} />

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="card flex flex-col justify-between bg-gradient-to-br from-navy-900 to-navy-700 p-6 text-white">
          <div className="text-xs font-medium uppercase tracking-wide text-slate-300">Probability-weighted exposure · next 12 weeks</div>
          <div className="mt-2 text-5xl font-semibold">{fmt.usd(k.expected_exposure_12w)}</div>
          <div className="mt-2 text-sm text-slate-300">Lost gross margin + failure-to-supply penalties, weighting expected and adverse supply paths by each SKU's ML stock-out probability.
            Revenue at risk on the expected path: <b className="text-white">{fmt.usd(k.revenue_at_risk_12w)}</b> ({fmt.pct(k.revenue_at_risk_12w / (k.annual_net_revenue * 12 / 52), 1)} of 12-week revenue).</div>
        </div>
        <Card title={<span className="flex items-center gap-1.5"><Sparkles size={14} className="text-series-1" />AI briefing</span>}
          subtitle={brief.data ? `Narrative source: ${brief.data.source}` : ''}>
          {brief.loading ? <Loading label="Writing brief" /> : <p className="text-sm leading-relaxed text-slate-700">{brief.data?.text}</p>}
        </Card>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatTile label="High-risk SKUs (8 wk)" value={k.high_risk} sub={`${k.medium_risk} medium · ${k.low_risk} low`} icon={AlertTriangle} accent="text-critical" />
        <StatTile label="Projected stock-outs ≤ 4 wk" value={k.projected_stockouts_4w} sub="expected path" icon={Activity} />
        <StatTile label="Fill rate, last 13 wk" value={`${k.fill_rate_13w.toFixed(1)}%`} delta={`${frDelta >= 0 ? '+' : ''}${frDelta.toFixed(1)} pts`} deltaGood={frDelta >= 0} sub="vs prior 13 wk" icon={Gauge} />
        <StatTile label="High-risk CMOs" value={`${k.cmos_high_risk} / ${k.cmos_total}`} sub="risk index ≥ 45" icon={Factory} />
        <StatTile label="Actions awaiting approval" value={k.pending_approvals} sub={k.approved_avoided_loss ? `${fmt.usd(k.approved_avoided_loss)} loss avoided (approved)` : 'human-in-the-loop'} icon={ClipboardCheck} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Service level trend" subtitle="Weekly fill rate (units shipped ÷ units demanded), last 52 weeks">
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={data.fill_rate_trend} margin={{ left: -10, right: 8 }}>
              <defs><linearGradient id="fr" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#257de0" stopOpacity={0.25} /><stop offset="100%" stopColor="#257de0" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="#e7e7e7" vertical={false} />
              <XAxis dataKey="week" tick={AX} tickFormatter={(d) => fmt.date(d).replace(/, \d{4}/, '')} minTickGap={40} axisLine={{ stroke: '#c2c2c2' }} tickLine={false} />
              <YAxis domain={[(m) => Math.floor(Math.min(m, 94) / 2) * 2, 100]} tick={AX} tickFormatter={(v) => `${Math.round(v)}%`} axisLine={false} tickLine={false} allowDecimals={false} />
              <ReferenceLine y={98} stroke="#666666" strokeDasharray="4 4" label={{ value: '98% target', position: 'insideTopRight', fontSize: 10, fill: '#666666' }} />
              <Tooltip content={<ChartTooltip formatter={(v) => `${v.toFixed(1)}%`} labelFormatter={fmt.date} />} />
              <Area type="monotone" dataKey="fill_rate" name="Fill rate" stroke="#257de0" strokeWidth={2} fill="url(#fr)" activeDot={{ r: 4 }} />
            </AreaChart>
          </ResponsiveContainer>
        </Card>
        <Card title="When do SKUs run out?" subtitle="Cumulative SKUs projected to be out of stock, by week (expected path)">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={data.stockout_timeline} margin={{ left: -10, right: 8 }} barCategoryGap={4}>
              <CartesianGrid stroke="#e7e7e7" vertical={false} />
              <XAxis dataKey="week" tick={AX} tickFormatter={(w) => `Wk ${w}`} axisLine={{ stroke: '#c2c2c2' }} tickLine={false} />
              <YAxis tick={AX} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip cursor={{ fill: '#f1f5f9' }} content={<ChartTooltip labelFormatter={(w) => `Week ${w}`} />} />
              <Bar dataKey="skus" name="SKUs out of stock" fill="#f47230" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card title="Top 10 exposures" subtitle="Ranked by probability-weighted 12-week loss" action={<Link to="/risk" className="text-xs font-medium text-series-1 hover:underline">All SKUs →</Link>}>
          <table className="w-full text-sm">
            <thead><tr className="border-b border-slate-100"><th className="pb-2">SKU</th><th className="pb-2">Risk</th><th className="pb-2 text-right">WoS</th><th className="pb-2 text-right">Stock-out</th><th className="pb-2 text-right">Exposure</th><th className="pb-2 pl-4">Main driver</th></tr></thead>
            <tbody>
              {data.top_risks.map((r) => (
                <tr key={r.id} className="border-b border-slate-50 hover:bg-slate-50">
                  <td className="py-2"><Link to={`/sku/${r.id}`} className="font-medium text-slate-900 hover:text-series-1">{r.name}</Link><div className="text-xs text-slate-500">{r.sku_code} · {r.pack_size}ct · {r.primary_cmo}</div></td>
                  <td><RiskBadge band={r.risk_band} prob={r.prob_backorder} /></td>
                  <td className="text-right tnum">{r.weeks_of_supply.toFixed(1)}</td>
                  <td className="text-right tnum">{fmt.week(r.projected_stockout_week)}</td>
                  <td className="text-right font-medium tnum">{fmt.usd(r.expected_exposure)}</td>
                  <td className="pl-4 text-xs text-slate-600">{r.top_driver}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <div className="space-y-4">
          <Card title="Exposure by therapeutic area" subtitle="12-week probability-weighted loss">
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={data.risk_by_area.slice(0, 8)} layout="vertical" margin={{ left: 20, right: 16 }} barCategoryGap={3}>
                <XAxis type="number" tick={AX} tickFormatter={fmt.usd} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="area" tick={AX} width={100} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} content={<ChartTooltip formatter={fmt.usdFull} />} />
                <Bar dataKey="exposure" name="Exposure" fill="#257de0" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Card>
          <Card title="Watch-list CMOs" action={<Link to="/cmos" className="text-xs font-medium text-series-1 hover:underline">Network →</Link>}>
            <ul className="space-y-2 text-sm">
              {data.cmo_risk.slice(0, 4).map((c) => (
                <li key={c.id} className="flex items-center justify-between">
                  <div><div className="font-medium">{c.name}</div><div className="text-xs text-slate-500">{c.city}, {c.country} · OTIF {fmt.pct(c.otif_26w)} · {c.critical_events_26w} critical events</div></div>
                  <RiskBadge band={c.risk_level} /><span className="sr-only">{c.risk_index}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  )
}

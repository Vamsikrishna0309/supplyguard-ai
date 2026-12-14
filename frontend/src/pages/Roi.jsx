import { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../api'
import { Card, ChartTooltip, Loading, PageHeader, StatTile, fmt, useApi } from '../components/ui'

const LABELS = {
  annual_net_revenue_usd: ['Annual net revenue in scope ($)', 1e6], current_fill_rate_pct: ['Current fill rate (%)', 0.5],
  target_fill_rate_improvement_pts: ['Fill-rate improvement (pts)', 0.1], gross_margin_pct: ['Gross margin (%)', 1],
  share_of_shortfall_with_fts_penalty_pct: ['Share of shortfall under FTS clauses (%)', 5], avg_fts_penalty_pct_of_shortfall_value: ['Avg FTS penalty (% of shortfall value)', 5],
  planners: ['Planners', 1], planner_hours_per_week_on_risk_review: ['Hours/week per planner on risk review', 1], loaded_cost_per_hour_usd: ['Loaded cost per hour ($)', 5],
  time_saved_pct: ['Review time saved (%)', 5], expedite_spend_usd: ['Annual expedite spend ($)', 10000], expedite_spend_reduction_pct: ['Expedite reduction (%)', 5],
  implementation_cost_usd: ['Implementation cost ($)', 10000], annual_run_cost_usd: ['Annual run cost ($)', 5000],
}
const AX = { fontSize: 11, fill: '#666666' }

export default function Roi() {
  const { data } = useApi('/api/roi/defaults')
  const [inp, setInp] = useState(null)
  const [res, setRes] = useState(null)
  useEffect(() => { if (data && !inp) { setInp(data.defaults); setRes(data.result) } }, [data, inp])
  useEffect(() => {
    if (!inp) return
    const t = setTimeout(() => api('/api/roi/calculate', { method: 'POST', body: inp }).then(setRes).catch(() => {}), 200)
    return () => clearTimeout(t)
  }, [inp])
  if (!inp || !res) return <Loading />
  const bars = [
    { n: 'Recovered margin', v: res.benefits.recovered_gross_margin }, { n: 'FTS penalties avoided', v: res.benefits.fts_penalties_avoided },
    { n: 'Expedite savings', v: res.benefits.expedite_savings }, { n: 'Planner time', v: res.benefits.planner_time_value },
  ]
  return (
    <div className="space-y-5">
      <PageHeader title="ROI calculator" subtitle="Every input is an assumption you can change live. Defaults are deliberately conservative placeholders, not company actuals." />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Annual benefit" value={fmt.usd(res.annual_benefit)} />
        <StatTile label="Year-1 net (after build + run)" value={fmt.usd(res.year1_net)} />
        <StatTile label="3-year net" value={fmt.usd(res.three_year_net)} sub={`ROI ${res.three_year_roi_pct}%`} />
        <StatTile label="Payback" value={res.payback_months == null ? 'n/a' : `${res.payback_months} months`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
        <Card title="Assumptions">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {Object.entries(LABELS).map(([k, [label, step]]) => (
              <label key={k} className="text-xs text-slate-600">{label}
                <input type="number" step={step} className="input mt-1 w-full tnum" value={inp[k]} onChange={(e) => setInp({ ...inp, [k]: e.target.value === '' ? 0 : Number(e.target.value) })} /></label>))}
          </div>
        </Card>
        <Card title="Where the annual benefit comes from" subtitle={res.note}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={bars} margin={{ left: 0 }} barCategoryGap={24}>
              <CartesianGrid stroke="#e7e7e7" vertical={false} />
              <XAxis dataKey="n" tick={AX} tickLine={false} />
              <YAxis tick={AX} tickFormatter={fmt.usd} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: '#f1f5f9' }} content={<ChartTooltip formatter={fmt.usdFull} />} />
              <Bar dataKey="v" name="Annual value" fill="#257de0" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          <div className="mt-3 space-y-1 text-xs text-slate-600">
            <p><b>Recovered margin</b> = revenue × fill-rate improvement × gross margin.</p>
            <p><b>FTS penalties avoided</b> = recovered sales × share under FTS clauses × average penalty rate.</p>
            <p><b>Planner time</b> = planners × hours × 48 weeks × cost × time saved. <b>Expedite</b> = spend × reduction.</p>
            <p className="pt-1 text-slate-500">Sensitivity tip: set the fill-rate improvement to 0.25 pts — if the case still pays back, it is robust.</p>
          </div>
        </Card>
      </div>
    </div>
  )
}

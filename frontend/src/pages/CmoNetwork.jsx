import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { Card, ErrorBox, Loading, PageHeader, Pill, RiskBadge, fmt, useApi } from '../components/ui'

const AX = { fontSize: 11, fill: '#666666' }

function CmoDrawer({ id, onClose }) {
  const { data, loading } = useApi(`/api/cmos/${id}`, [id])
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/20" onClick={onClose}>
      <div className="h-full w-full max-w-xl overflow-y-auto bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        {loading || !data ? <Loading /> : (<>
          <div className="flex items-start justify-between">
            <div><h2 className="text-lg font-semibold">{data.cmo.name}</h2><p className="text-sm text-slate-500">{data.cmo.city}, {data.cmo.country} · {data.cmo.site_type} · {data.cmo.skus_primary} SKUs</p></div>
            <button className="btn-ghost" onClick={onClose}>Close</button>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
            {[['Risk index', data.cmo.risk_index.toFixed(0)], ['OTIF 26w', fmt.pct(data.cmo.otif_26w)], ['Avg delay', `${data.cmo.avg_delay_weeks.toFixed(1)} wk`],
              ['Quality events 13w', data.cmo.quality_events_13w], ['Critical 26w', data.cmo.critical_events_26w], ['Last inspection', `${data.cmo.inspection_outcome} · ${fmt.date(data.cmo.last_inspection_date)}`]].map(([l, v]) => (
              <div key={l} className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">{l}</div><div className="font-semibold">{v}</div></div>))}
          </div>
          <h3 className="mt-6 text-sm font-semibold">Delivery lateness (days vs promise)</h3>
          <ResponsiveContainer width="100%" height={180}>
            <ScatterChart margin={{ left: -10, right: 8, top: 8 }}>
              <CartesianGrid stroke="#e7e7e7" />
              <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tick={AX} tickFormatter={(t) => new Date(t).toLocaleDateString(undefined, { month: 'short', year: '2-digit' })} />
              <YAxis dataKey="days_late" tick={AX} />
              <ReferenceLine y={7} stroke="#dc3c3d" strokeDasharray="4 4" />
              <Tooltip formatter={(v, n) => n === 't' ? fmt.date(v) : v} />
              <Scatter data={data.deliveries.map((d) => ({ ...d, t: new Date(d.date).getTime() }))} fill="#257de0" />
            </ScatterChart>
          </ResponsiveContainer>
          <h3 className="mt-4 text-sm font-semibold">Recent quality events</h3>
          <ul className="mt-2 space-y-2 text-sm">{data.events.slice(0, 20).map((e, i) => (
            <li key={i} className="flex gap-3"><span className="w-24 shrink-0 text-xs text-slate-500">{fmt.date(e.date)}</span><div><Pill tone={e.severity === 'Critical' ? 'red' : e.severity === 'Major' ? 'amber' : 'slate'}>{e.type}</Pill><div className="text-xs text-slate-600">{e.description}</div></div></li>))}</ul>
          <Link to={`/risk`} className="mt-4 inline-block text-xs text-series-1">See SKUs in risk explorer →</Link>
        </>)}
      </div>
    </div>
  )
}

export default function CmoNetwork() {
  const { data, error, loading } = useApi('/api/cmos')
  const [open, setOpen] = useState(null)
  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} />
  const pts = data.items.map((c) => ({ ...c, otif: (c.otif_26w ?? 0) * 100, exp: c.expected_exposure }))
  return (
    <div className="space-y-5">
      <PageHeader title="CMO network risk" subtitle={data.method} />
      <Card title="Delivery reliability vs. exposure" subtitle="Each dot is a contract manufacturer. Bottom-right = unreliable and carrying many dollars. Dot size = SKUs supplied.">
        <ResponsiveContainer width="100%" height={300}>
          <ScatterChart margin={{ left: 10, right: 20, top: 10, bottom: 10 }}>
            <CartesianGrid stroke="#e7e7e7" />
            <XAxis dataKey="otif" type="number" name="OTIF" domain={[0, 100]} reversed tick={AX} tickFormatter={(v) => `${v}%`} label={{ value: 'On-time-in-full, 26 wk (← better)', position: 'insideBottom', offset: -5, fontSize: 11, fill: '#666' }} />
            <YAxis dataKey="exp" type="number" name="Exposure" tick={AX} tickFormatter={fmt.usd} />
            <ZAxis dataKey="skus_primary" range={[60, 500]} />
            <Tooltip content={({ active, payload }) => active && payload?.length ? (<div className="rounded-lg border bg-white p-2 text-xs shadow"><b>{payload[0].payload.name}</b> · {payload[0].payload.city}<div>OTIF {payload[0].payload.otif.toFixed(0)}% · exposure {fmt.usd(payload[0].payload.exp)} · risk index {payload[0].payload.risk_index.toFixed(0)}</div></div>) : null} />
            <Scatter data={pts} fill="#257de0" fillOpacity={0.75} stroke="#fff" strokeWidth={2} onClick={(p) => setOpen(p.id)} cursor="pointer" />
          </ScatterChart>
        </ResponsiveContainer>
      </Card>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50"><tr>{['CMO', 'Location', 'Type', 'Risk', 'Index', 'OTIF 26w', 'Avg delay', 'Quality 13w', 'Critical 26w', 'Inspection', 'SKUs', 'High-risk SKUs', 'Exposure'].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
          <tbody>{data.items.map((c) => (
            <tr key={c.id} className="cursor-pointer border-t border-slate-100 hover:bg-blue-50/40" onClick={() => setOpen(c.id)}>
              <td className="px-3 py-2 font-medium">{c.name}<div className="text-xs text-slate-400">{c.code}</div></td>
              <td className="px-3 text-xs">{c.city}, {c.country}</td><td className="px-3 text-xs">{c.site_type}</td>
              <td className="px-3"><RiskBadge band={c.risk_level} /></td><td className="px-3 tnum">{c.risk_index.toFixed(0)}</td>
              <td className="px-3 tnum">{fmt.pct(c.otif_26w)}</td><td className="px-3 tnum">{c.avg_delay_weeks.toFixed(1)} wk</td>
              <td className="px-3 tnum">{c.quality_events_13w}</td><td className="px-3 tnum">{c.critical_events_26w}</td>
              <td className="px-3"><Pill tone={c.inspection_outcome === 'OAI' ? 'red' : c.inspection_outcome === 'VAI' ? 'amber' : 'green'}>{c.inspection_outcome}</Pill></td>
              <td className="px-3 tnum">{c.skus_primary}</td><td className="px-3 tnum">{c.high_risk_skus}</td><td className="px-3 font-medium tnum">{fmt.usd(c.expected_exposure)}</td>
            </tr>))}</tbody>
        </table>
      </div>
      {open && <CmoDrawer id={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

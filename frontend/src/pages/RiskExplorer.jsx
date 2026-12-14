import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Search, RefreshCw, Download } from 'lucide-react'
import { api, download, session } from '../api'
import { ErrorBox, Loading, PageHeader, Pill, RiskBadge, fmt, useApi } from '../components/ui'

export default function RiskExplorer() {
  const [q, setQ] = useState({ search: '', band: '', area: '', sort: 'exposure' })
  const params = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString()
  const { data, error, loading, reload } = useApi(`/api/skus?${params}`, [params])
  const [busy, setBusy] = useState(false)
  const role = session.get()?.user?.role
  const rescore = async () => { setBusy(true); try { await api('/api/risk/rescore', { method: 'POST' }); await reload() } finally { setBusy(false) } }
  const set = (k) => (e) => setQ({ ...q, [k]: e.target.value })
  return (
    <div>
      <PageHeader title="SKU risk explorer" subtitle="Every SKU scored by the backorder model; click a row for forecast, projection and explanation">
        <button className="btn-ghost" onClick={() => download('/api/reports/risk-register.csv', 'risk_register.csv')}><Download size={14} />Export CSV</button>
        {['admin', 'planner'].includes(role) && <button className="btn-primary" onClick={rescore} disabled={busy}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} />Re-score portfolio</button>}
      </PageHeader>
      <div className="card mb-4 flex flex-wrap items-center gap-2 p-3">
        <div className="relative"><Search size={14} className="absolute left-2.5 top-2.5 text-slate-400" /><input className="input w-64 pl-8" placeholder="Search molecule or SKU" value={q.search} onChange={set('search')} /></div>
        <select className="input" value={q.band} onChange={set('band')}><option value="">All risk bands</option><option>High</option><option>Medium</option><option>Low</option></select>
        <select className="input" value={q.area} onChange={set('area')}><option value="">All therapeutic areas</option>{data?.areas.map((a) => <option key={a}>{a}</option>)}</select>
        <select className="input" value={q.sort} onChange={set('sort')}>
          <option value="exposure">Sort: exposure</option><option value="probability">Sort: probability</option><option value="wos">Sort: weeks of supply</option><option value="revenue">Sort: revenue at risk</option>
        </select>
        <span className="ml-auto text-xs text-slate-500">{data?.items.length ?? 0} SKUs</span>
      </div>
      <ErrorBox error={error} />
      {loading && !data ? <Loading /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50"><tr>
              {['SKU', 'Area', 'Primary CMO', 'Sourcing', 'Risk (8 wk)', 'WoS', 'Stock-out', 'Revenue at risk', 'Exposure', 'Main driver'].map((h, i) => <th key={h} className={`px-3 py-2 ${i >= 5 && i <= 8 ? 'text-right' : ''}`}>{h}</th>)}
            </tr></thead>
            <tbody>
              {data.items.map((r) => (
                <tr key={r.id} className="border-t border-slate-100 hover:bg-blue-50/40">
                  <td className="px-3 py-2"><Link to={`/sku/${r.id}`} className="font-medium hover:text-series-1">{r.name}</Link><div className="text-xs text-slate-500">{r.sku_code} · {r.dosage_form} · {r.pack_size}ct</div></td>
                  <td className="px-3 text-xs">{r.therapeutic_area}<div className="text-slate-400">{r.segment}</div></td>
                  <td className="px-3 text-xs">{r.primary_cmo}</td>
                  <td className="px-3">{r.dual_sourced ? <Pill tone="green">Dual</Pill> : <Pill tone="amber">Single</Pill>}{r.fts_contract && <span className="ml-1"><Pill tone="violet">FTS</Pill></span>}</td>
                  <td className="px-3"><RiskBadge band={r.risk_band} prob={r.prob_backorder} /></td>
                  <td className="px-3 text-right tnum">{r.weeks_of_supply.toFixed(1)}</td>
                  <td className="px-3 text-right tnum">{fmt.week(r.projected_stockout_week)}</td>
                  <td className="px-3 text-right tnum">{fmt.usd(r.revenue_at_risk)}</td>
                  <td className="px-3 text-right font-medium tnum">{fmt.usd(r.expected_exposure)}</td>
                  <td className="px-3 text-xs text-slate-600">{r.top_driver}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

import { useState } from 'react'
import { ShieldCheck, ShieldAlert, Loader2 } from 'lucide-react'
import { api } from '../api'
import { Card, ErrorBox, Loading, PageHeader, Pill, fmt, useApi } from '../components/ui'

export default function AuditTrail() {
  const [action, setAction] = useState('')
  const { data, error, loading } = useApi(`/api/audit?limit=300${action ? `&action=${action}` : ''}`, [action])
  const [v, setV] = useState(null)
  const [busy, setBusy] = useState(false)
  const verify = async () => { setBusy(true); try { setV(await api('/api/audit/verify')) } finally { setBusy(false) } }
  const actions = ['LOGIN', 'LOGIN_FAILED', 'RECOMMENDATION_APPROVED', 'RECOMMENDATION_REJECTED', 'SIGNATURE_FAILED', 'SCENARIO_RUN', 'INVENTORY_UPLOADED', 'MODEL_TRAINED', 'PORTFOLIO_SCORED', 'REPORT_EXPORTED']
  return (
    <div className="space-y-4">
      <PageHeader title="Audit trail" subtitle="Append-only and hash-chained: each entry includes the SHA-256 of the previous one, so edits or deletions are detectable.">
        <select className="input" value={action} onChange={(e) => setAction(e.target.value)}><option value="">All actions</option>{actions.map((a) => <option key={a}>{a}</option>)}</select>
        <button className="btn-primary" onClick={verify} disabled={busy}>{busy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}Verify integrity</button>
      </PageHeader>
      {v && (<div className={`flex items-center gap-2 rounded-lg px-4 py-3 text-sm ${v.valid ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-900'}`}>
        {v.valid ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />}
        {v.valid ? <>Chain intact · {v.entries_checked} entries verified · head <span className="font-mono text-xs">{v.head_hash.slice(0, 16)}…</span></> : <>Chain BROKEN at entry #{v.broken_at_id} — records were altered after the fact.</>}</div>)}
      <ErrorBox error={error} />
      {loading && !data ? <Loading /> : (
        <Card>
          <table className="w-full text-sm">
            <thead><tr><th className="pb-2">#</th><th>Time</th><th>User</th><th>Action</th><th>Entity</th><th>Details</th><th>Hash</th></tr></thead>
            <tbody>{data.items.map((a) => (
              <tr key={a.id} className="border-t border-slate-100 align-top">
                <td className="py-1.5 tnum text-slate-400">{a.id}</td><td className="whitespace-nowrap text-xs">{fmt.dt(a.ts)}</td>
                <td className="text-xs"><b>{a.username}</b><div className="text-slate-400">{a.role}</div></td>
                <td><Pill tone={a.action.includes('FAILED') || a.action.includes('REJECTED') ? 'red' : a.action.includes('APPROVED') ? 'green' : 'slate'}>{a.action}</Pill></td>
                <td className="text-xs">{a.entity}{a.entity_id && ` · ${a.entity_id}`}</td>
                <td className="max-w-md truncate font-mono text-[11px] text-slate-500" title={JSON.stringify(a.details)}>{JSON.stringify(a.details)}</td>
                <td className="font-mono text-[11px] text-slate-400">{a.hash}</td>
              </tr>))}</tbody>
          </table>
        </Card>)}
    </div>
  )
}

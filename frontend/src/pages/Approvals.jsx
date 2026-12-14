import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bot, Check, X, Sparkles, Loader2, PenLine, RefreshCw, ChevronDown, ChevronRight } from 'lucide-react'
import { api, session } from '../api'
import { ErrorBox, Loading, PageHeader, Pill, fmt, useApi } from '../components/ui'

const ACTION_TONE = { EXPEDITE: 'blue', ALTERNATE_CMO: 'green', QA_PRIORITY: 'violet', ALLOCATE: 'amber' }

function SignDialog({ rec, decision, onDone, onClose }) {
  const [pw, setPw] = useState('')
  const [comment, setComment] = useState('')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null)
    try { await api(`/api/recommendations/${rec.id}/decision`, { method: 'POST', body: { decision, comment, password: pw } }); onDone() }
    catch (e2) { setErr(e2) } finally { setBusy(false) }
  }
  const u = session.get()?.user
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30">
      <form onSubmit={submit} className="w-full max-w-md space-y-3 rounded-xl bg-white p-6 shadow-2xl">
        <h3 className="flex items-center gap-2 text-base font-semibold"><PenLine size={16} />Electronic signature — {decision === 'approve' ? 'Approve' : 'Reject'}</h3>
        <p className="text-sm text-slate-600">{rec.title}</p>
        <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">Signing as <b>{u?.full_name}</b> ({u?.role}). Meaning of signature: <b>{decision === 'approve' ? 'Approved for execution' : 'Rejected'}</b>. Recorded with timestamp in the hash-chained audit trail.</div>
        <textarea className="input w-full" rows={2} placeholder={decision === 'reject' ? 'Reason (required)' : 'Comment (optional)'} value={comment} onChange={(e) => setComment(e.target.value)} />
        <input type="password" className="input w-full" placeholder="Re-enter your password to sign" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
        <ErrorBox error={err} />
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className={decision === 'approve' ? 'btn-primary' : 'btn-danger'} disabled={busy || !pw}>{busy && <Loader2 size={14} className="animate-spin" />}Sign & {decision}</button></div>
      </form>
    </div>
  )
}

function RecCard({ r, canApprove, onSign, onNarrative }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const alts = r.params?.alternatives_considered || []
  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><Pill tone={ACTION_TONE[r.action_type]}>{r.action_type.replace('_', ' ')}</Pill>
            <Link to={`/sku/${r.product_id}`} className="text-xs text-slate-500 hover:text-series-1">{r.name} · {r.pack_size}ct · {r.sku_code}</Link></div>
          <div className="mt-1 font-medium text-slate-900">{r.title}</div>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">{r.rationale}</p>
          <div className="mt-1 flex items-center gap-1 text-xs text-slate-400"><Bot size={12} />narrative: {r.narrative_source}
            {r.status === 'pending' && <button className="ml-2 inline-flex items-center gap-1 text-series-1 hover:underline" disabled={busy} onClick={async () => { setBusy(true); await onNarrative(r.id); setBusy(false) }}>
              {busy ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}rewrite with local LLM</button>}</div>
        </div>
        <div className="grid grid-cols-3 gap-3 text-right text-sm">
          <div><div className="text-xs text-slate-500">Cost</div><div className="font-medium tnum">{fmt.usd(r.est_cost)}</div></div>
          <div><div className="text-xs text-slate-500">Loss avoided</div><div className="font-medium text-green-700 tnum">{fmt.usd(r.est_avoided_loss)}</div></div>
          <div><div className="text-xs text-slate-500">Net benefit</div><div className="font-semibold tnum">{fmt.usd(r.net_benefit)}</div></div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <button className="flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800" onClick={() => setOpen(!open)}>{open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}Options the agent evaluated ({alts.length})</button>
        {r.status === 'pending' ? (
          <div className="flex items-center gap-2"><span className="text-xs text-slate-500">Approver: <b>{r.approver_role}</b></span>
            {canApprove ? (<><button className="btn-danger" onClick={() => onSign(r, 'reject')}><X size={14} />Reject</button><button className="btn-primary" onClick={() => onSign(r, 'approve')}><Check size={14} />Approve</button></>)
              : <span className="text-xs text-slate-400">(your role cannot sign this)</span>}</div>
        ) : (
          <div className="text-xs text-slate-600"><Pill tone={r.status === 'approved' ? 'green' : 'red'}>{r.status}</Pill> by <b>{r.decided_by}</b> · {fmt.dt(r.decided_at + 'Z')}{r.decision_comment && ` · “${r.decision_comment}”`}</div>
        )}
      </div>
      {open && (
        <table className="mt-2 w-full text-xs">
          <thead><tr><th className="py-1">Option</th><th className="text-right">Cost</th><th className="text-right">Loss avoided</th><th>Decision</th></tr></thead>
          <tbody>{alts.map((a, i) => (<tr key={i} className="border-t border-slate-100"><td className="py-1">{a.title}</td><td className="text-right tnum">{a.cost == null ? '–' : fmt.usd(a.cost)}</td>
            <td className="text-right tnum">{a.avoided_loss == null ? '–' : fmt.usd(a.avoided_loss)}</td><td>{a.accepted ? <Pill tone="green">kept</Pill> : <span className="text-slate-500">{a.reason || 'cost exceeds benefit'}</span>}</td></tr>))}</tbody>
        </table>)}
    </div>
  )
}

export default function Approvals() {
  const [status, setStatus] = useState('pending')
  const { data, error, loading, reload } = useApi(`/api/recommendations?status=${status}`, [status])
  const [sign, setSign] = useState(null)
  const [busy, setBusy] = useState(false)
  const role = session.get()?.user?.role
  const regenerate = async () => { setBusy(true); try { await api('/api/recommendations/generate', { method: 'POST' }); await reload() } finally { setBusy(false) } }
  const narrative = async (id) => { await api(`/api/recommendations/${id}/narrative`, { method: 'POST' }); await reload() }
  const total = (data?.items || []).reduce((a, r) => a + r.net_benefit, 0)
  return (
    <div>
      <PageHeader title="Agent recommendations" subtitle="The mitigation agent proposes actions, simulates each in the digital twin and ranks by net benefit. Nothing executes without a signed human approval.">
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="">All</option></select>
        {['admin', 'planner'].includes(role) && <button className="btn-primary" onClick={regenerate} disabled={busy}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} />Re-run agent</button>}
      </PageHeader>
      <ErrorBox error={error} />
      {loading && !data ? <Loading /> : (
        <div className="space-y-3">
          <div className="text-sm text-slate-600">{data.items.length} recommendations · combined net benefit <b>{fmt.usd(total)}</b></div>
          {data.items.map((r) => <RecCard key={r.id} r={r} canApprove={data.can_approve.includes(r.id)} onSign={(rec, d) => setSign({ rec, d })} onNarrative={narrative} />)}
          {data.items.length === 0 && <div className="card p-8 text-center text-sm text-slate-500">Nothing here.</div>}
        </div>)}
      {sign && <SignDialog rec={sign.rec} decision={sign.d} onClose={() => setSign(null)} onDone={() => { setSign(null); reload() }} />}
    </div>
  )
}

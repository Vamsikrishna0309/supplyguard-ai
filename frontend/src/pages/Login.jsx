import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ShieldCheck, Loader2 } from 'lucide-react'
import { api, session } from '../api'

const DEMO = [
  ['planner', 'planner123', 'Supply planner', 'Generates & approves supply actions'],
  ['qa', 'qa123', 'QA lead', 'Approves quarantine prioritisation'],
  ['admin', 'admin123', 'Director', 'High-value approvals, model retraining'],
  ['exec', 'exec123', 'Executive', 'Read-only dashboards & reports'],
]

export default function Login() {
  const [u, setU] = useState('planner')
  const [p, setP] = useState('planner123')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const nav = useNavigate()
  const submit = async (e) => {
    e?.preventDefault()
    setBusy(true); setErr(null)
    try {
      const r = await api('/api/auth/login', { method: 'POST', body: { username: u, password: p } })
      session.set({ token: r.access_token, user: r.user })
      nav('/')
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-navy-900 p-12 text-white lg:flex">
        <div className="flex items-center gap-2"><ShieldCheck className="text-series-3" /> <span className="font-semibold">SupplyGuard AI</span></div>
        <div>
          <h1 className="text-3xl font-semibold leading-tight">See the backorder<br />before your customer does.</h1>
          <p className="mt-4 max-w-md text-slate-300">Calibrated machine-learning risk scores, an inventory digital twin and a mitigation agent with
            human approval — built for an outsourced generics portfolio running on a CMO network.</p>
          <ul className="mt-8 space-y-2 text-sm text-slate-300">
            <li>• 8-week stock-out probability for every SKU, with explanations</li>
            <li>• Dollar exposure: lost margin + failure-to-supply penalties</li>
            <li>• What-if: CMO outage, demand shock</li>
            <li>• E-signature approvals and a tamper-evident audit trail</li>
          </ul>
        </div>
        <p className="text-xs text-slate-500">Prototype on synthetic data. Not a validated GxP system.</p>
      </div>
      <div className="flex items-center justify-center p-8">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <h2 className="text-xl font-semibold">Sign in</h2>
          <label className="block text-sm">Username<input className="input mt-1 w-full" value={u} onChange={(e) => setU(e.target.value)} autoFocus /></label>
          <label className="block text-sm">Password<input type="password" className="input mt-1 w-full" value={p} onChange={(e) => setP(e.target.value)} /></label>
          {err && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err}</div>}
          <button className="btn-primary w-full justify-center py-2" disabled={busy}>{busy && <Loader2 size={14} className="animate-spin" />}Sign in</button>
          <div className="pt-4">
            <div className="mb-2 text-xs font-medium text-slate-500">Demo accounts (role-based access)</div>
            <div className="grid grid-cols-2 gap-2">
              {DEMO.map(([du, dp, role, desc]) => (
                <button type="button" key={du} onClick={() => { setU(du); setP(dp) }}
                  className={`rounded-lg border p-2 text-left text-xs transition ${u === du ? 'border-series-1 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                  <div className="font-medium text-slate-800">{role}</div><div className="text-slate-500">{desc}</div>
                </button>
              ))}
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

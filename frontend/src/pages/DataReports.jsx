import { useState } from 'react'
import { Download, FileText, Upload, Loader2 } from 'lucide-react'
import { api, download, session } from '../api'
import { Card, ErrorBox, PageHeader } from '../components/ui'

export default function DataReports() {
  const role = session.get()?.user?.role
  const [file, setFile] = useState(null)
  const [res, setRes] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const upload = async () => {
    setBusy(true); setErr(null); setRes(null)
    const form = new FormData(); form.append('file', file)
    try { setRes(await api('/api/data/upload/inventory', { method: 'POST', form })) } catch (e) { setErr(e) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-5">
      <PageHeader title="Data & reports" subtitle="Load an inventory snapshot (e.g. an SAP MB52 / MMBE export mapped to the template) and export reports." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Upload inventory snapshot" subtitle="CSV with columns sku_code, on_hand, quarantine. Validated row by row; >20% bad rows rejects the whole file. Portfolio is re-scored automatically.">
          <div className="space-y-3">
            <button className="btn-ghost" onClick={() => download('/api/data/template', 'inventory_snapshot_template.csv')}><Download size={14} />Download current snapshot as template</button>
            {['admin', 'planner'].includes(role) ? (<>
              <input type="file" accept=".csv,text/csv" onChange={(e) => setFile(e.target.files[0])} className="block text-sm" />
              <button className="btn-primary" disabled={!file || busy} onClick={upload}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}Upload & re-score</button>
            </>) : <p className="text-sm text-slate-500">Your role is read-only; planners and admins can upload.</p>}
            <ErrorBox error={err} />
            {res && (
              <div className={`rounded-lg p-3 text-sm ${res.accepted ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-900'}`}>
                {res.accepted ? <>Accepted {res.rows} rows · {res.updated} changed · re-scored {res.rescored.scored} SKUs.</> : res.message}
                {res.errors?.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs">{res.errors.slice(0, 8).map((e, i) => <li key={i}>Line {e.line}: {e.error}</li>)}</ul>}
              </div>)}
          </div>
        </Card>
        <Card title="Reports">
          <div className="space-y-3">
            <button className="btn-ghost w-full justify-start" onClick={() => download('/api/reports/executive.pdf', 'supply_risk_brief.pdf')}><FileText size={14} />Executive supply-risk brief (PDF)</button>
            <button className="btn-ghost w-full justify-start" onClick={() => download('/api/reports/risk-register.csv', 'risk_register.csv')}><Download size={14} />Full SKU risk register (CSV)</button>
            <p className="text-xs text-slate-500">Every export is written to the audit trail.</p>
          </div>
        </Card>
      </div>
    </div>
  )
}

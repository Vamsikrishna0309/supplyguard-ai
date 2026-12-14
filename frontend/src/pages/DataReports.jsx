import { useRef, useState } from 'react'
import { FileText, FileSpreadsheet, Download, UploadCloud, CheckCircle2, AlertTriangle, Loader2, History, Printer, FileDown, Lock } from 'lucide-react'
import { api, download, session } from '../api'
import { useApiMutation, useApiQuery } from '../lib/query'
import { toast } from '../lib/store'
import { fmt, utc } from '../lib/format'
import { Chip, EmptyState, ErrorState, PageHeader, Panel, RiskBadge, Skeleton } from '../components/ui'

const EXPORT_ACTIONS = new Set(['REPORT_EXPORTED', 'INVENTORY_UPLOADED', 'UPLOAD_REJECTED'])

function ReportCard({ icon: Icon, title, body, action, onClick, busy }) {
  return (
    <div className="panel panel-hover flex flex-col p-5">
      <span className="grid h-11 w-11 place-items-center rounded-xl border border-accent/30 bg-accent/10 text-accent"><Icon size={20} /></span>
      <div className="mt-4 font-semibold">{title}</div>
      <p className="mt-1 flex-1 text-xs leading-relaxed text-fg-3">{body}</p>
      <button className="btn-ghost mt-4" onClick={onClick} disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}{action}</button>
    </div>
  )
}

export default function DataReports() {
  const role = session.get()?.user?.role
  const canUpload = ['admin', 'planner'].includes(role)
  const summary = useApiQuery('/api/dashboard/summary')
  const audit = useApiQuery('/api/audit?limit=500')
  const [busy, setBusy] = useState(null)
  const [file, setFile] = useState(null)
  const [drag, setDrag] = useState(false)
  const input = useRef(null)
  const upload = useApiMutation((f) => { const fd = new FormData(); fd.append('file', f); return api('/api/data/upload/inventory', { method: 'POST', form: fd }) }, {
    invalidate: ['/api/'],
    onSuccess: (r) => toast(r.accepted ? { tone: 'success', title: 'Inventory snapshot accepted', body: `${r.updated} SKUs changed · portfolio re-scored` } : { tone: 'error', title: 'Upload rejected', body: r.message }),
  })
  const dl = async (key, path, name) => {
    setBusy(key)
    try { await download(path, name); toast({ tone: 'success', title: 'Download started', body: name }) } catch (e) { toast({ tone: 'error', title: 'Download failed', body: e.message }) } finally { setBusy(null); audit.refetch() }
  }
  const history = (audit.data?.items || []).filter((a) => EXPORT_ACTIONS.has(a.action)).slice(0, 25)
  const k = summary.data?.kpis
  const today = new Date().toISOString().slice(0, 10)
  const r = upload.data
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Reports" title="Reports & Data" subtitle="Board-ready exports, validated data uploads and a full history of what was exported or loaded.">
        <button className="btn-ghost" onClick={() => window.print()}><Printer size={15} />Print management summary</button>
      </PageHeader>

      <div className="grid gap-4 md:grid-cols-3">
        <ReportCard icon={FileText} title="Executive supply-risk brief (PDF)" body="One-page brief with KPIs, the computed narrative, top risks and top CMOs. Exports are recorded in the audit trail." action="Download PDF" busy={busy === 'pdf'} onClick={() => dl('pdf', '/api/reports/executive.pdf', `supply_risk_brief_${today}.pdf`)} />
        <ReportCard icon={FileSpreadsheet} title="Risk register (CSV)" body="Every SKU with probability, coverage, projected stock-out, revenue at risk, exposure and primary driver. Opens in Excel." action="Download CSV" busy={busy === 'csv'} onClick={() => dl('csv', '/api/reports/risk-register.csv', `risk_register_${today}.csv`)} />
        <ReportCard icon={FileDown} title="Inventory snapshot template" body="Current on-hand and quarantine quantities per SKU in the upload format. Edit and re-upload to update the twin." action="Download template" busy={busy === 'tpl'} onClick={() => dl('tpl', '/api/data/template', 'inventory_snapshot_template.csv')} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Upload inventory snapshot" icon={UploadCloud} subtitle="CSV with sku_code, on_hand, quarantine · max 2 MB · validated row by row">
          {!canUpload ? (
            <div className="flex items-center gap-3 rounded-2xl border border-dashed border-line px-4 py-8 text-sm text-fg-3"><Lock size={18} />Uploads require the planner or admin role. You are signed in as {role}.</div>
          ) : (
            <>
              <div onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) { setFile(f); upload.reset() } }}
                onClick={() => input.current?.click()} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && input.current?.click()}
                className={`grid cursor-pointer place-items-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${drag ? 'border-accent bg-accent/[0.06]' : 'border-line hover:border-accent/40'}`}>
                <UploadCloud size={28} className="text-accent" />
                <div className="mt-3 text-sm text-fg">{file ? file.name : 'Drop a CSV here or click to choose'}</div>
                <div className="mt-1 text-xs text-fg-3">{file ? `${(file.size / 1024).toFixed(1)} KB` : 'If more than 20% of rows are invalid, nothing is changed.'}</div>
                <input ref={input} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] || null); upload.reset() }} />
              </div>
              <div className="mt-3 flex justify-end gap-2">
                {file && <button className="btn-subtle" onClick={() => { setFile(null); upload.reset() }}>Clear</button>}
                <button className="btn-primary" disabled={!file || upload.isPending} onClick={() => upload.mutate(file)}>{upload.isPending ? <><Loader2 size={15} className="animate-spin" />Validating & re-scoring…</> : 'Validate & upload'}</button>
              </div>
              {upload.error && <div className="mt-3"><ErrorState error={upload.error} compact /></div>}
              {r && (
                <div className={`mt-4 rounded-2xl border p-4 text-sm ${r.accepted ? 'border-low/30 bg-low/[0.06]' : 'border-crit/30 bg-crit/[0.06]'}`}>
                  <div className="flex items-center gap-2 font-medium">{r.accepted ? <CheckCircle2 size={16} className="text-low" /> : <AlertTriangle size={16} className="text-crit" />}{r.accepted ? `Accepted · ${r.rows} valid rows · ${r.updated} SKUs changed` : r.message}</div>
                  {r.rescored && <div className="mt-1 text-xs text-fg-2">Re-scored {r.rescored.scored} SKUs with model {r.rescored.model_version}; total exposure now {fmt.usd(r.rescored.total_expected_exposure)}.</div>}
                  {r.errors?.length > 0 && (
                    <div className="mt-3 max-h-40 overflow-y-auto rounded-xl border border-line-soft bg-ink-950/50 p-2 font-mono text-[11px]">
                      {r.errors.map((e, i) => <div key={i} className="text-fg-2">line {e.line}: <span className="text-crit">{e.error}</span></div>)}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </Panel>

        <Panel title="Export & upload history" icon={History} subtitle="From the hash-chained audit trail">
          {audit.isLoading ? <Skeleton className="h-48" /> : audit.error ? <ErrorState error={audit.error} compact /> : history.length === 0 ? <EmptyState title="No exports or uploads yet" body="Downloads and uploads are recorded here." /> : (
            <div className="max-h-[360px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-ink-850"><tr className="border-b border-line-soft"><th className="py-2">When</th><th>Who</th><th>Event</th><th>File</th></tr></thead>
                <tbody>{history.map((a) => (
                  <tr key={a.id} className="border-b border-line-soft/50"><td className="py-2 text-fg-2">{fmt.dt(utc(a.ts))}</td><td>{a.username} <span className="text-fg-3">({a.role})</span></td>
                    <td><Chip tone={a.action === 'UPLOAD_REJECTED' ? 'crit' : a.action === 'INVENTORY_UPLOADED' ? 'cyan' : 'slate'}>{a.action.replaceAll('_', ' ').toLowerCase()}</Chip></td>
                    <td className="font-mono text-fg-2">{a.entity_id}{a.details?.rows != null && <span className="text-fg-3"> · {a.details.rows} rows</span>}</td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Management summary" icon={FileText} subtitle={`Snapshot for a management meeting · generated ${fmt.date(new Date().toISOString())} · synthetic data`}>
        {!summary.data ? <Skeleton className="h-48" /> : (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-2 text-sm">
              {[['SKUs scored', k.skus_total], ['High / medium risk', `${k.high_risk} / ${k.medium_risk}`], ['Projected stock-outs ≤ 4 weeks', k.projected_stockouts_4w], ['Expected exposure (12 wks)', fmt.usdFull(k.expected_exposure_12w)], ['Revenue at risk (12 wks)', fmt.usdFull(k.revenue_at_risk_12w)], ['Fill rate 13 wks (prior)', `${fmt.pctRaw(k.fill_rate_13w)} (${fmt.pctRaw(k.fill_rate_prev_13w)})`], ['High-risk CMOs', `${k.cmos_high_risk} of ${k.cmos_total}`], ['Pending approvals', k.pending_approvals]].map(([a, b]) => (
                <div key={a} className="flex justify-between border-b border-line-soft/60 pb-1.5"><span className="text-fg-2">{a}</span><span className="tnum text-fg">{b}</span></div>
              ))}
            </div>
            <div>
              <div className="label-xs mb-2">Top exposures</div>
              {summary.data.top_risks.slice(0, 6).map((t) => <div key={t.id} className="flex items-center justify-between gap-2 border-b border-line-soft/60 py-1.5 text-xs"><span className="truncate text-fg">{t.name} <span className="font-mono text-fg-3">{t.sku_code}</span></span><span className="flex items-center gap-2"><span className="tnum">{fmt.usd(t.expected_exposure)}</span><RiskBadge band={t.risk_band} size="xs" /></span></div>)}
            </div>
            <div>
              <div className="label-xs mb-2">Manufacturer watchlist</div>
              {summary.data.cmo_risk.slice(0, 6).map((c) => <div key={c.id} className="flex items-center justify-between border-b border-line-soft/60 py-1.5 text-xs"><span className="text-fg">{c.name} <span className="text-fg-3">{c.city}</span></span><span className="tnum">index {c.risk_index.toFixed(0)} · OTIF {fmt.pct(c.otif_26w)}</span></div>)}
            </div>
          </div>
        )}
      </Panel>
    </div>
  )
}

import { Fragment, useMemo, useState } from 'react'
import { ShieldCheck, ShieldAlert, Loader2, ChevronRight, Search, Download, ScrollText, Link2 } from 'lucide-react'
import { api, downloadCsv } from '../api'
import { useApiMutation, useApiQuery } from '../lib/query'
import { fmt, utc } from '../lib/format'
import MultiSelect from '../components/MultiSelect'
import { Chip, EmptyState, ErrorState, PageHeader, Panel, Skeleton, Stat } from '../components/ui'

const TONE = (a) => a.includes('REJECT') || a.includes('FAILED') ? 'crit' : a.includes('APPROVED') ? 'low' : a.includes('LOGIN') ? 'slate' : a.includes('MODEL') || a.includes('SCORED') ? 'violet' : a.includes('SCENARIO') ? 'cyan' : 'accent'

export default function AuditTrail() {
  const { data, error, isLoading, refetch } = useApiQuery('/api/audit?limit=1000')
  const [actions, setActions] = useState(new Set())
  const [users, setUsers] = useState(new Set())
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(new Set())
  const verify = useApiMutation(() => api('/api/audit/verify'))
  const items = useMemo(() => data?.items || [], [data])
  const actionList = useMemo(() => [...new Set(items.map((a) => a.action))].sort(), [items])
  const userList = useMemo(() => [...new Set(items.map((a) => a.username))].sort(), [items])
  const rows = useMemo(() => items.filter((a) => (!actions.size || actions.has(a.action)) && (!users.size || users.has(a.username))
    && (!q || `${a.action} ${a.entity} ${a.entity_id} ${JSON.stringify(a.details)}`.toLowerCase().includes(q.toLowerCase()))), [items, actions, users, q])
  const toggle = (id) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const v = verify.data
  const count = (pred) => items.filter(pred).length
  if (error) return <ErrorState error={error} onRetry={refetch} />
  return (
    <div>
      <PageHeader eyebrow="Governance" title="Audit Trail" subtitle="Append-only, SHA-256 hash-chained log of sign-ins, decisions, scoring runs, scenario runs, uploads and exports. Any edit or deletion breaks the chain.">
        <button className="btn-ghost" disabled={!rows.length} onClick={() => downloadCsv(rows, [{ label: 'id', get: (a) => a.id }, { label: 'timestamp_utc', get: (a) => a.ts }, { label: 'user', get: (a) => a.username }, { label: 'role', get: (a) => a.role }, { label: 'action', get: (a) => a.action }, { label: 'entity', get: (a) => a.entity }, { label: 'entity_id', get: (a) => a.entity_id }, { label: 'details', get: (a) => JSON.stringify(a.details) }, { label: 'hash_prefix', get: (a) => a.hash }], `audit_view_${new Date().toISOString().slice(0, 10)}.csv`)}><Download size={15} />Export view</button>
        <button className="btn-primary" disabled={verify.isPending} onClick={() => verify.mutate()}>{verify.isPending ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />}Verify chain integrity</button>
      </PageHeader>

      {v && (
        <div className={`mb-4 flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm ${v.valid ? 'border-low/30 bg-low/[0.06]' : 'border-crit/30 bg-crit/[0.06]'}`} role="status">
          {v.valid ? <ShieldCheck size={18} className="text-low" /> : <ShieldAlert size={18} className="text-crit" />}
          {v.valid ? <span><b>Chain intact.</b> {fmt.num(v.entries_checked)} records verified; every hash matches its content and predecessor.</span>
            : <span><b>Integrity failure</b> at record #{v.broken_at_id}. The log was modified after the fact.</span>}
        </div>
      )}
      {verify.error && <div className="mb-4"><ErrorState error={verify.error} compact /></div>}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Records loaded" value={isLoading ? '…' : fmt.num(items.length)} sub="Most recent 1,000" />
        <Stat label="Decisions signed" value={count((a) => a.action.startsWith('RECOMMENDATION_A') || a.action === 'RECOMMENDATION_REJECTED')} tone="accent" />
        <Stat label="User actions" value={count((a) => a.action.startsWith('LOGIN'))} sub="Sign-ins incl. failures" />
        <Stat label="System activity" value={count((a) => ['PORTFOLIO_SCORED', 'MODEL_TRAINED', 'RECOMMENDATIONS_GENERATED', 'SCENARIO_RUN'].includes(a.action))} sub="Scoring, training, scenarios" />
      </div>

      <div className="panel mb-4 flex flex-wrap items-center gap-2 p-3">
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-3" />
          <input className="input h-9 w-64 pl-8 text-xs" placeholder="Search entity, id or details" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search audit log" />
        </div>
        <MultiSelect label="Action" options={actionList} value={actions} onChange={setActions} width="w-72" render={(a) => a.replaceAll('_', ' ').toLowerCase()} />
        <MultiSelect label="User" options={userList} value={users} onChange={setUsers} width="w-44" />
        <span className="ml-auto text-xs text-fg-3">{rows.length} shown</span>
      </div>

      <Panel bodyClass="p-0">
        {isLoading ? <div className="space-y-2 p-4">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div> : rows.length === 0 ? <div className="p-6"><EmptyState icon={ScrollText} title="No records match" /></div> : (
          <div className="max-h-[calc(100vh-380px)] min-h-[300px] overflow-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="sticky top-0 z-10 bg-ink-850/95 backdrop-blur"><tr className="border-b border-line-soft"><th className="w-8" /><th className="py-2.5">Time (local)</th><th>User</th><th>Action</th><th>Entity</th><th>Summary</th><th className="pr-4 text-right">Hash</th></tr></thead>
              <tbody>
                {rows.map((a) => {
                  const isOpen = open.has(a.id)
                  const d = a.details || {}
                  const summary = d.sku ? `${d.sku} · ${d.title || d.action || ''}` : d.comment || (d.affected != null ? `${d.affected} SKUs · ${fmt.usd(d.incremental_loss)}` : d.rows != null ? `${d.rows} rows` : d.scored != null ? `${d.scored} SKUs scored` : a.action === 'LOGIN' ? 'Signed in' : a.action === 'LOGIN_FAILED' ? 'Failed sign-in attempt' : '')
                  return (
                    <Fragment key={a.id}>
                      <tr onClick={() => toggle(a.id)} className="cursor-pointer border-b border-line-soft/50 transition hover:bg-accent/[0.03]">
                        <td className="pl-3"><ChevronRight size={14} className={`text-fg-3 transition ${isOpen ? 'rotate-90' : ''}`} /></td>
                        <td className="py-2 text-xs text-fg-2 tnum">{fmt.dt(utc(a.ts))}</td>
                        <td className="text-xs">{a.username} <span className="text-fg-3">({a.role})</span></td>
                        <td><Chip tone={TONE(a.action)}>{a.action.replaceAll('_', ' ').toLowerCase()}</Chip></td>
                        <td className="text-xs text-fg-2">{a.entity}{a.entity_id && <span className="font-mono text-fg-3"> #{a.entity_id}</span>}</td>
                        <td className="max-w-[320px] truncate text-xs text-fg-3">{summary}</td>
                        <td className="pr-4 text-right font-mono text-[11px] text-fg-3"><Link2 size={10} className="mr-1 inline" />{a.hash}</td>
                      </tr>
                      {isOpen && (
                        <tr className="border-b border-line-soft/50 bg-ink-950/50"><td /><td colSpan={6} className="py-3 pr-4">
                          <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl border border-line-soft bg-ink-950/70 p-3 font-mono text-[11px] text-fg-2">{JSON.stringify(a.details, null, 2)}</pre>
                          <div className="mt-1.5 text-[11px] text-fg-3">Record #{a.id} · UTC {a.ts} · hash prefix {a.hash}</div>
                        </td></tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}

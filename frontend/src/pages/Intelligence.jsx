import { useMemo, useRef, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Radar, Truck, DollarSign, Scale, UserCheck, FileText, Send, Loader2, Sparkles, RefreshCw, Database, Calculator, CheckCircle2, Clock, CircleDot, MessageSquare, ArrowRight } from 'lucide-react'
import { api, session } from '../api'
import { useApiQuery, useApiMutation } from '../lib/query'
import { toast } from '../lib/store'
import { fmt } from '../lib/format'
import { ACTION_LABEL, CMO_FORMULA, EXPOSURE_FORMULA } from '../lib/domain'
import { Chip, ErrorState, PageHeader, Panel, RiskBadge, Skeleton } from '../components/ui'

function useStages() {
  const summary = useApiQuery('/api/dashboard/summary')
  const outlook = useApiQuery('/api/dashboard/outlook')
  const recs = useApiQuery('/api/recommendations')
  const models = useApiQuery('/api/models')
  const brief = useApiQuery('/api/dashboard/brief', { staleTime: 120_000 })
  const k = summary.data?.kpis
  const items = recs.data?.items || []
  const byStatus = (s) => items.filter((r) => r.status === s)
  const alts = Object.values(Object.fromEntries(items.map((r) => [r.product_id, r.params?.alternatives_considered?.length || 0]))).reduce((a, n) => a + n, 0)
  const byType = items.reduce((m, r) => ({ ...m, [r.action_type]: (m[r.action_type] || 0) + 1 }), {})
  const bo = models.data?.active?.backorder_risk
  const loading = !k || !recs.data
  const stages = k && recs.data ? [
    {
      key: 'detect', icon: Radar, title: 'Risk Detection', status: 'done',
      headline: `${k.high_risk} high · ${k.medium_risk} medium of ${k.skus_total} SKUs`,
      evidence: ['risk_scores (one row per SKU)', `17 point-in-time features per SKU`, `Model ${summary.data.model_version}`],
      calc: `Calibrated gradient-boosted classifier estimates P(stock-out within 8 weeks). High ≥ 50%, Medium ≥ 25%.${bo ? ` Holdout ROC-AUC ${bo.metrics.model.roc_auc.toFixed(3)}.` : ''}`,
      outputs: [`${k.high_risk} high-risk SKUs`, `${k.projected_stockouts_4w} projected stock-outs within 4 weeks`],
      link: { to: '/risk', label: 'Risk Explorer' },
    },
    {
      key: 'supply', icon: Truck, title: 'Supply Analysis', status: 'done',
      headline: `${k.cmos_high_risk} of ${k.cmos_total} CMOs high risk`,
      evidence: ['purchase_orders (open + received)', 'quality_events (13 / 26 weeks)', 'inventory snapshot incl. QA quarantine'],
      calc: `Inventory digital twin projects 12 weeks of released stock on expected and adverse paths (P90 demand, P90 supplier delay). ${CMO_FORMULA}`,
      outputs: [`Top CMO: ${summary.data.cmo_risk[0]?.name} (index ${summary.data.cmo_risk[0]?.risk_index.toFixed(0)})`, `Adverse-path loss: ${fmt.usd(outlook.data?.weeks?.at(-1)?.cumulative_adverse_path)}`],
      link: { to: '/cmos', label: 'Manufacturer Network' },
    },
    {
      key: 'finance', icon: DollarSign, title: 'Financial Analysis', status: 'done',
      headline: `${fmt.usd(k.expected_exposure_12w)} expected exposure`,
      evidence: ['products: net price, unit cost, FTS contract and penalty %', 'projection shortfall units by week'],
      calc: EXPOSURE_FORMULA,
      outputs: [`Revenue at risk (expected path): ${fmt.usd(k.revenue_at_risk_12w)}`, `Week-12 outlook reconciles: ${fmt.usd(outlook.data?.total)}`],
      link: { to: '/roi', label: 'Financial Impact' },
    },
    {
      key: 'mitigate', icon: Scale, title: 'Mitigation Evaluation', status: 'done',
      headline: `${items.length} actions kept of ${alts} options evaluated`,
      evidence: ['Open POs and lead times', 'Qualified alternate CMO per SKU', 'QA quarantine stock', 'Action cost assumptions (editable in code)'],
      calc: 'Each feasible action is re-simulated in the digital twin; kept only if projected avoided loss exceeds its cost, then ranked by net benefit.',
      outputs: Object.entries(byType).map(([t, n]) => `${n} × ${ACTION_LABEL[t] || t}`),
      link: { to: '/approvals', label: 'Recommendations' },
    },
    {
      key: 'review', icon: UserCheck, title: 'Human Review', status: byStatus('pending').length ? 'waiting' : 'done',
      headline: `${byStatus('pending').length} pending · ${byStatus('approved').length} approved · ${byStatus('rejected').length} rejected`,
      evidence: ['Role-based approval routing (planner / qa / admin)', 'Password re-entry electronic signature', 'Hash-chained audit log'],
      calc: 'Nothing is executed automatically. An approval is a signed decision record; no ERP transaction is created.',
      outputs: [`Projected avoided loss approved: ${fmt.usd(k.approved_avoided_loss)} (projection, not realised savings)`],
      link: { to: '/approvals', label: 'Review queue' },
    },
    {
      key: 'summary', icon: FileText, title: 'Executive Summary', status: brief.data ? 'done' : 'waiting',
      headline: brief.data ? `Narrative: ${brief.data.source}` : 'Generating…',
      evidence: ['Facts computed above (KPIs, top risks, top CMOs)'],
      calc: 'Numbers are computed by the system. A local LLM, if configured, only rephrases them; otherwise a deterministic template is used.',
      outputs: brief.data ? [brief.data.text] : [],
      link: { to: '/data', label: 'Executive PDF' },
    },
  ] : []
  return { stages, loading, error: summary.error || recs.error, refetchAll: () => { summary.refetch(); recs.refetch(); outlook.refetch(); brief.refetch() } }
}

const STATUS = {
  done: { icon: CheckCircle2, label: 'Completed', cls: 'text-low border-low/40 bg-low/10' },
  waiting: { icon: Clock, label: 'Awaiting human', cls: 'text-med border-med/40 bg-med/10' },
  running: { icon: Loader2, label: 'Running', cls: 'text-accent border-accent/50 bg-accent/10' },
}

function Workflow() {
  const { stages, loading, error, refetchAll } = useStages()
  const [sel, setSel] = useState('detect')
  const [phase, setPhase] = useState(null) // null | 'score' | 'generate'
  const role = session.get()?.user?.role
  const canRun = ['admin', 'planner'].includes(role)
  const rerun = useApiMutation(async () => {
    setPhase('score'); await api('/api/risk/rescore', { method: 'POST' })
    setPhase('generate'); return api('/api/recommendations/generate', { method: 'POST' })
  }, {
    invalidate: ['/api/'],
    onSuccess: (r) => { setPhase(null); refetchAll(); toast({ tone: 'success', title: 'Analysis re-run complete', body: `Portfolio re-scored and ${r?.generated ?? r?.created ?? 'new'} recommendations filed for review.` }) },
    onError: () => setPhase(null),
  })
  const runningKeys = phase === 'score' ? ['detect', 'supply', 'finance'] : phase === 'generate' ? ['mitigate'] : []
  if (error) return <ErrorState error={error} onRetry={refetchAll} />
  const cur = stages.find((s) => s.key === sel)
  return (
    <Panel title="Analytical workflow" icon={Sparkles} subtitle="One analytical engine, shown as its six real stages. Click a stage for evidence and calculations."
      actions={canRun ? <button className="btn-ghost" disabled={rerun.isPending} onClick={() => rerun.mutate()}>{rerun.isPending ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}{rerun.isPending ? (phase === 'score' ? 'Re-scoring portfolio…' : 'Evaluating mitigations…') : 'Re-run analysis'}</button> : <Chip tone="slate">Re-run requires planner or admin</Chip>}>
      {loading ? <Skeleton className="h-40" /> : (
        <>
          <div className="relative overflow-x-auto pb-2">
            <div className="grid min-w-[920px] grid-cols-6 gap-3">
              {stages.map((s, i) => {
                const st = runningKeys.includes(s.key) ? STATUS.running : STATUS[s.status]
                const active = sel === s.key
                return (
                  <div key={s.key} className="relative">
                    {i < stages.length - 1 && (
                      <svg className="pointer-events-none absolute left-[calc(100%-6px)] top-9 z-0 h-4 w-[calc(12px+12px)] overflow-visible" aria-hidden="true">
                        <line x1="0" y1="8" x2="24" y2="8" stroke={s.status === 'done' ? '#36F5C4' : '#718C98'} strokeOpacity="0.6" strokeWidth="1.5" className={runningKeys.length ? 'flow-dash' : ''} />
                      </svg>
                    )}
                    <motion.button initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }} onClick={() => setSel(s.key)}
                      className={`relative z-10 flex h-full w-full flex-col rounded-2xl border p-3.5 text-left transition ${active ? 'border-accent/60 bg-accent/[0.08] shadow-[0_0_30px_-10px_#36F5C4]' : 'border-line bg-ink-950/40 hover:border-accent/35'}`}>
                      <div className="flex items-center justify-between">
                        <span className={`grid h-9 w-9 place-items-center rounded-xl border ${active ? 'border-accent/50 bg-accent/15 text-accent' : 'border-line text-fg-2'}`}><s.icon size={17} /></span>
                        <span className={`chip px-1.5 py-0 text-[10px] ${st.cls}`}><st.icon size={10} className={st === STATUS.running ? 'animate-spin' : ''} />{st.label}</span>
                      </div>
                      <div className="mt-3 text-[11px] text-fg-3 tnum">Stage {i + 1}</div>
                      <div className="text-sm font-semibold text-fg">{s.title}</div>
                      <div className="mt-1 text-xs leading-snug text-fg-2">{s.headline}</div>
                    </motion.button>
                  </div>
                )
              })}
            </div>
          </div>
          <AnimatePresence mode="wait">
            {cur && (
              <motion.div key={cur.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4 grid gap-4 lg:grid-cols-3">
                <div className="rounded-2xl border border-line-soft bg-ink-950/40 p-4"><div className="label-xs mb-2 flex items-center gap-1.5"><Database size={12} />Evidence used</div><ul className="space-y-1.5 text-xs text-fg-2">{cur.evidence.map((e) => <li key={e} className="flex gap-2"><CircleDot size={11} className="mt-0.5 shrink-0 text-accent" />{e}</li>)}</ul></div>
                <div className="rounded-2xl border border-line-soft bg-ink-950/40 p-4"><div className="label-xs mb-2 flex items-center gap-1.5"><Calculator size={12} />Calculation performed</div><p className="text-xs leading-relaxed text-fg-2">{cur.calc}</p></div>
                <div className="rounded-2xl border border-accent/20 bg-accent/[0.04] p-4"><div className="label-xs mb-2 flex items-center gap-1.5 text-accent/80"><CheckCircle2 size={12} />Output</div><ul className="space-y-1.5 text-xs text-fg">{cur.outputs.map((o) => <li key={o} className="leading-relaxed">{o}</li>)}</ul><Link to={cur.link.to} className="mt-3 inline-flex items-center gap-1 text-xs text-accent hover:underline">{cur.link.label}<ArrowRight size={12} /></Link></div>
              </motion.div>
            )}
          </AnimatePresence>
          {rerun.error && <div className="mt-3"><ErrorState error={rerun.error} compact /></div>}
        </>
      )}
    </Panel>
  )
}

function AnswerRows({ intent, rows }) {
  if (!rows?.length) return null
  const r8 = rows.slice(0, 8)
  if (rows[0].sku_code && rows[0].prob_backorder != null) return (
    <table className="mt-3 w-full text-xs"><tbody>{r8.map((r) => (
      <tr key={r.id} className="border-t border-line-soft/60"><td className="py-1.5"><Link className="text-fg hover:text-accent" to={`/sku/${r.id}`}>{r.name}</Link> <span className="font-mono text-fg-3">{r.sku_code}</span></td><td><RiskBadge band={r.risk_band} prob={r.prob_backorder} size="xs" /></td><td className="text-right text-fg-2">{r.projected_stockout_week != null ? `Wk ${r.projected_stockout_week + 1}` : '–'}</td><td className="text-right tnum">{fmt.usd(r.expected_exposure)}</td></tr>
    ))}</tbody></table>
  )
  if (intent === 'cmos' || intent === 'cmo') return (
    <table className="mt-3 w-full text-xs"><tbody>{r8.map((c) => (
      <tr key={c.id} className="border-t border-line-soft/60"><td className="py-1.5"><Link to={`/cmos?id=${c.id}`} className="text-fg hover:text-accent">{c.name}</Link> <span className="text-fg-3">{c.city}, {c.country}</span></td><td className="tnum">index {c.risk_index.toFixed(0)}</td><td className="tnum">OTIF {fmt.pct(c.otif_26w)}</td><td className="text-right tnum">{fmt.usd(c.expected_exposure)}</td></tr>
    ))}</tbody></table>
  )
  if (intent === 'pending') return (
    <table className="mt-3 w-full text-xs"><tbody>{r8.map((r) => (
      <tr key={r.id} className="border-t border-line-soft/60"><td className="py-1.5 text-fg">{r.title} <span className="font-mono text-fg-3">{r.sku_code}</span></td><td className="text-fg-3">{r.approver_role}</td><td className="text-right tnum text-low">{fmt.usd(r.net_benefit)}</td></tr>
    ))}</tbody></table>
  )
  if (intent === 'areas') return (
    <table className="mt-3 w-full text-xs"><tbody>{r8.map((r) => (
      <tr key={r.area} className="border-t border-line-soft/60"><td className="py-1.5 text-fg">{r.area}</td><td className="text-fg-3">{r.High} high · {r.Medium} medium</td><td className="text-right tnum">{fmt.usd(r.exposure)}</td></tr>
    ))}</tbody></table>
  )
  return null
}

function Assistant() {
  const sug = useApiQuery('/api/dashboard/ask/suggestions', { staleTime: Infinity })
  const [msgs, setMsgs] = useState([])
  const [q, setQ] = useState('')
  const end = useRef(null)
  const ask = useApiMutation((question) => api('/api/dashboard/ask', { method: 'POST', body: { question } }), {
    onSuccess: (a) => setMsgs((m) => [...m, { role: 'a', a }]),
    onError: (e) => setMsgs((m) => [...m, { role: 'e', e }]),
  })
  const send = (text) => { const t = (text ?? q).trim(); if (t.length < 2 || ask.isPending) return; setMsgs((m) => [...m, { role: 'q', text: t }]); setQ(''); ask.mutate(t) }
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [msgs, ask.isPending])
  const suggestions = sug.data?.suggestions || []
  return (
    <Panel title="Ask the portfolio" icon={MessageSquare} subtitle="Answers are computed from application data by a rule-based query router, with sources and calculations. No free-form generation." className="flex flex-col" bodyClass="flex flex-1 flex-col p-5 pt-4">
      <div className="min-h-[280px] flex-1 space-y-4 overflow-y-auto pr-1 xl:max-h-[520px]">
        {msgs.length === 0 && (
          <div className="flex flex-col items-start gap-2">
            <div className="text-sm text-fg-2">Try one of these:</div>
            {suggestions.map((s) => <button key={s} onClick={() => send(s)} className="rounded-xl border border-line-soft px-3 py-2 text-left text-sm text-fg-2 transition hover:border-accent/40 hover:text-fg">{s}</button>)}
          </div>
        )}
        {msgs.map((m, i) => m.role === 'q' ? (
          <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-accent/15 px-4 py-2.5 text-sm text-fg">{m.text}</motion.div>
        ) : m.role === 'e' ? (
          <ErrorState key={i} error={m.e} compact />
        ) : (
          <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="max-w-[95%] rounded-2xl rounded-bl-md border border-line-soft bg-ink-950/50 px-4 py-3">
            <div className="text-sm leading-relaxed text-fg">{m.a.answer}</div>
            <AnswerRows intent={m.a.intent} rows={m.a.rows} />
            {m.a.calculation && <details className="mt-3 text-xs"><summary className="cursor-pointer text-fg-3 hover:text-fg-2">How this was calculated</summary><p className="mt-1.5 leading-relaxed text-fg-2">{m.a.calculation}</p></details>}
            {(m.a.sources?.length > 0 || m.a.links?.length > 0) && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line-soft pt-2.5 text-[11px]">
                {m.a.sources.map((s) => <Chip key={s} tone="slate"><Database size={10} /><span className="font-mono">{s}</span></Chip>)}
                {m.a.links.map((l) => <Link key={l.to} to={l.to} className="chip border-accent/30 text-accent hover:bg-accent/10">{l.label}<ArrowRight size={10} /></Link>)}
              </div>
            )}
            {m.a.intent === 'unsupported' && <div className="mt-2 flex flex-wrap gap-1.5">{m.a.suggestions.slice(0, 4).map((s) => <button key={s} className="chip border-line text-fg-2 hover:text-fg" onClick={() => send(s)}>{s}</button>)}</div>}
          </motion.div>
        ))}
        {ask.isPending && <div className="flex items-center gap-2 text-xs text-fg-3"><Loader2 size={13} className="animate-spin text-accent" />Querying portfolio data…</div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send() }} className="mt-4 flex gap-2">
        <input className="input flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about exposure, stock-outs, manufacturers, a SKU code (SG-10051) or a site (CMO Xi)…" maxLength={300} aria-label="Question" />
        <button className="btn-primary" disabled={q.trim().length < 2 || ask.isPending} aria-label="Send"><Send size={15} /></button>
      </form>
    </Panel>
  )
}

export default function Intelligence() {
  const recs = useApiQuery('/api/recommendations?status=pending')
  const top = useMemo(() => (recs.data?.items || []).slice(0, 5), [recs.data])
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="AI intelligence" title="AI Intelligence Workspace" subtitle="How SupplyGuard turns raw supply records into ranked, human-approved decisions, and a grounded way to question the portfolio." />
      <Workflow />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Assistant />
        <Panel title="Recommendations generated" icon={Scale} subtitle="Top pending actions by net benefit · human approval checkpoint" actions={<Link to="/approvals" className="btn-subtle px-2 py-1 text-xs">Open queue<ArrowRight size={13} /></Link>}>
          {recs.isLoading ? <Skeleton className="h-60" /> : top.length === 0 ? <div className="text-sm text-fg-3">No pending recommendations.</div> : (
            <div className="space-y-2.5">
              {top.map((r, i) => (
                <Link key={r.id} to={`/approvals?id=${r.id}`} className="flex items-start gap-3 rounded-xl border border-line-soft p-3 transition hover:border-accent/40">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-accent/10 text-xs font-semibold text-accent tnum">{i + 1}</span>
                  <div className="min-w-0 flex-1"><div className="text-sm text-fg">{r.title}</div><div className="mt-0.5 text-xs text-fg-3"><span className="font-mono">{r.sku_code}</span> · approver {r.approver_role} · cost {fmt.usd(r.est_cost)}</div></div>
                  <div className="text-right text-xs"><div className="tnum text-low">+{fmt.usd(r.net_benefit)}</div><div className="text-fg-3">net</div></div>
                </Link>
              ))}
              <div className="flex items-center gap-2 rounded-xl border border-med/25 bg-med/[0.05] p-3 text-xs text-fg-2"><UserCheck size={15} className="shrink-0 text-med" />Human approval checkpoint: each action needs an e-signature from its approver role before it counts as a decision.</div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}

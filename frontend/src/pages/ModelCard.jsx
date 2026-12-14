import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend as RLegend } from 'recharts'
import { RefreshCw, Loader2, Gauge, Target, Grid2x2, BarChart3, TrendingUp, History, ShieldCheck, Database } from 'lucide-react'
import { api, session } from '../api'
import { useApiMutation, useApiQuery } from '../lib/query'
import { toast } from '../lib/store'
import { fmt, utc } from '../lib/format'
import { AX, ChartTooltip, Chip, ErrorState, InfoTip, PageHeader, Panel, SkeletonPanel } from '../components/ui'

const METRICS = [
  ['accuracy', 'Accuracy', 'Share of all test rows classified correctly at the threshold. Inflated by class imbalance; read with precision/recall.'],
  ['precision', 'Precision', 'Of SKUs flagged, the share that actually stocked out.'],
  ['recall', 'Recall', 'Of actual stock-outs, the share the model flagged.'],
  ['f1', 'F1 score', 'Harmonic mean of precision and recall.'],
  ['roc_auc', 'ROC AUC', 'Ranking quality across all thresholds (0.5 = random).'],
  ['pr_auc', 'PR AUC', 'Average precision; more informative than ROC AUC for rare events.'],
  ['brier', 'Brier score', 'Mean squared error of probabilities (lower is better).'],
]

function Unavailable({ what }) {
  return <span className="text-xs text-fg-3" title={`${what} not produced by the current model run. Retrain (admin) to compute it.`}>Unavailable</span>
}

export default function ModelCard() {
  const { data, error, isLoading, refetch } = useApiQuery('/api/models')
  const role = session.get()?.user?.role
  const retrain = useApiMutation(() => api('/api/models/retrain', { method: 'POST' }), {
    invalidate: ['/api/'],
    onSuccess: (r) => toast({ tone: 'success', title: 'Models retrained', body: `ROC AUC ${r.backorder.roc_auc.toFixed(3)} · forecast WAPE ${fmt.pct(r.forecast_wape.model, 1)} · ${r.scored} SKUs re-scored` }),
  })
  if (error) return <ErrorState error={error} onRetry={refetch} />
  if (isLoading || !data) return <div className="grid gap-5 lg:grid-cols-2"><SkeletonPanel rows={6} /><SkeletonPanel rows={6} /></div>
  const bo = data.active.backorder_risk?.metrics
  const fc = data.active.demand_forecast?.metrics
  if (!bo) return <ErrorState error={{ message: 'No active backorder model. Run the seed script.' }} />
  const m = bo.model
  const cm = m.confusion_matrix
  const rows = [['SupplyGuard (GBM, calibrated)', m, true], ['Logistic regression', bo.baseline_logistic], ['Planner rule: cover < 4 wks', bo.baseline_rule_wos_lt_4]]
  const cal = (bo.calibration || []).map((c) => ({ ...c, perfect: c.predicted }))
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="ML monitoring" title="Model Performance" subtitle="What the models predict, how they were validated on a temporal holdout, and how they compare with simple baselines. Only metrics produced by the training run are shown.">
        <Chip tone="accent">Version <span className="font-mono">{bo.version}</span></Chip>
        {role === 'admin' ? <button className="btn-primary" disabled={retrain.isPending} onClick={() => retrain.mutate()}>{retrain.isPending ? <><Loader2 size={15} className="animate-spin" />Retraining (≈30 s)…</> : <><RefreshCw size={15} />Retrain models</>}</button> : <Chip tone="slate">Retraining is admin-only</Chip>}
      </PageHeader>
      {retrain.error && <ErrorState error={retrain.error} compact />}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 2xl:grid-cols-7">
        {METRICS.map(([k, l, h]) => (
          <div key={k} className="panel p-4">
            <div className="flex items-center gap-1.5 label-xs">{l}<InfoTip label={h} /></div>
            <div className="mt-1.5 text-2xl font-semibold tnum">{m[k] == null ? <Unavailable what={l} /> : k === 'brier' ? m[k].toFixed(3) : fmt.pct(m[k], 1)}</div>
            {bo.baseline_rule_wos_lt_4?.[k] != null && <div className="mt-1 text-[11px] text-fg-3">Rule baseline: {k === 'brier' ? bo.baseline_rule_wos_lt_4[k].toFixed(3) : fmt.pct(bo.baseline_rule_wos_lt_4[k], 1)}</div>}
          </div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Panel title="Backorder-risk classifier" icon={Gauge} subtitle={bo.algorithm}>
          <dl className="grid grid-cols-[150px_1fr] gap-y-2 text-sm">
            <dt className="text-fg-3">Predicts</dt><dd>{bo.label}</dd>
            <dt className="text-fg-3">Evaluation</dt><dd>{bo.validation}</dd>
            <dt className="text-fg-3">Dataset</dt><dd className="tnum">{fmt.num(bo.n_train)} train · {fmt.num(bo.n_test)} test rows (SKU-weeks) · {fmt.pct(bo.positive_rate_test, 1)} positive</dd>
            <dt className="text-fg-3">Trained</dt><dd>{fmt.dt(utc(data.active.backorder_risk.trained_at))}</dd>
            <dt className="text-fg-3">Decision threshold</dt><dd className="tnum">{bo.threshold}</dd>
            <dt className="text-fg-3">Data fingerprint</dt><dd className="font-mono text-xs text-fg-2">{bo.data_fingerprint}</dd>
          </dl>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="border-b border-line-soft"><th className="py-2">Approach (same test set)</th><th className="text-right">ROC AUC</th><th className="text-right">PR AUC</th><th className="text-right">Precision</th><th className="text-right">Recall</th><th className="text-right">F1</th><th className="text-right">Brier ↓</th></tr></thead>
              <tbody>{rows.map(([n, x, main]) => (
                <tr key={n} className={`border-b border-line-soft/50 ${main ? 'font-semibold text-accent' : 'text-fg-2'}`}><td className="py-2">{n}</td>
                  {['roc_auc', 'pr_auc', 'precision', 'recall', 'f1', 'brier'].map((k) => <td key={k} className="text-right tnum">{x?.[k] == null ? '–' : x[k].toFixed(3)}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
          {bo.top20_weekly_capture && <p className="mt-3 text-xs leading-relaxed text-fg-3">If planners can review only 20 SKUs a week, the model’s list catches <b className="text-fg">{fmt.pct(bo.top20_weekly_capture.model)}</b> of real stock-outs vs {fmt.pct(bo.top20_weekly_capture.rule_wos_lt_4)} for the rule of thumb{bo.top20_weekly_capture.logistic != null && ` and ${fmt.pct(bo.top20_weekly_capture.logistic)} for logistic regression`}.</p>}
        </Panel>

        <Panel title="Confusion matrix" icon={Grid2x2} subtitle={`Test set at threshold ${bo.threshold}`}>
          {!cm ? <div className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-fg-3">Unavailable for this model run. Retrain (admin) to compute it.</div> : (
            <div>
              <div className="grid grid-cols-[90px_1fr_1fr] gap-2 text-center text-sm">
                <div /><div className="label-xs">Predicted: no stock-out</div><div className="label-xs">Predicted: stock-out</div>
                <div className="label-xs self-center text-right">Actual: no</div>
                <div className="rounded-2xl border border-low/30 bg-low/10 p-4"><div className="text-2xl font-semibold tnum text-low">{fmt.num(cm.tn)}</div><div className="text-[11px] text-fg-3">True negative</div></div>
                <div className="rounded-2xl border border-med/30 bg-med/10 p-4"><div className="text-2xl font-semibold tnum text-med">{fmt.num(cm.fp)}</div><div className="text-[11px] text-fg-3">False alarm</div></div>
                <div className="label-xs self-center text-right">Actual: yes</div>
                <div className="rounded-2xl border border-crit/30 bg-crit/10 p-4"><div className="text-2xl font-semibold tnum text-crit">{fmt.num(cm.fn)}</div><div className="text-[11px] text-fg-3">Missed stock-out</div></div>
                <div className="rounded-2xl border border-accent/40 bg-accent/10 p-4"><div className="text-2xl font-semibold tnum text-accent">{fmt.num(cm.tp)}</div><div className="text-[11px] text-fg-3">Caught stock-out</div></div>
              </div>
              <p className="mt-3 text-xs text-fg-3">Rows are SKU-weeks in the holdout period. Missed stock-outs are the costly error; the threshold can be lowered to trade false alarms for recall.</p>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Calibration" icon={Target} subtitle="Predicted probability vs observed stock-out rate (quantile bins). Diagonal = perfect.">
          <div className="h-72">
            <ResponsiveContainer>
              <LineChart data={cal} margin={{ left: -8, right: 12, top: 8 }}>
                <CartesianGrid />
                <XAxis dataKey="predicted" type="number" domain={[0, 1]} tick={AX} tickFormatter={(v) => fmt.pct(v)} tickLine={false} axisLine={false} />
                <YAxis domain={[0, 1]} tick={AX} tickFormatter={(v) => fmt.pct(v)} tickLine={false} axisLine={false} />
                <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke="#718C98" strokeDasharray="4 4" />
                <Tooltip content={<ChartTooltip formatter={(v) => fmt.pct(v, 1)} labelFormatter={(l) => `Predicted ${fmt.pct(l, 1)}`} />} />
                <Line dataKey="observed" name="Observed rate" stroke="#36F5C4" strokeWidth={2.4} dot={{ r: 4, fill: '#36F5C4', stroke: '#030D12', strokeWidth: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Global feature importance" icon={BarChart3} subtitle="Permutation importance: drop in ROC AUC when the feature is shuffled (test set)">
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={bo.feature_importance.slice(0, 10)} layout="vertical" margin={{ left: 4, right: 16 }} barCategoryGap={4}>
                <defs><linearGradient id="fig" x1="0" x2="1"><stop offset="0%" stopColor="#14D9B1" stopOpacity={0.4} /><stop offset="100%" stopColor="#36F5C4" /></linearGradient></defs>
                <XAxis type="number" domain={[0, 'auto']} allowDataOverflow tick={AX} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="label" width={200} tick={{ ...AX, fontSize: 10.5 }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.03)' }} content={<ChartTooltip formatter={(v) => v.toFixed(4)} />} />
                <Bar dataKey="importance" name="AUC drop" fill="url(#fig)" radius={[0, 5, 5, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Demand forecast" icon={TrendingUp} subtitle={fc?.algorithm}>
          {!fc ? <div className="text-sm text-fg-3">No active forecast model.</div> : (
            <>
              <div className="text-xs text-fg-2">Holdout: {fc.holdout}. Weighted absolute percentage error (lower is better).</div>
              <div className="mt-2 h-52">
                <ResponsiveContainer>
                  <BarChart data={[{ n: 'SupplyGuard (GBM)', v: fc.wape.model }, { n: '8-week moving avg', v: fc.wape.moving_avg_8w }, { n: 'Seasonal naive', v: fc.wape.seasonal_naive }]} margin={{ left: -8, top: 16 }} barCategoryGap="30%">
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="n" tick={AX} tickLine={false} axisLine={false} />
                    <YAxis tick={AX} tickFormatter={(v) => fmt.pct(v)} tickLine={false} axisLine={false} />
                    <Tooltip cursor={{ fill: 'rgba(255,255,255,0.03)' }} content={<ChartTooltip formatter={(v) => fmt.pct(v, 1)} />} />
                    <RLegend wrapperStyle={{ display: 'none' }} />
                    <Bar dataKey="v" name="WAPE" fill="#22D3EE" fillOpacity={0.8} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="text-xs leading-relaxed text-fg-3">Improvement vs moving average: {fc.improvement_vs_moving_avg_pct}%. Weekly generic demand is noisy, so forecast gains are modest; most value comes from the risk model and the inventory projection. 80% interval from holdout residual quantiles ({fmt.pct(fc.interval?.q10_rel)} / +{fmt.pct(fc.interval?.q90_rel)}).</p>
            </>
          )}
        </Panel>
        <Panel title="Governance & history" icon={History}>
          <ul className="space-y-2 text-xs leading-relaxed text-fg-2">
            {['Every training run is versioned with metrics and a data fingerprint; retraining is admin-only and audited.', 'Temporal validation with an 8-week purge gap prevents look-ahead leakage.', 'Any LLM only rephrases computed facts; it never produces numbers or decisions.', 'All actions require a role-appropriate e-signature; there are no automatic ERP writes.'].map((t) => <li key={t} className="flex gap-2"><ShieldCheck size={13} className="mt-0.5 shrink-0 text-accent" />{t}</li>)}
          </ul>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[420px] text-xs">
              <thead><tr className="border-b border-line-soft"><th className="py-2">Model</th><th>Version</th><th>Trained</th><th>Status</th></tr></thead>
              <tbody>{data.history.map((h) => <tr key={h.version + h.model} className="border-b border-line-soft/50"><td className="py-1.5 text-fg-2">{h.model}</td><td className="font-mono">{h.version}</td><td>{fmt.dt(utc(h.trained_at))}</td><td>{h.active ? <Chip tone="low">active</Chip> : <Chip tone="slate">retired</Chip>}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-fg-3"><Database size={12} />Training data: synthetic supply-network simulator (backend/app/data/generator.py).</div>
        </Panel>
      </div>
    </div>
  )
}

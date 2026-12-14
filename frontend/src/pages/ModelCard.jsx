import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine, Legend } from 'recharts'
import { RefreshCw } from 'lucide-react'
import { api, session } from '../api'
import { Card, ChartTooltip, ErrorBox, Loading, PageHeader, fmt, useApi } from '../components/ui'

const AX = { fontSize: 11, fill: '#666666' }

export default function ModelCard() {
  const { data, error, loading, reload } = useApi('/api/models')
  const [busy, setBusy] = useState(false)
  const role = session.get()?.user?.role
  if (loading && !data) return <Loading />
  if (error) return <ErrorBox error={error} />
  const bo = data.active.backorder_risk?.metrics
  const fc = data.active.demand_forecast?.metrics
  const rows = [['SupplyGuard model (GBM, calibrated)', bo.model], ['Logistic regression', bo.baseline_logistic], ['Planner rule: WoS < 4 weeks', bo.baseline_rule_wos_lt_4]]
  const retrain = async () => { setBusy(true); try { await api('/api/models/retrain', { method: 'POST' }); await reload() } finally { setBusy(false) } }
  return (
    <div className="space-y-5">
      <PageHeader title="Model performance & governance" subtitle="Model card: what the models predict, how they were validated, and how they compare with simple baselines.">
        {role === 'admin' && <button className="btn-primary" onClick={retrain} disabled={busy}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} />Retrain models</button>}
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Backorder-risk classifier" subtitle={`${bo.algorithm} · version ${bo.version}`}>
          <dl className="grid grid-cols-[150px_1fr] gap-y-1 text-sm">
            <dt className="text-slate-500">Predicts</dt><dd>{bo.label}</dd>
            <dt className="text-slate-500">Validation</dt><dd>{bo.validation}</dd>
            <dt className="text-slate-500">Rows</dt><dd>{fmt.num(bo.n_train)} train · {fmt.num(bo.n_test)} test · {fmt.pct(bo.positive_rate_test, 1)} positive</dd>
            <dt className="text-slate-500">Data fingerprint</dt><dd className="font-mono text-xs">{bo.data_fingerprint}</dd>
          </dl>
          <table className="mt-4 w-full text-sm">
            <thead><tr><th className="pb-2">Approach (same test set)</th><th className="text-right">ROC-AUC</th><th className="text-right">PR-AUC</th><th className="text-right">Precision</th><th className="text-right">Recall</th><th className="text-right">Brier ↓</th></tr></thead>
            <tbody>{rows.map(([n, m], i) => (<tr key={n} className={`border-t border-slate-100 ${i === 0 ? 'font-semibold' : ''}`}><td className="py-1.5">{n}</td>
              {['roc_auc', 'pr_auc', 'precision', 'recall', 'brier'].map((k) => <td key={k} className="text-right tnum">{m[k].toFixed(3)}</td>)}</tr>))}</tbody>
          </table>
          <p className="mt-3 text-xs text-slate-500">If planners can review only 20 SKUs a week, the model's list catches {fmt.pct(bo.top20_weekly_capture.model)} of real stock-outs vs {fmt.pct(bo.top20_weekly_capture.rule_wos_lt_4)} for the rule of thumb. Precision/recall at threshold {bo.threshold}.</p>
        </Card>
        <Card title="Calibration" subtitle="When the model says 40%, about 40% of those SKUs should stock out. Diagonal = perfect.">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={bo.calibration} margin={{ left: -10, right: 10 }}>
              <CartesianGrid stroke="#e7e7e7" />
              <XAxis dataKey="predicted" type="number" domain={[0, 1]} tick={AX} tickFormatter={(v) => fmt.pct(v)} />
              <YAxis domain={[0, 1]} tick={AX} tickFormatter={(v) => fmt.pct(v)} />
              <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 1, y: 1 }]} stroke="#c2c2c2" strokeDasharray="4 4" />
              <Tooltip content={<ChartTooltip formatter={(v) => fmt.pct(v, 1)} labelFormatter={(l) => `Predicted ${fmt.pct(l, 1)}`} />} />
              <Line dataKey="observed" name="Observed rate" stroke="#257de0" strokeWidth={2} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Global feature importance" subtitle="Permutation importance (drop in ROC-AUC when the feature is shuffled), test set">
          <ResponsiveContainer width="100%" height={340}>
            <BarChart data={bo.feature_importance.slice(0, 12)} layout="vertical" margin={{ left: 10, right: 16 }} barCategoryGap={3}>
              <XAxis type="number" domain={[0, 'auto']} allowDataOverflow tick={AX} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="label" width={210} tick={{ ...AX, fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: '#f1f5f9' }} content={<ChartTooltip formatter={(v) => v.toFixed(4)} />} />
              <Bar dataKey="importance" name="AUC drop" fill="#257de0" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Demand forecast" subtitle={fc.algorithm}>
          <p className="text-sm text-slate-600">Holdout: {fc.holdout}. Weighted absolute percentage error (lower is better):</p>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={[{ n: 'SupplyGuard (GBM)', v: fc.wape.model }, { n: '8-week moving avg', v: fc.wape.moving_avg_8w }, { n: 'Seasonal naive', v: fc.wape.seasonal_naive }]} margin={{ left: -10 }} barCategoryGap={30}>
              <CartesianGrid stroke="#e7e7e7" vertical={false} />
              <XAxis dataKey="n" tick={AX} tickLine={false} />
              <YAxis tick={AX} tickFormatter={(v) => fmt.pct(v)} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: '#f1f5f9' }} content={<ChartTooltip formatter={(v) => fmt.pct(v, 1)} />} />
              <Bar dataKey="v" name="WAPE" fill="#00b894" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          <p className="text-xs text-slate-500">Improvement vs moving average: {fc.improvement_vs_moving_avg_pct}%. Honest note: weekly generic demand is noisy, so forecast gains are modest; most of the value comes from the risk model and projection, not the forecast.</p>
          <h3 className="mt-4 text-sm font-semibold">Governance controls</h3>
          <ul className="mt-1 list-disc pl-5 text-xs text-slate-600">
            <li>Every training run is versioned with metrics and a data fingerprint; retraining is admin-only and audited.</li>
            <li>Temporal validation with a purge gap prevents look-ahead leakage.</li>
            <li>The LLM never produces numbers or decisions; it only rephrases computed facts.</li>
            <li>All actions require role-appropriate e-signature; no automatic ERP writes.</li>
          </ul>
        </Card>
      </div>
      <Card title="Training history"><table className="w-full text-sm"><thead><tr><th>Model</th><th>Version</th><th>Trained</th><th>Status</th></tr></thead>
        <tbody>{data.history.map((h) => <tr key={h.version + h.model} className="border-t border-slate-100"><td className="py-1">{h.model}</td><td className="font-mono text-xs">{h.version}</td><td>{fmt.dt(h.trained_at + 'Z')}</td><td>{h.active ? 'active' : 'retired'}</td></tr>)}</tbody></table></Card>
    </div>
  )
}

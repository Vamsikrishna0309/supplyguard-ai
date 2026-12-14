import { AlertTriangle, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react'
import { useEffect, useState, useCallback } from 'react'
import { api } from '../api'

export const fmt = {
  usd: (v) => v == null ? '–' : Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e3 ? `$${(v / 1e3).toFixed(1)}K` : `$${Math.round(v)}`,
  usdFull: (v) => v == null ? '–' : `$${Math.round(v).toLocaleString()}`,
  pct: (v, d = 0) => v == null ? '–' : `${(v * 100).toFixed(d)}%`,
  num: (v, d = 0) => v == null ? '–' : Number(v).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }),
  week: (w) => w == null ? 'None' : `Wk ${w + 1}`,
  date: (s) => s ? new Date(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '–',
  dt: (s) => s ? new Date(s).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–',
}

// Status colors always ship with an icon + text label (never color alone).
const BAND = {
  High: { cls: 'bg-red-50 text-red-800 ring-red-200', dot: 'bg-critical', Icon: AlertTriangle },
  Medium: { cls: 'bg-orange-50 text-orange-800 ring-orange-200', dot: 'bg-serious', Icon: AlertCircle },
  Low: { cls: 'bg-green-50 text-green-800 ring-green-200', dot: 'bg-good', Icon: CheckCircle2 },
}
export function RiskBadge({ band, prob }) {
  const b = BAND[band] || BAND.Low
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${b.cls}`}>
      <b.Icon size={12} /> {band}{prob != null && <span className="tnum opacity-80">· {fmt.pct(prob)}</span>}
    </span>
  )
}

export function Pill({ children, tone = 'slate' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700', blue: 'bg-blue-50 text-blue-800', green: 'bg-green-50 text-green-800',
    red: 'bg-red-50 text-red-800', amber: 'bg-amber-50 text-amber-800', violet: 'bg-violet-50 text-violet-800',
  }
  return <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>
}

export function StatTile({ label, value, sub, delta, deltaGood, icon: Icon, accent }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
        <span>{label}</span>{Icon && <Icon size={16} className={accent || 'text-slate-400'} />}
      </div>
      <div className="mt-2 text-2xl font-semibold text-slate-900">{value}</div>
      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
        {delta != null && <span className={deltaGood ? 'text-green-700 font-medium' : 'text-red-700 font-medium'}>{delta}</span>}
        {sub}
      </div>
    </div>
  )
}

export function Card({ title, subtitle, action, children, className = '' }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  )
}

export function Loading({ label = 'Loading' }) {
  return <div className="flex items-center gap-2 p-8 text-sm text-slate-500"><Loader2 className="animate-spin" size={16} />{label}…</div>
}

export function ErrorBox({ error }) {
  if (!error) return null
  return <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{String(error.message || error)}</div>
}

export function useApi(path, deps = []) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const reload = useCallback(() => {
    setLoading(true)
    return api(path).then((d) => { setData(d); setError(null) }).catch(setError).finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps])
  useEffect(() => { reload() }, [reload])
  return { data, error, loading, reload, setData }
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  )
}

export function ChartTooltip({ active, payload, label, formatter = (v) => fmt.num(v), labelFormatter = (l) => l }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 font-medium text-slate-700">{labelFormatter(label)}</div>
      {payload.filter((p) => p.value != null).map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2 text-slate-600">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color || p.stroke || p.fill }} />
          <span>{p.name}</span><span className="ml-auto pl-3 font-medium text-slate-900 tnum">{formatter(p.value, p.dataKey)}</span>
        </div>
      ))}
    </div>
  )
}

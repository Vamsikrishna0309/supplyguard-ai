// Number / date formatting used across the app. Financial values use tabular figures in the UI.
type N = number | null | undefined

const isNum = (v: N): v is number => v !== null && v !== undefined && !Number.isNaN(v)

export const fmt = {
  usd: (v: N): string => {
    if (!isNum(v)) return '–'
    const a = Math.abs(v)
    const s = v < 0 ? '-' : ''
    if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(2)}B`
    if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(2)}M`
    if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(1)}K`
    return `${s}$${Math.round(a)}`
  },
  usdFull: (v: N): string => (isNum(v) ? `${v < 0 ? '-' : ''}$${Math.round(Math.abs(v)).toLocaleString('en-US')}` : '–'),
  pct: (v: N, d = 0): string => (isNum(v) ? `${(v * 100).toFixed(d)}%` : '–'),
  pctRaw: (v: N, d = 1): string => (isNum(v) ? `${v.toFixed(d)}%` : '–'),
  num: (v: N, d = 0): string =>
    isNum(v) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }) : '–',
  compact: (v: N): string => (isNum(v) ? Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v) : '–'),
  week: (w: N): string => (isNum(w) ? `Wk ${w + 1}` : 'None'),
  date: (s?: string | null): string =>
    s ? new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '–',
  shortDate: (s?: string | null): string => (s ? new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '–'),
  dt: (s?: string | null): string =>
    s ? new Date(s).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '–',
}

/** Backend timestamps without a zone are UTC. */
export const utc = (s?: string | null): string | null => (s ? (/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s}Z`) : null)

export const RISK_COLORS = { High: '#FF6B72', Medium: '#FFB547', Low: '#34D399' } as const
export type Band = keyof typeof RISK_COLORS
export const riskColor = (band?: string | null): string => RISK_COLORS[(band ?? 'Low') as Band] ?? RISK_COLORS.Low

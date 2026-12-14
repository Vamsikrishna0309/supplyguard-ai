import { useEffect, useId, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, AlertCircle, CheckCircle2, CloudOff, Inbox, Lock, RefreshCw, X, Info } from 'lucide-react'
import { fmt, riskColor } from '../lib/format'
import { useReducedMotion, useToasts } from '../lib/store'

export { fmt }

/* ---------- layout primitives ---------- */

export function Panel({ title, icon: Icon, subtitle, actions, children, className = '', bodyClass = 'p-5', hover = false, id }) {
  return (
    <section id={id} className={`panel ${hover ? 'panel-hover' : ''} ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
          <div className="flex min-w-0 items-center gap-3">
            {Icon && (
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-line bg-accent/[0.07] text-accent">
                <Icon size={17} strokeWidth={1.8} />
              </span>
            )}
            <div className="min-w-0">
              <h2 className="truncate text-[15px] font-semibold tracking-tight text-fg">{title}</h2>
              {subtitle && <p className="mt-0.5 text-xs text-fg-3">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  )
}

export function PageHeader({ eyebrow, title, subtitle, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="label-xs mb-1.5 text-accent/80">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-fg-2">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

export function Stat({ label, value, sub, tone, className = '' }) {
  const color = tone === 'crit' ? 'text-crit' : tone === 'med' ? 'text-med' : tone === 'low' ? 'text-low' : tone === 'accent' ? 'text-accent' : 'text-fg'
  return (
    <div className={`rounded-2xl border border-line-soft bg-ink-950/40 p-4 ${className}`}>
      <div className="label-xs">{label}</div>
      <div className={`mt-1.5 text-xl font-semibold tracking-tight tnum ${color}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-fg-3">{sub}</div>}
    </div>
  )
}

/* ---------- badges ---------- */

const BAND_ICON = { High: AlertTriangle, Medium: AlertCircle, Low: CheckCircle2 }
export function RiskBadge({ band, prob, size = 'sm' }) {
  const Icon = BAND_ICON[band] || CheckCircle2
  const c = riskColor(band)
  return (
    <span className="chip" style={{ color: c, borderColor: `${c}55`, background: `${c}14`, fontSize: size === 'xs' ? 11 : undefined }}>
      <Icon size={12} strokeWidth={2} /> {band}
      {prob != null && <span className="tnum opacity-80">· {fmt.pct(prob)}</span>}
    </span>
  )
}

const TONES = {
  accent: 'text-accent border-accent/30 bg-accent/10',
  cyan: 'text-cyan border-cyan/30 bg-cyan/10',
  crit: 'text-crit border-crit/35 bg-crit/10',
  med: 'text-med border-med/35 bg-med/10',
  low: 'text-low border-low/35 bg-low/10',
  slate: 'text-fg-2 border-white/10 bg-white/[0.04]',
  violet: 'text-[#C4B5FD] border-[#C4B5FD]/30 bg-[#C4B5FD]/10',
}
export function Chip({ tone = 'slate', children, className = '', title }) {
  return <span title={title} className={`chip ${TONES[tone]} ${className}`}>{children}</span>
}

export function Kbd({ children }) {
  return <kbd className="rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-fg-2">{children}</kbd>
}

/* ---------- tooltip ---------- */

export function Tip({ label, children, side = 'top', className = '' }) {
  const [open, setOpen] = useState(false)
  const [align, setAlign] = useState('center')
  const ref = useRef(null)
  const show = () => {
    const r = ref.current?.getBoundingClientRect()
    if (r) setAlign(r.left + r.width / 2 + 140 > window.innerWidth ? 'end' : r.left + r.width / 2 < 140 ? 'start' : 'center')
    setOpen(true)
  }
  const horiz = { center: 'left-1/2 -translate-x-1/2', end: 'right-0', start: 'left-0' }[align]
  const pos = { top: `bottom-full mb-2 ${horiz}`, right: 'left-full top-1/2 ml-3 -translate-y-1/2', bottom: `top-full mt-2 ${horiz}`, left: 'right-full top-1/2 mr-3 -translate-y-1/2' }[side]
  return (
    <span ref={ref} className={`relative inline-flex ${className}`} onMouseEnter={show} onMouseLeave={() => setOpen(false)} onFocus={show} onBlur={() => setOpen(false)}>
      {children}
      {open && (
        <span role="tooltip" className={`pointer-events-none absolute z-50 w-max max-w-64 rounded-lg border border-line bg-ink-900/95 px-2.5 py-1.5 text-xs font-normal normal-case tracking-normal text-fg-2 shadow-xl backdrop-blur tip-in ${pos}`}>
          {label}
        </span>
      )}
    </span>
  )
}

export function InfoTip({ label }) {
  return <Tip label={label}><Info size={13} className="text-fg-3 hover:text-fg-2" aria-label={typeof label === 'string' ? label : 'More information'} tabIndex={0} /></Tip>
}

/* ---------- states ---------- */

export function Skeleton({ className = 'h-4 w-full' }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />
}

export function SkeletonPanel({ rows = 4, className = '' }) {
  return (
    <div className={`panel p-5 ${className}`} aria-busy="true" aria-label="Loading">
      <Skeleton className="mb-4 h-5 w-40" />
      <div className="space-y-3">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-4" />)}</div>
    </div>
  )
}

export function EmptyState({ icon: Icon = Inbox, title, body, action, className = '' }) {
  return (
    <div className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-line px-6 py-12 text-center ${className}`}>
      <span className="grid h-12 w-12 place-items-center rounded-2xl border border-line bg-accent/[0.06] text-accent"><Icon size={20} /></span>
      <div className="mt-4 text-sm font-medium text-fg">{title}</div>
      {body && <p className="mt-1 max-w-sm text-xs leading-relaxed text-fg-3">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry, compact = false }) {
  if (!error) return null
  const offline = error.status === 0
  const denied = error.status === 403
  const Icon = offline ? CloudOff : denied ? Lock : AlertTriangle
  const title = offline ? 'Backend unavailable' : denied ? 'Not permitted for your role' : 'Something went wrong'
  if (compact) {
    return (
      <div role="alert" className="flex items-start gap-2 rounded-xl border border-crit/30 bg-crit/[0.07] px-3 py-2 text-sm text-[#FFC2C5]">
        <Icon size={15} className="mt-0.5 shrink-0" /><span>{String(error.message || error)}</span>
      </div>
    )
  }
  return (
    <div role="alert" className="flex flex-col items-center justify-center rounded-2xl border border-crit/25 bg-crit/[0.05] px-6 py-10 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl border border-crit/30 bg-crit/10 text-crit"><Icon size={20} /></span>
      <div className="mt-4 text-sm font-medium text-fg">{title}</div>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-fg-2">{String(error.message || error)}</p>
      {onRetry && !denied && <button className="btn-ghost mt-4" onClick={onRetry}><RefreshCw size={14} />Retry</button>}
    </div>
  )
}

/* ---------- animated values ---------- */

export function AnimatedNumber({ value, format = (v) => fmt.num(v), duration = 900, className = '' }) {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(reduced ? value : 0)
  const from = useRef(0)
  useEffect(() => {
    if (value == null || Number.isNaN(value)) return
    if (reduced) { setShown(value); from.current = value; return }
    let raf
    const start = performance.now()
    const a = from.current
    const tick = (t) => {
      const k = Math.min((t - start) / duration, 1)
      const e = 1 - Math.pow(1 - k, 3)
      setShown(a + (value - a) * e)
      if (k < 1) raf = requestAnimationFrame(tick)
      else from.current = value
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration, reduced])
  return <span className={`tnum ${className}`}>{value == null ? '–' : format(shown)}</span>
}

export function Sparkline({ data, color = '#36F5C4', height = 40, width = 120, className = '', label }) {
  const id = useId().replace(/:/g, '')
  if (!data || data.length < 2) return null
  const min = Math.min(...data)
  const max = Math.max(...data)
  const span = max - min || 1
  const pts = data.map((v, i) => [(i / (data.length - 1)) * width, height - 3 - ((v - min) / span) * (height - 8)])
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const last = pts[pts.length - 1]
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none" className={className} role="img" aria-label={label || 'trend'}>
      <defs>
        <linearGradient id={`sg${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${width},${height} L0,${height} Z`} fill={`url(#sg${id})`} />
      <path d={d} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" className="draw-line" style={{ '--len': 600 }} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="2.6" fill={color} />
    </svg>
  )
}

export function ProbBar({ value, band }) {
  const c = riskColor(band)
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full" style={{ width: `${Math.max(2, value * 100)}%`, background: `linear-gradient(90deg, ${c}88, ${c})` }} />
      </div>
      <span className="w-9 text-right text-xs tnum text-fg-2">{fmt.pct(value)}</span>
    </div>
  )
}

export function ValueBar({ value, max, color = '#36F5C4', label }) {
  return (
    <div className="flex items-center justify-end gap-2">
      <span className="text-sm tnum text-fg">{label ?? fmt.usd(value)}</span>
      <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-white/[0.06] sm:block">
        <div className="h-full rounded-full" style={{ width: `${max ? Math.max(3, (value / max) * 100) : 0}%`, background: color }} />
      </div>
    </div>
  )
}

/* ---------- overlays ---------- */

export function Drawer({ open, onClose, title, subtitle, children, width = 'max-w-xl', footer }) {
  useEffect(() => {
    if (!open) return
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div className="absolute inset-0 bg-ink-950/70 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside role="dialog" aria-modal="true" aria-label={title}
            className={`absolute right-0 top-0 flex h-full w-full ${width} flex-col border-l border-line bg-ink-900/95 shadow-2xl backdrop-blur-xl`}
            initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}>
            <header className="flex items-start justify-between gap-3 border-b border-line-soft px-6 py-5">
              <div className="min-w-0">
                <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
                {subtitle && <div className="mt-1 text-xs text-fg-3">{subtitle}</div>}
              </div>
              <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
            </header>
            <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
            {footer && <div className="border-t border-line-soft px-6 py-4">{footer}</div>}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}

export function Modal({ open, onClose, children, label, className = 'max-w-md' }) {
  useEffect(() => {
    if (!open) return
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60] grid place-items-center p-4">
          <motion.div className="absolute inset-0 bg-ink-950/75 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div role="dialog" aria-modal="true" aria-label={label} className={`panel relative w-full ${className} bg-ink-900/95 p-6`}
            initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.98 }} transition={{ duration: 0.2 }}>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

/* ---------- toasts ---------- */

export function Toaster() {
  const { toasts, dismiss } = useToasts()
  const icon = { success: CheckCircle2, error: AlertTriangle, info: Info }
  const color = { success: 'text-low', error: 'text-crit', info: 'text-cyan' }
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[80] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => {
          const I = icon[t.tone] || Info
          return (
            <motion.div key={t.id} layout initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 30 }}
              className="glass pointer-events-auto flex items-start gap-3 rounded-2xl px-4 py-3 shadow-2xl">
              <I size={17} className={`mt-0.5 shrink-0 ${color[t.tone]}`} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-fg">{t.title}</div>
                {t.body && <div className="mt-0.5 text-xs leading-relaxed text-fg-2">{t.body}</div>}
              </div>
              <button className="text-fg-3 hover:text-fg" onClick={() => dismiss(t.id)} aria-label="Dismiss"><X size={14} /></button>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}

/* ---------- controls ---------- */

export function Segmented({ options, value, onChange, size = 'sm', label }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl border border-line bg-ink-950/50 p-0.5">
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value
        const l = typeof o === 'string' ? o : o.label
        const I = typeof o === 'string' ? null : o.icon
        const active = v === value
        return (
          <button key={v} role="radio" aria-checked={active} onClick={() => onChange(v)}
            className={`relative flex items-center gap-1.5 rounded-[10px] px-3 ${size === 'sm' ? 'py-1.5 text-xs' : 'py-2 text-sm'} font-medium transition ${active ? 'text-ink-950' : 'text-fg-2 hover:text-fg'}`}>
            {active && <motion.span layoutId={`seg-${label}`} className="absolute inset-0 rounded-[10px] bg-accent" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
            <span className="relative flex items-center gap-1.5">{I && <I size={13} />}{l}</span>
          </button>
        )
      })}
    </div>
  )
}

export function Slider({ label, value, min, max, step = 1, onChange, format = (v) => v, hint }) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <label className="block">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs text-fg-2">{label}</span>
        <span className="text-sm font-semibold tnum text-accent">{format(value)}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))}
        className="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-full"
        style={{ background: `linear-gradient(90deg, #36F5C4 ${pct}%, rgba(148,174,184,0.15) ${pct}%)` }} />
      {hint && <div className="mt-1 text-[11px] text-fg-3">{hint}</div>}
    </label>
  )
}

/* ---------- charts ---------- */

export const AX = { fontSize: 11, fill: '#718C98' }
export const GRID = { stroke: 'rgba(148,174,184,0.08)', strokeDasharray: '0' }

export function ChartTooltip({ active, payload, label, formatter = (v) => fmt.num(v), labelFormatter = (l) => l }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-line bg-ink-900/95 px-3 py-2 text-xs shadow-2xl backdrop-blur">
      <div className="mb-1 font-medium text-fg">{labelFormatter(label, payload)}</div>
      {payload.filter((p) => p.value != null && p.name).map((p) => (
        <div key={`${p.dataKey}-${p.name}`} className="flex items-center gap-2 text-fg-2">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color || p.stroke || p.fill }} />
          <span>{p.name}</span><span className="ml-auto pl-4 font-medium tnum text-fg">{formatter(p.value, p.dataKey, p.payload)}</span>
        </div>
      ))}
    </div>
  )
}

export function Legend({ items }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-2">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className={`inline-block ${i.line ? 'h-0.5 w-4' : 'h-2 w-2 rounded-full'}`} style={{ background: i.color, borderTop: i.dashed ? `2px dashed ${i.color}` : undefined, height: i.dashed ? 0 : undefined }} />
          {i.label}
        </span>
      ))}
    </div>
  )
}

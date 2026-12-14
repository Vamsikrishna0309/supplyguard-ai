import { useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Bell, ClipboardCheck, Factory, PackageX, Activity, CheckCheck, ScrollText } from 'lucide-react'
import { useApiQuery } from '../lib/query'
import { usePrefs, useUi } from '../lib/store'
import { fmt, utc } from '../lib/format'

const AUDIT_TYPES = new Set(['RECOMMENDATION_APPROVED', 'RECOMMENDATION_REJECTED', 'MODEL_TRAINED', 'INVENTORY_UPLOADED', 'UPLOAD_REJECTED', 'RECOMMENDATIONS_GENERATED'])

/** Notifications are derived from live API data: nothing here is static. */
export function useNotifications() {
  const summary = useApiQuery('/api/dashboard/summary')
  const audit = useApiQuery('/api/audit?limit=60')
  return useMemo(() => {
    const out = []
    const k = summary.data?.kpis
    if (k) {
      if (k.pending_approvals > 0) out.push({ id: `pending-${k.pending_approvals}`, icon: ClipboardCheck, tone: 'med', title: `${k.pending_approvals} mitigation actions await approval`, body: 'Each requires a role-appropriate electronic signature.', to: '/approvals' })
      if (k.projected_stockouts_4w > 0) out.push({ id: `so4-${k.projected_stockouts_4w}`, icon: PackageX, tone: 'crit', title: `${k.projected_stockouts_4w} SKUs projected to stock out within 4 weeks`, body: `Expected-path projection · ${fmt.usd(k.expected_exposure_12w)} portfolio exposure`, to: '/risk?horizon=4' })
      const d = k.fill_rate_13w - k.fill_rate_prev_13w
      out.push({ id: `fr-${k.fill_rate_13w}`, icon: Activity, tone: d >= 0 ? 'low' : 'crit', title: `Fill rate ${fmt.pctRaw(k.fill_rate_13w)} (13 weeks)`, body: `${d >= 0 ? '+' : ''}${d.toFixed(1)} pts vs prior 13 weeks`, to: '/' })
    }
    for (const c of (summary.data?.cmo_risk || []).filter((c) => c.risk_level === 'High')) {
      out.push({ id: `cmo-${c.id}-${c.risk_index}`, icon: Factory, tone: 'crit', title: `${c.name} risk index ${c.risk_index.toFixed(0)} (High)`, body: `${c.city}, ${c.country} · OTIF ${fmt.pct(c.otif_26w)} · ${c.critical_events_26w} critical events (26w)`, to: `/cmos?id=${c.id}` })
    }
    for (const a of (audit.data?.items || []).filter((a) => AUDIT_TYPES.has(a.action)).slice(0, 6)) {
      out.push({ id: `audit-${a.id}`, icon: ScrollText, tone: 'slate', title: a.action.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()), body: `${a.username} · ${fmt.dt(utc(a.ts))}${a.details?.sku ? ` · ${a.details.sku}` : ''}`, to: '/audit' })
    }
    return out
  }, [summary.data, audit.data])
}

const TONE = { crit: 'text-crit bg-crit/10 border-crit/30', med: 'text-med bg-med/10 border-med/30', low: 'text-low bg-low/10 border-low/30', slate: 'text-fg-2 bg-white/5 border-white/10' }

export function NotificationBell() {
  const items = useNotifications()
  const { notificationsOpen: open, setNotifications } = useUi()
  const { readNotifications, markRead } = usePrefs()
  const nav = useNavigate()
  const ref = useRef(null)
  const unread = items.filter((i) => !readNotifications.includes(i.id)).length
  useEffect(() => {
    if (!open) return
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setNotifications(false) }
    const k = (e) => e.key === 'Escape' && setNotifications(false)
    document.addEventListener('mousedown', h)
    window.addEventListener('keydown', k)
    return () => { document.removeEventListener('mousedown', h); window.removeEventListener('keydown', k) }
  }, [open, setNotifications])
  return (
    <div className="relative" ref={ref}>
      <button className="icon-btn relative" onClick={() => setNotifications(!open)} aria-label={`Notifications (${unread} unread)`} aria-expanded={open}>
        <Bell size={18} />
        {unread > 0 && <span className="absolute right-1.5 top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-semibold text-ink-950 tnum">{unread}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }}
            className="glass absolute right-0 top-12 z-50 w-[min(400px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl shadow-2xl">
            <div className="flex items-center justify-between border-b border-line-soft px-4 py-3">
              <div className="text-sm font-semibold">Notifications</div>
              <button className="btn-subtle px-2 py-1 text-xs" onClick={() => markRead(items.map((i) => i.id))}><CheckCheck size={13} />Mark all read</button>
            </div>
            <div className="max-h-[420px] overflow-y-auto p-2">
              {items.length === 0 && <div className="px-3 py-8 text-center text-xs text-fg-3">No notifications.</div>}
              {items.map((n) => {
                const read = readNotifications.includes(n.id)
                return (
                  <button key={n.id} onClick={() => { markRead([n.id]); setNotifications(false); nav(n.to) }}
                    className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/[0.04]">
                    <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${TONE[n.tone]}`}><n.icon size={15} /></span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm ${read ? 'text-fg-2' : 'font-medium text-fg'}`}>{n.title}</span>
                      <span className="mt-0.5 block truncate text-xs text-fg-3">{n.body}</span>
                    </span>
                    {!read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="unread" />}
                  </button>
                )
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Search, Package, Factory, CornerDownLeft, Presentation, Maximize, LogOut, Download, Loader2 } from 'lucide-react'
import { NAV } from '../lib/nav'
import { useApiQuery } from '../lib/query'
import { useUi } from '../lib/store'
import { session, download } from '../api'
import { Kbd, RiskBadge } from './ui'

export function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.()
  else document.documentElement.requestFullscreen?.().catch(() => {})
}

export default function CommandPalette() {
  const { paletteOpen: open, setPalette } = useUi()
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [idx, setIdx] = useState(0)
  const nav = useNavigate()
  const inputRef = useRef(null)
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 180); return () => clearTimeout(t) }, [q])
  useEffect(() => { if (open) { setQ(''); setIdx(0); setTimeout(() => inputRef.current?.focus(), 30) } }, [open])
  const skus = useApiQuery(open && debounced.length >= 2 ? `/api/skus?search=${encodeURIComponent(debounced)}&limit=8` : null)
  const cmos = useApiQuery(open ? '/api/cmos' : null)

  const items = useMemo(() => {
    const ql = q.toLowerCase()
    const pages = NAV.filter((n) => !ql || n.label.toLowerCase().includes(ql)).map((n) => ({ key: n.to, group: 'Navigate', icon: n.icon, label: n.label, hint: n.keys, run: () => nav(n.to) }))
    const actions = [
      { key: 'demo', group: 'Actions', icon: Presentation, label: 'Launch Executive Demo', run: () => nav('/present') },
      { key: 'fs', group: 'Actions', icon: Maximize, label: 'Toggle fullscreen', run: toggleFullscreen },
      { key: 'pdf', group: 'Actions', icon: Download, label: 'Download executive PDF brief', run: () => download('/api/reports/executive.pdf', 'supply_risk_brief.pdf') },
      { key: 'out', group: 'Actions', icon: LogOut, label: 'Sign out', run: () => { session.clear(); nav('/login') } },
    ].filter((a) => !ql || a.label.toLowerCase().includes(ql))
    const cm = (cmos.data?.items || []).filter((c) => ql.length >= 2 && `${c.name} ${c.city} ${c.country}`.toLowerCase().includes(ql)).slice(0, 5)
      .map((c) => ({ key: `c${c.id}`, group: 'Manufacturers', icon: Factory, label: c.name, sub: `${c.city}, ${c.country} · index ${c.risk_index.toFixed(0)}`, band: c.risk_level, run: () => nav(`/cmos?id=${c.id}`) }))
    const sk = (skus.data?.items || []).map((s) => ({ key: `s${s.id}`, group: 'Products', icon: Package, label: s.name, sub: `${s.sku_code} · ${s.primary_cmo}`, band: s.risk_band, mono: true, run: () => nav(`/sku/${s.id}`) }))
    return [...sk, ...cm, ...pages, ...actions]
  }, [q, skus.data, cmos.data, nav])

  useEffect(() => { setIdx(0) }, [debounced])
  const choose = (it) => { setPalette(false); it.run() }
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(i + 1, items.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter' && items[idx]) { e.preventDefault(); choose(items[idx]) }
    else if (e.key === 'Escape') setPalette(false)
  }
  let lastGroup = null
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh]">
          <motion.div className="absolute inset-0 bg-ink-950/70 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPalette(false)} />
          <motion.div role="dialog" aria-modal="true" aria-label="Command palette" className="glass relative w-full max-w-xl overflow-hidden rounded-2xl shadow-[0_30px_80px_-20px_rgba(0,0,0,0.8)]"
            initial={{ opacity: 0, y: -10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.16 }}>
            <div className="flex items-center gap-3 border-b border-line-soft px-4">
              {skus.isFetching ? <Loader2 size={17} className="animate-spin text-accent" /> : <Search size={17} className="text-fg-3" />}
              <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search products, SKU codes, manufacturers, pages…"
                className="h-14 flex-1 bg-transparent text-[15px] text-fg placeholder:text-fg-3 focus:outline-none" aria-label="Search" />
              <Kbd>Esc</Kbd>
            </div>
            <div className="max-h-[52vh] overflow-y-auto p-2" role="listbox">
              {items.length === 0 && <div className="px-3 py-10 text-center text-sm text-fg-3">No matches for “{q}”.</div>}
              {items.map((it, i) => {
                const header = it.group !== lastGroup ? (lastGroup = it.group) : null
                return (
                  <div key={it.key}>
                    {header && <div className="label-xs px-3 pb-1 pt-3">{header}</div>}
                    <button role="option" aria-selected={i === idx} onMouseEnter={() => setIdx(i)} onClick={() => choose(it)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition ${i === idx ? 'bg-accent/10 text-fg' : 'text-fg-2'}`}>
                      <it.icon size={16} className={i === idx ? 'text-accent' : 'text-fg-3'} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{it.label}</span>
                        {it.sub && <span className={`block truncate text-xs text-fg-3 ${it.mono ? 'font-mono' : ''}`}>{it.sub}</span>}
                      </span>
                      {it.band && <RiskBadge band={it.band} size="xs" />}
                      {it.hint && <span className="hidden font-mono text-[10px] text-fg-3 sm:block">{it.hint}</span>}
                      {i === idx && <CornerDownLeft size={14} className="text-fg-3" />}
                    </button>
                  </div>
                )
              })}
            </div>
            <div className="flex items-center gap-4 border-t border-line-soft px-4 py-2 text-[11px] text-fg-3">
              <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> navigate</span>
              <span className="flex items-center gap-1"><Kbd>↵</Kbd> open</span>
              <span className="ml-auto">Type 2+ characters to search products</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

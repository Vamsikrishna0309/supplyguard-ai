import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { useQuery } from '@tanstack/react-query'
import { ChevronsLeft, ChevronsRight, Search, Maximize, Minimize, Presentation, LogOut, Settings as Cog, ChevronDown, Menu, X, FlaskConical } from 'lucide-react'
import { session } from '../api'
import { NAV, titleFor } from '../lib/nav'
import { ROLE_LABEL } from '../lib/query'
import { usePrefs, useReducedMotion, useUi } from '../lib/store'
import { LogoMark, Wordmark } from './Logo'
import { Kbd, Tip, Toaster } from './ui'
import CommandPalette, { toggleFullscreen } from './CommandPalette'
import { NotificationBell } from './Notifications'

function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: async () => {
      const t = performance.now()
      const r = await fetch('/health')
      if (!r.ok) throw new Error('down')
      return { ms: Math.round(performance.now() - t) }
    },
    refetchInterval: 20_000,
    retry: false,
  })
}

function Connection() {
  const h = useHealth()
  const ok = h.isSuccess && !h.isError
  const label = h.isLoading ? 'Connecting…' : ok ? `API online · ${h.data.ms} ms` : 'API offline'
  return (
    <Tip label={ok ? 'FastAPI backend reachable. Health is checked every 20 seconds.' : 'The backend is not responding. Data shown may be stale.'} side="bottom">
      <span className="hidden items-center gap-2 whitespace-nowrap rounded-full border border-line-soft bg-white/[0.02] px-2.5 py-1 text-xs text-fg-2 xl:flex" role="status">
        <span className="relative flex h-2 w-2">
          {ok && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-low opacity-60" />}
          <span className={`relative inline-flex h-2 w-2 rounded-full ${ok ? 'bg-low' : h.isLoading ? 'bg-med' : 'bg-crit'}`} />
        </span>
        {label}
      </span>
    </Tip>
  )
}

function ProfileMenu() {
  const s = session.get()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  const initials = (s?.user?.full_name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')
  return (
    <div className="relative" ref={ref}>
      <button className="flex items-center gap-2 rounded-xl border border-transparent py-1 pl-1 pr-2 transition hover:border-line hover:bg-white/[0.03]" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="User menu">
        <span className="grid h-8 w-8 place-items-center rounded-full border border-line bg-gradient-to-br from-accent/25 to-cyan/10 text-xs font-semibold text-accent">{initials}</span>
        <ChevronDown size={14} className="hidden text-fg-3 sm:block" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}
            className="glass absolute right-0 top-12 z-50 w-64 overflow-hidden rounded-2xl p-1.5 shadow-2xl">
            <div className="px-3 py-2.5">
              <div className="text-sm font-medium">{s?.user?.full_name}</div>
              <div className="text-xs text-fg-3">{ROLE_LABEL[s?.user?.role]} · <span className="font-mono">{s?.user?.username}</span></div>
            </div>
            <div className="my-1 h-px bg-line-soft" />
            <button className="btn-subtle w-full justify-start" onClick={() => { setOpen(false); nav('/settings') }}><Cog size={15} />Settings & permissions</button>
            <button className="btn-subtle w-full justify-start" onClick={() => { setOpen(false); nav('/present') }}><Presentation size={15} />Launch Executive Demo</button>
            <button className="btn-subtle w-full justify-start text-[#FFB3B6]" onClick={() => { session.clear(); nav('/login') }}><LogOut size={15} />Sign out</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function SideNav({ collapsed, onNavigate }) {
  let lastGroup = null
  return (
    <nav className="flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden px-3 pb-4" aria-label="Main">
      {NAV.map((n) => {
        const header = n.group !== lastGroup ? (lastGroup = n.group) : null
        const link = (
          <NavLink to={n.to} end={n.end} onClick={onNavigate}
            className={({ isActive }) => `group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition ${isActive ? 'text-fg' : 'text-fg-2 hover:bg-white/[0.035] hover:text-fg'}`}>
            {({ isActive }) => (
              <>
                {isActive && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-xl border border-accent/25 bg-gradient-to-r from-accent/[0.14] to-accent/[0.02]" transition={{ type: 'spring', stiffness: 420, damping: 38 }} />}
                {isActive && <motion.span layoutId="nav-bar" className="absolute -left-3 top-2 h-6 w-[3px] rounded-r-full bg-accent shadow-[0_0_12px_#36F5C4]" />}
                <n.icon size={18} strokeWidth={1.8} className={`relative shrink-0 ${isActive ? 'text-accent' : ''}`} />
                {!collapsed && <span className="relative truncate">{n.label}</span>}
              </>
            )}
          </NavLink>
        )
        return (
          <div key={n.to}>
            {header && (collapsed ? <div className="mx-3 my-3 h-px bg-line-soft" /> : <div className="label-xs px-3 pb-1.5 pt-4">{header}</div>)}
            {collapsed ? <Tip label={n.label} side="right" className="w-full">{link}</Tip> : link}
          </div>
        )
      })}
    </nav>
  )
}

function useShortcuts() {
  const nav = useNavigate()
  const { setPalette } = useUi()
  useEffect(() => {
    let g = 0
    const h = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(!useUi.getState().paletteOpen); return }
      const t = e.target
      if (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '/') { e.preventDefault(); setPalette(true); return }
      if (e.key === 'g') { g = Date.now(); return }
      if (Date.now() - g < 900) {
        const hit = NAV.find((n) => n.keys === `g ${e.key}`)
        if (hit) { e.preventDefault(); nav(hit.to) }
        g = 0
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [nav, setPalette])
}

export default function Layout() {
  const { sidebarCollapsed: collapsed, toggleSidebar } = usePrefs()
  const { setPalette, mobileNav, setMobileNav } = useUi()
  const loc = useLocation()
  const nav = useNavigate()
  const reduced = useReducedMotion()
  const [fs, setFs] = useState(!!document.fullscreenElement)
  useShortcuts()
  useEffect(() => { const h = () => setFs(!!document.fullscreenElement); document.addEventListener('fullscreenchange', h); return () => document.removeEventListener('fullscreenchange', h) }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  const title = titleFor(loc.pathname)

  return (
    <div className={`flex min-h-screen ${reduced ? 'reduce-motion' : ''}`}>
      {/* desktop sidebar */}
      <motion.aside animate={{ width: collapsed ? 76 : 252 }} transition={{ type: 'spring', stiffness: 400, damping: 40 }}
        className="sticky top-0 z-30 hidden h-screen shrink-0 flex-col border-r border-line-soft bg-ink-950/70 backdrop-blur-xl lg:flex">
        <div className={`flex h-16 items-center ${collapsed ? 'justify-center' : 'justify-between pl-5 pr-3'}`}>
          {collapsed ? <LogoMark size={30} /> : <Wordmark compact sub={false} />}
          {!collapsed && <button className="icon-btn" onClick={toggleSidebar} aria-label="Collapse sidebar"><ChevronsLeft size={17} /></button>}
        </div>
        {collapsed && <div className="flex justify-center pb-2"><Tip label="Expand sidebar" side="right"><button className="icon-btn" onClick={toggleSidebar} aria-label="Expand sidebar"><ChevronsRight size={17} /></button></Tip></div>}
        <SideNav collapsed={collapsed} />
        <div className={`border-t border-line-soft p-3 ${collapsed ? 'flex justify-center' : ''}`}>
          {collapsed ? (
            <Tip label="Launch Executive Demo" side="right"><button className="icon-btn text-accent" onClick={() => nav('/present')} aria-label="Launch Executive Demo"><Presentation size={18} /></button></Tip>
          ) : (
            <button className="btn-ghost w-full" onClick={() => nav('/present')}><Presentation size={16} className="text-accent" />Launch Executive Demo</button>
          )}
        </div>
      </motion.aside>

      {/* mobile nav */}
      <AnimatePresence>
        {mobileNav && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div className="absolute inset-0 bg-ink-950/70 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileNav(false)} />
            <motion.aside className="absolute left-0 top-0 flex h-full w-72 flex-col border-r border-line bg-ink-900" initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: 'spring', stiffness: 400, damping: 40 }}>
              <div className="flex h-16 items-center justify-between px-5"><Wordmark compact sub={false} /><button className="icon-btn" onClick={() => setMobileNav(false)} aria-label="Close menu"><X size={18} /></button></div>
              <SideNav collapsed={false} onNavigate={() => setMobileNav(false)} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line-soft bg-ink-950/75 px-4 backdrop-blur-xl sm:px-6">
          <button className="icon-btn lg:hidden" onClick={() => setMobileNav(true)} aria-label="Open menu"><Menu size={19} /></button>
          <div className="flex min-w-0 items-center gap-3">
            <span className="lg:hidden"><LogoMark size={26} /></span>
            <div className="hidden h-6 w-px bg-line md:block lg:hidden" />
            <div className="min-w-0">
              <div className="truncate text-[15px] font-semibold tracking-tight sm:text-base">{title}</div>
              <div className="hidden truncate text-[11px] text-fg-3 sm:block">Generics portfolio workspace · Pharmaceutical Supply Chain Intelligence</div>
            </div>
          </div>
          <div className="flex-1" />
          <button onClick={() => setPalette(true)} className="hidden h-9 w-[clamp(180px,22vw,320px)] items-center gap-2 rounded-xl border border-line bg-ink-900/60 px-3 text-sm text-fg-3 transition hover:border-accent/40 hover:text-fg-2 md:flex" aria-label="Search (Command K)">
            <Search size={15} /><span className="flex-1 text-left">Search products, sites…</span><Kbd>⌘K</Kbd>
          </button>
          <button className="icon-btn md:hidden" onClick={() => setPalette(true)} aria-label="Search"><Search size={18} /></button>
          <Tip label="All products, manufacturers, prices and volumes are synthetic." side="bottom">
            <span className="chip hidden border-accent/40 bg-accent/[0.06] text-accent sm:inline-flex"><FlaskConical size={12} />Synthetic demo</span>
          </Tip>
          <Connection />
          <Tip label="Executive presentation mode" side="bottom"><button className="icon-btn hidden sm:inline-grid" onClick={() => nav('/present')} aria-label="Launch Executive Demo"><Presentation size={18} /></button></Tip>
          <Tip label={fs ? 'Exit fullscreen' : 'Fullscreen'} side="bottom"><button className="icon-btn hidden sm:inline-grid" onClick={toggleFullscreen} aria-label="Toggle fullscreen">{fs ? <Minimize size={17} /> : <Maximize size={17} />}</button></Tip>
          <NotificationBell />
          <ProfileMenu />
        </header>

        <main className="min-w-0 flex-1 px-4 pb-10 pt-6 sm:px-6 2xl:px-8">
          <AnimatePresence mode="wait">
            <motion.div key={loc.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: reduced ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto w-full max-w-[1680px]">
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
        <footer className="border-t border-line-soft px-6 py-3 text-center text-[11px] text-fg-3">
          Independent prototype · all products, manufacturers (“CMO Alpha” …), prices and volumes are <span className="text-fg-2">synthetic</span> · decision support only, not a validated GxP system
        </footer>
      </div>
      <CommandPalette />
      <Toaster />
    </div>
  )
}

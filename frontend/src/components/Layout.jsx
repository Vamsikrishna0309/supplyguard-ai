import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { LayoutDashboard, ListFilter, Factory, FlaskConical, ClipboardCheck, ScrollText, BrainCircuit, Calculator, Upload, LogOut, ShieldCheck, Bot } from 'lucide-react'
import { session } from '../api'
import { useApi } from './ui'

const NAV = [
  { to: '/', label: 'Executive overview', icon: LayoutDashboard, end: true },
  { to: '/risk', label: 'SKU risk explorer', icon: ListFilter },
  { to: '/cmos', label: 'CMO network', icon: Factory },
  { to: '/scenarios', label: 'Scenario simulator', icon: FlaskConical },
  { to: '/approvals', label: 'Agent recommendations', icon: ClipboardCheck },
  { to: '/model', label: 'Model performance', icon: BrainCircuit },
  { to: '/roi', label: 'ROI calculator', icon: Calculator },
  { to: '/data', label: 'Data & reports', icon: Upload },
  { to: '/audit', label: 'Audit trail', icon: ScrollText },
]
const ROLE_LABEL = { admin: 'Director (admin)', planner: 'Supply planner', qa: 'Quality assurance', executive: 'Executive (read-only)' }

export default function Layout() {
  const s = session.get()
  const nav = useNavigate()
  const { data: sys } = useApi('/api/system')
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-navy-900 text-slate-300">
        <div className="flex items-center gap-2 px-5 py-5">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-series-3/20 text-series-3"><ShieldCheck size={18} /></div>
          <div>
            <div className="text-sm font-semibold text-white">SupplyGuard AI</div>
            <div className="text-[11px] text-slate-400">Supply continuity control tower</div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition ${isActive ? 'bg-white/10 text-white' : 'hover:bg-white/5 hover:text-white'}`}>
              <Icon size={16} />{label}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-2 border-t border-white/10 p-4 text-xs">
          <div className="flex items-center gap-1.5 text-slate-400"><Bot size={13} /> Narrative: <span className="text-slate-200">{sys?.llm || '…'}</span></div>
          <div className="text-slate-400">DB: <span className="text-slate-200">{sys?.database || '…'}</span></div>
          <div className="pt-2">
            <div className="font-medium text-white">{s?.user?.full_name}</div>
            <div className="text-slate-400">{ROLE_LABEL[s?.user?.role]}</div>
          </div>
          <button className="flex items-center gap-1.5 text-slate-400 hover:text-white" onClick={() => { session.clear(); nav('/login') }}>
            <LogOut size={13} /> Sign out
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        <div className="border-b border-amber-200 bg-amber-50 px-6 py-1.5 text-xs text-amber-900">
          Demonstration build · all products, CMOs, prices and volumes are <b>synthetic</b> (generated) · decision support only, not a validated GxP system
        </div>
        <div className="mx-auto max-w-[1400px] p-6"><Outlet /></div>
      </main>
    </div>
  )
}

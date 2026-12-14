import { Check, Minus, User, Shield, SlidersHorizontal, Server, Keyboard, FlaskConical } from 'lucide-react'
import { session } from '../api'
import { useApiQuery, ROLE_LABEL } from '../lib/query'
import { usePrefs } from '../lib/store'
import { NAV } from '../lib/nav'
import { Chip, Kbd, PageHeader, Panel, Segmented, Skeleton } from '../components/ui'

const PERMS = [
  ['View dashboards, risk, scenarios, ROI, reports', ['admin', 'planner', 'qa', 'executive']],
  ['Run scenarios', ['admin', 'planner', 'qa', 'executive']],
  ['Re-score portfolio & re-run mitigation engine', ['admin', 'planner']],
  ['Upload inventory snapshot', ['admin', 'planner']],
  ['Approve / reject supply actions (expedite, alternate CMO, allocation)', ['admin', 'planner']],
  ['Approve / reject QA prioritisation', ['admin', 'qa']],
  ['Approve actions with cost ≥ $25K', ['admin']],
  ['Retrain models', ['admin']],
  ['View audit trail', ['admin', 'planner', 'qa', 'executive']],
]
const ROLES = ['admin', 'planner', 'qa', 'executive']

export default function Settings() {
  const u = session.get()?.user
  const sys = useApiQuery('/api/system')
  const p = usePrefs()
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Workspace" title="Settings" subtitle="Your profile, role permissions enforced by the API, display preferences and system configuration." />
      <div className="grid gap-5 xl:grid-cols-3">
        <Panel title="Profile" icon={User}>
          <div className="flex items-center gap-4">
            <span className="grid h-14 w-14 place-items-center rounded-2xl border border-line bg-gradient-to-br from-accent/25 to-cyan/10 text-lg font-semibold text-accent">{(u?.full_name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
            <div><div className="font-semibold">{u?.full_name}</div><div className="text-sm text-fg-2">{ROLE_LABEL[u?.role]}</div><div className="font-mono text-xs text-fg-3">{u?.username}</div></div>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-fg-3">Demo accounts use local password hashing (PBKDF2) and JWT sessions. In production this would be replaced by SSO (OIDC) with roles mapped from directory groups.</p>
        </Panel>
        <Panel title="Display preferences" icon={SlidersHorizontal} subtitle="Stored in this browser only">
          <div className="space-y-5">
            <div><div className="mb-2 text-xs text-fg-2">Motion</div><Segmented label="motion" value={p.motion} onChange={p.setMotion} options={[{ value: 'system', label: 'System' }, { value: 'reduced', label: 'Reduced' }, { value: 'full', label: 'Full' }]} /><div className="mt-1.5 text-[11px] text-fg-3">“System” follows your OS reduce-motion setting.</div></div>
            <div><div className="mb-2 text-xs text-fg-2">Globe auto-rotation</div><Segmented label="rotate" value={p.autoRotate ? 'on' : 'off'} onChange={(v) => p.setAutoRotate(v === 'on')} options={[{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} /></div>
            <div><div className="mb-2 text-xs text-fg-2">Sidebar</div><Segmented label="sidebar" value={p.sidebarCollapsed ? 'collapsed' : 'expanded'} onChange={(v) => (v === 'collapsed') !== p.sidebarCollapsed && p.toggleSidebar()} options={[{ value: 'expanded', label: 'Expanded' }, { value: 'collapsed', label: 'Collapsed' }]} /></div>
          </div>
        </Panel>
        <Panel title="System" icon={Server}>
          {!sys.data ? <Skeleton className="h-40" /> : (
            <dl className="grid grid-cols-[140px_1fr] gap-y-2 text-sm">
              <dt className="text-fg-3">Database</dt><dd className="font-mono text-xs">{sys.data.database}</dd>
              <dt className="text-fg-3">Narrative engine</dt><dd className="font-mono text-xs">{sys.data.llm}</dd>
              <dt className="text-fg-3">Risk horizon</dt><dd>{sys.data.horizon_weeks} weeks</dd>
              <dt className="text-fg-3">Projection</dt><dd>{sys.data.forecast_weeks} weeks</dd>
              <dt className="text-fg-3">Risk bands</dt><dd>High ≥ {sys.data.thresholds.high * 100}% · Medium ≥ {sys.data.thresholds.medium * 100}%</dd>
              <dt className="text-fg-3">Data</dt><dd className="flex items-start gap-1.5 text-xs text-fg-2"><FlaskConical size={13} className="mt-0.5 shrink-0 text-accent" />{sys.data.data_notice}</dd>
            </dl>
          )}
        </Panel>
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Role permissions" icon={Shield} subtitle="Enforced server-side on every endpoint; the UI only mirrors them" bodyClass="px-2 pb-3 pt-2 sm:px-3">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead><tr className="border-b border-line-soft"><th className="px-3 py-2">Capability</th>{ROLES.map((r) => <th key={r} className={`text-center ${r === u?.role ? 'text-accent' : ''}`}>{r}</th>)}</tr></thead>
              <tbody>{PERMS.map(([cap, rs]) => (
                <tr key={cap} className="border-b border-line-soft/50"><td className="px-3 py-2 text-fg-2">{cap}</td>
                  {ROLES.map((r) => <td key={r} className={`text-center ${r === u?.role ? 'bg-accent/[0.04]' : ''}`}>{rs.includes(r) ? <Check size={15} className="inline text-low" /> : <Minus size={15} className="inline text-fg-3/50" />}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Keyboard shortcuts" icon={Keyboard}>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between"><span className="text-fg-2">Command palette / search</span><span className="flex gap-1"><Kbd>⌘</Kbd><Kbd>K</Kbd> <span className="text-fg-3">or</span> <Kbd>/</Kbd></span></div>
            {NAV.filter((n) => n.keys).map((n) => <div key={n.to} className="flex items-center justify-between"><span className="text-fg-2">{n.label}</span><span className="flex gap-1">{n.keys.split(' ').map((k) => <Kbd key={k}>{k}</Kbd>)}</span></div>)}
            <div className="flex items-center justify-between border-t border-line-soft pt-2"><span className="text-fg-2">Presentation: next / previous</span><span className="flex gap-1"><Kbd>→</Kbd><Kbd>←</Kbd></span></div>
            <div className="flex items-center justify-between"><span className="text-fg-2">Presentation: fullscreen / restart / exit</span><span className="flex gap-1"><Kbd>F</Kbd><Kbd>R</Kbd><Kbd>Esc</Kbd></span></div>
          </div>
          <div className="mt-4"><Chip tone="slate">Shortcuts are disabled while typing in a field</Chip></div>
        </Panel>
      </div>
    </div>
  )
}

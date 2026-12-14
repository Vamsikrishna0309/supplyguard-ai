import {
  LayoutDashboard, Globe2, ScanSearch, Factory, FlaskConical, Sparkles, ClipboardCheck, Landmark, Gauge, FileText, ScrollText, Settings,
} from 'lucide-react'

export const NAV = [
  { to: '/', label: 'Executive Overview', icon: LayoutDashboard, end: true, group: 'Command', keys: 'g o' },
  { to: '/network', label: 'Global Supply Network', icon: Globe2, group: 'Command', keys: 'g n' },
  { to: '/risk', label: 'Risk Explorer', icon: ScanSearch, group: 'Analyze', keys: 'g r' },
  { to: '/cmos', label: 'Manufacturer Network', icon: Factory, group: 'Analyze', keys: 'g m' },
  { to: '/scenarios', label: 'Scenario Simulator', icon: FlaskConical, group: 'Analyze', keys: 'g s' },
  { to: '/intelligence', label: 'AI Intelligence', icon: Sparkles, group: 'Decide', keys: 'g i' },
  { to: '/approvals', label: 'Recommendations', icon: ClipboardCheck, group: 'Decide', keys: 'g a' },
  { to: '/roi', label: 'Financial Impact', icon: Landmark, group: 'Decide', keys: 'g f' },
  { to: '/model', label: 'Model Performance', icon: Gauge, group: 'Govern', keys: 'g p' },
  { to: '/data', label: 'Reports', icon: FileText, group: 'Govern', keys: 'g d' },
  { to: '/audit', label: 'Audit Trail', icon: ScrollText, group: 'Govern', keys: 'g t' },
  { to: '/settings', label: 'Settings', icon: Settings, group: 'Govern' },
]

export const titleFor = (pathname) => {
  if (pathname.startsWith('/sku/')) return 'Product Intelligence'
  const hit = NAV.filter((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to)))
  return hit.length ? hit[hit.length - 1].label : 'SupplyGuard AI'
}

import { useSearchParams } from 'react-router-dom'
import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis, Cell, ReferenceArea } from 'recharts'
import { Factory, Crosshair } from 'lucide-react'
import { useApiQuery } from '../lib/query'
import { fmt, riskColor } from '../lib/format'
import { CMO_FORMULA } from '../lib/domain'
import CmoPanel from '../components/CmoPanel'
import { AX, Chip, ErrorState, InfoTip, PageHeader, Panel, Skeleton, Stat } from '../components/ui'

export default function CmoNetwork() {
  const [params, setParams] = useSearchParams()
  const { data, error, isLoading, refetch } = useApiQuery('/api/cmos')
  const items = data?.items || []
  const sel = Number(params.get('id')) || items[0]?.id
  if (error) return <ErrorState error={error} onRetry={refetch} />
  const high = items.filter((c) => c.risk_level === 'High')
  const totalExp = items.reduce((a, c) => a + c.expected_exposure, 0)
  const single = items.filter((c) => c.otif_26w != null)
  const avgOtif = single.length ? single.reduce((a, c) => a + c.otif_26w, 0) / single.length : null
  return (
    <div>
      <PageHeader eyebrow="Supplier intelligence" title="Manufacturer Network" subtitle="Contract manufacturers ranked by a transparent, auditable risk index built from delivery performance, quality events and inspection outcomes.">
        <InfoTip label={CMO_FORMULA} />
      </PageHeader>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Manufacturers" value={isLoading ? '…' : items.length} sub={`${new Set(items.map((c) => c.country)).size} countries`} />
        <Stat label="High-risk sites" value={high.length} tone="crit" sub={high.map((c) => c.name).join(', ') || 'None'} />
        <Stat label="Average OTIF (26w)" value={fmt.pct(avgOtif)} tone="accent" />
        <Stat label="Exposure via CMOs" value={fmt.usd(totalExp)} sub="Sum of SKU exposure by primary site" />
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 space-y-5">
          <Panel title="Reliability map" icon={Crosshair} subtitle="OTIF (x) vs risk index (y); bubble size = expected exposure. Click a bubble to inspect.">
            {isLoading ? <Skeleton className="h-64" /> : (
              <div className="h-72">
                <ResponsiveContainer>
                  <ScatterChart margin={{ left: -8, right: 16, top: 8, bottom: 4 }}>
                    <CartesianGrid />
                    <ReferenceArea y1={45} y2={100} fill="#FF6B72" fillOpacity={0.04} />
                    <XAxis type="number" dataKey="otif" name="OTIF" domain={[0, 1]} tickFormatter={(v) => fmt.pct(v)} tick={AX} tickLine={false} axisLine={false} />
                    <YAxis type="number" dataKey="risk_index" name="Risk index" domain={[0, 80]} tick={AX} tickLine={false} axisLine={false} />
                    <ZAxis type="number" dataKey="expected_exposure" range={[60, 900]} />
                    <Tooltip cursor={{ strokeDasharray: '3 3', stroke: 'rgba(148,174,184,0.3)' }} content={({ active, payload }) => {
                      if (!active || !payload?.length) return null
                      const c = payload[0].payload
                      return (
                        <div className="rounded-xl border border-line bg-ink-900/95 px-3 py-2 text-xs shadow-2xl">
                          <div className="font-medium text-fg">{c.name} · {c.city}, {c.country}</div>
                          <div className="mt-1 grid grid-cols-2 gap-x-4 tnum text-fg-2"><span>Risk index</span><span style={{ color: riskColor(c.risk_level) }}>{c.risk_index.toFixed(1)}</span><span>OTIF 26w</span><span>{fmt.pct(c.otif_26w)}</span><span>Exposure</span><span>{fmt.usd(c.expected_exposure)}</span></div>
                        </div>
                      )
                    }} />
                    <Scatter data={items.map((c) => ({ ...c, otif: c.otif_26w ?? 0 }))} onClick={(p) => setParams({ id: String(p.id) })} cursor="pointer">
                      {items.map((c) => <Cell key={c.id} fill={riskColor(c.risk_level)} fillOpacity={c.id === sel ? 0.95 : 0.55} stroke={c.id === sel ? '#F4FAFC' : 'none'} />)}
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>
          <Panel title="All manufacturers" icon={Factory} bodyClass="px-2 pb-3 pt-2 sm:px-3">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead><tr className="border-b border-line-soft"><th className="px-3 py-2">Manufacturer</th><th>Location · type</th><th className="text-right">Index</th><th className="text-right">OTIF</th><th className="text-right">Delay</th><th className="text-right">Q 13w</th><th className="text-right">Crit 26w</th><th className="pl-4">Insp.</th><th className="text-right">Util.</th><th className="px-3 text-right">SKUs</th></tr></thead>
                <tbody>
                  {(isLoading ? [] : items).map((c) => (
                    <tr key={c.id} onClick={() => setParams({ id: String(c.id) })} className={`cursor-pointer border-b border-line-soft/50 transition hover:bg-accent/[0.04] ${c.id === sel ? 'bg-accent/[0.06]' : ''}`}>
                      <td className="px-3 py-2.5"><span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: riskColor(c.risk_level) }} />{c.name}</span></td>
                      <td className="text-fg-2">{c.city}, {c.country} <span className="text-fg-3">· {c.site_type}</span></td>
                      <td className="text-right font-medium tnum" style={{ color: riskColor(c.risk_level) }}>{c.risk_index.toFixed(1)}</td>
                      <td className="text-right tnum">{fmt.pct(c.otif_26w)}</td>
                      <td className="text-right tnum">{c.avg_delay_weeks.toFixed(1)}w</td>
                      <td className="text-right tnum">{c.quality_events_13w}</td>
                      <td className="text-right tnum">{c.critical_events_26w}</td>
                      <td className="pl-4">{c.inspection_outcome ? <Chip tone={c.inspection_outcome === 'OAI' ? 'crit' : c.inspection_outcome === 'VAI' ? 'med' : 'low'}>{c.inspection_outcome}</Chip> : '–'}</td>
                      <td className="text-right tnum">{fmt.pct(c.capacity_utilization)}</td>
                      <td className="px-3 text-right tnum">{c.skus_primary}{c.high_risk_skus > 0 && <span className="text-crit"> ({c.high_risk_skus})</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {isLoading && <div className="space-y-2 p-3">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-8" />)}</div>}
            </div>
          </Panel>
        </div>
        <div className="panel h-fit p-5 xl:sticky xl:top-20">
          {sel ? <CmoPanel cmoId={sel} compact /> : <Skeleton className="h-96" />}
        </div>
      </div>
    </div>
  )
}

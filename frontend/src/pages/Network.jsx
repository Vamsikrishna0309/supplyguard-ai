import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'motion/react'
import { Globe2, Filter, Route as RouteIcon, Search } from 'lucide-react'
import { useApiQuery } from '../lib/query'
import { fmt, riskColor } from '../lib/format'
import NetworkGlobe, { useSites } from '../components/globe/NetworkGlobe'
import CmoPanel from '../components/CmoPanel'
import { ErrorState, PageHeader, Skeleton } from '../components/ui'

const LEVELS = ['High', 'Medium', 'Low']

export default function Network() {
  const [params, setParams] = useSearchParams()
  const cmos = useApiQuery('/api/cmos')
  const all = useSites(cmos.data?.items)
  const [levels, setLevels] = useState(new Set(LEVELS))
  const [countries, setCountries] = useState(null)
  const [q, setQ] = useState('')
  const [routes, setRoutes] = useState(true)
  const selected = params.get('id') ? Number(params.get('id')) : null
  const select = (id) => setParams(id ? { id: String(id) } : {}, { replace: true })
  const countryList = useMemo(() => [...new Set(all.map((s) => s.country))].sort(), [all])
  const sites = all.filter((s) => levels.has(s.risk_level) && (!countries || countries.has(s.country)) && (!q || `${s.name} ${s.city}`.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => b.risk_index - a.risk_index)
  const toggle = (set, v) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n }
  if (cmos.error) return <ErrorState error={cmos.error} onRetry={cmos.refetch} />
  return (
    <div>
      <PageHeader eyebrow="Digital twin" title="Global Supply Network" subtitle="Contract manufacturers placed at city level with illustrative flows to a US distribution point. Drag to rotate, scroll to zoom, click a site to inspect it.">
        <div className="flex items-center gap-4 text-xs text-fg-2">
          <span><b className="text-fg tnum">{all.length}</b> sites</span>
          <span><b className="text-fg tnum">{countryList.length}</b> countries</span>
          <span><b className="tnum text-crit">{all.filter((s) => s.risk_level === 'High').length}</b> high risk</span>
        </div>
      </PageHeader>

      <div className="panel mb-4 flex flex-wrap items-center gap-3 p-3">
        <Filter size={15} className="ml-1 text-fg-3" />
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-3" />
          <input className="input h-8 w-44 py-1 pl-8 text-xs" placeholder="Manufacturer or city" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter manufacturers" />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Risk level">
          {LEVELS.map((l) => (
            <button key={l} onClick={() => setLevels(toggle(levels, l))} aria-pressed={levels.has(l)}
              className={`chip transition ${levels.has(l) ? '' : 'opacity-40'}`} style={{ color: riskColor(l), borderColor: `${riskColor(l)}55`, background: `${riskColor(l)}14` }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: riskColor(l) }} />{l}
            </button>
          ))}
        </div>
        <div className="h-5 w-px bg-line-soft" />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Country">
          {countryList.map((c) => {
            const on = !countries || countries.has(c)
            return (
              <button key={c} aria-pressed={on} onClick={() => setCountries(countries ? (toggle(countries, c).size ? toggle(countries, c) : null) : new Set([c]))}
                className={`chip transition ${on ? 'border-accent/30 bg-accent/10 text-accent' : 'border-white/10 text-fg-3'}`}>{c}</button>
            )
          })}
          {countries && <button className="chip border-white/10 text-fg-2 hover:text-fg" onClick={() => setCountries(null)}>All countries</button>}
        </div>
        <div className="flex-1" />
        <button className={`chip ${routes ? 'border-accent/30 bg-accent/10 text-accent' : 'border-white/10 text-fg-3'}`} onClick={() => setRoutes(!routes)} aria-pressed={routes}><RouteIcon size={12} />Routes</button>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="panel relative h-[62vh] min-h-[480px] overflow-hidden xl:h-[calc(100vh-300px)]">
          {cmos.isLoading ? <div className="grid h-full place-items-center"><Skeleton className="h-80 w-80 rounded-full" /></div> : (
            <NetworkGlobe sites={sites} selectedId={selected} onSelect={select} showRoutes={routes} className="h-full" />
          )}
          {sites.length === 0 && !cmos.isLoading && <div className="absolute inset-0 grid place-items-center text-sm text-fg-3">No sites match these filters.</div>}
        </div>
        <div className="panel max-h-[calc(100vh-300px)] min-h-[480px] overflow-y-auto p-5">
          <AnimatePresence mode="wait">
            {selected ? (
              <motion.div key={selected} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}>
                <CmoPanel cmoId={selected} onClose={() => select(null)} />
              </motion.div>
            ) : (
              <motion.div key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><Globe2 size={16} className="text-accent" />Sites by risk index</div>
                <div className="space-y-1.5">
                  {sites.map((s) => (
                    <button key={s.id} onClick={() => select(s.id)} className="flex w-full items-center gap-3 rounded-xl border border-line-soft px-3 py-2.5 text-left transition hover:border-accent/40 hover:bg-accent/[0.04]">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: riskColor(s.risk_level), boxShadow: `0 0 10px ${riskColor(s.risk_level)}` }} />
                      <span className="min-w-0 flex-1"><span className="block text-sm text-fg">{s.name}</span><span className="block text-xs text-fg-3">{s.city}, {s.country} · {s.skus_primary} SKUs</span></span>
                      <span className="text-right"><span className="block text-sm tnum" style={{ color: riskColor(s.risk_level) }}>{s.risk_index.toFixed(0)}</span><span className="block text-[11px] tnum text-fg-3">{fmt.usd(s.expected_exposure)}</span></span>
                    </button>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}

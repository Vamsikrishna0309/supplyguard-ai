import { Component, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Maximize2, Minimize2, Globe2, Map as MapIcon, Loader2 } from 'lucide-react'
import { placeCmos } from '../../lib/geo'
import { usePrefs, useReducedMotion } from '../../lib/store'
import { Tip } from '../ui'
import Globe2D from './Globe2D'

const Globe3D = lazy(() => import('./Globe3D'))

export function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')))
  } catch { return false }
}

class GlobeBoundary extends Component {
  constructor(p) { super(p); this.state = { failed: false } }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(e) { console.warn('3D globe failed, using 2D map', e) }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

/** Places CMOs on the map (city-level, approximate) and renders the 3D globe or the 2D fallback with a toolbar. */
export function useSites(cmos) {
  return useMemo(() => placeCmos(cmos || []), [cmos])
}

export default function NetworkGlobe({ sites, selectedId, onSelect, highlightIds, focusId, toolbar = true, className = '', showRoutes = true, legend = true, initialMode }) {
  const webgl = useMemo(hasWebGL, [])
  const [mode, setMode] = useState(initialMode || (webgl ? '3d' : '2d'))
  const prefRotate = usePrefs((s) => s.autoRotate)
  const [rotate, setRotate] = useState(prefRotate)
  const [resetKey, setResetKey] = useState(0)
  const [fs, setFs] = useState(false)
  const [lost, setLost] = useState(false)
  const reduced = useReducedMotion()
  const box = useRef(null)
  useEffect(() => {
    const h = () => setFs(document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', h)
    return () => document.removeEventListener('fullscreenchange', h)
  }, [])
  const toggleFs = () => {
    if (document.fullscreenElement) document.exitFullscreen?.()
    else box.current?.requestFullscreen?.().catch(() => {})
  }
  const use3d = mode === '3d' && webgl && !lost
  const fallback = <Globe2D sites={sites} selectedId={selectedId} onSelect={onSelect} highlightIds={highlightIds} showRoutes={showRoutes} />
  return (
    <div ref={box} className={`relative overflow-hidden bg-[radial-gradient(ellipse_at_center,rgba(20,217,177,0.08),transparent_70%)] ${className}`}>
      {use3d ? (
        <GlobeBoundary fallback={fallback}>
          <Suspense fallback={<div className="grid h-full place-items-center text-xs text-fg-3"><span className="flex items-center gap-2"><Loader2 size={14} className="animate-spin text-accent" />Loading 3D network…</span></div>}>
            <Globe3D sites={sites} selectedId={selectedId} onSelect={onSelect} highlightIds={highlightIds} focusId={focusId}
              autoRotate={rotate && !selectedId} resetKey={resetKey} reduced={reduced} showRoutes={showRoutes} onContextLost={() => setLost(true)} />
          </Suspense>
        </GlobeBoundary>
      ) : fallback}

      {toolbar && (
        <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded-xl border border-line bg-ink-950/70 p-1 backdrop-blur">
          {use3d && <Tip label={rotate ? 'Pause rotation' : 'Resume rotation'}><button className="icon-btn h-8 w-8" onClick={() => setRotate(!rotate)} aria-label={rotate ? 'Pause rotation' : 'Resume rotation'}>{rotate ? <Pause size={15} /> : <Play size={15} />}</button></Tip>}
          {use3d && <Tip label="Reset camera"><button className="icon-btn h-8 w-8" onClick={() => { onSelect?.(null); setResetKey((k) => k + 1) }} aria-label="Reset camera"><RotateCcw size={15} /></button></Tip>}
          {webgl && <Tip label={use3d ? 'Switch to 2D map' : 'Switch to 3D globe'}><button className="icon-btn h-8 w-8" onClick={() => { setLost(false); setMode(use3d ? '2d' : '3d') }} aria-label="Toggle 2D / 3D">{use3d ? <MapIcon size={15} /> : <Globe2 size={15} />}</button></Tip>}
          <Tip label={fs ? 'Exit fullscreen' : 'Expand to fullscreen'}><button className="icon-btn h-8 w-8" onClick={toggleFs} aria-label="Toggle fullscreen">{fs ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button></Tip>
        </div>
      )}
      {legend && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-line-soft bg-ink-950/60 px-3 py-1.5 text-[11px] text-fg-2 backdrop-blur">
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-crit" />High</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-med" />Medium</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-low" />Low</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full border-2 border-cyan" />US distribution</span>
          <span className="hidden text-fg-3 sm:inline">· City-level locations; routes illustrative</span>
        </div>
      )}
      {!webgl && <div className="absolute right-3 top-3 z-10 rounded-lg border border-med/30 bg-med/10 px-2 py-1 text-[11px] text-med">WebGL unavailable · 2D map</div>}
    </div>
  )
}

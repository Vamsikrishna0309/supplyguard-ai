import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'

/** Compact multi-select dropdown. `value` is a Set; empty set means "all". */
export default function MultiSelect({ label, options, value, onChange, render = (o) => o, width = 'w-60' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const k = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', h)
    window.addEventListener('keydown', k)
    return () => { document.removeEventListener('mousedown', h); window.removeEventListener('keydown', k) }
  }, [open])
  const toggle = (o) => { const n = new Set(value); if (n.has(o)) n.delete(o); else n.add(o); onChange(n) }
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="listbox"
        className={`input flex h-9 items-center gap-2 py-0 text-xs ${value.size ? 'border-accent/50 text-fg' : 'text-fg-2'}`}>
        {label}{value.size > 0 && <span className="rounded-md bg-accent/15 px-1.5 text-[10px] font-semibold text-accent tnum">{value.size}</span>}
        <ChevronDown size={13} className="text-fg-3" />
      </button>
      {open && (
        <div className={`glass absolute left-0 top-11 z-40 ${width} rounded-2xl p-1.5 shadow-2xl`} role="listbox" aria-multiselectable="true">
          <div className="max-h-72 overflow-y-auto">
            {options.map((o) => {
              const on = value.has(o)
              return (
                <button key={o} role="option" aria-selected={on} onClick={() => toggle(o)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-xs text-fg-2 hover:bg-white/[0.05] hover:text-fg">
                  <span className={`grid h-4 w-4 shrink-0 place-items-center rounded border ${on ? 'border-accent bg-accent text-ink-950' : 'border-white/20'}`}>{on && <Check size={11} strokeWidth={3} />}</span>
                  <span className="truncate">{render(o)}</span>
                </button>
              )
            })}
          </div>
          {value.size > 0 && <button className="mt-1 w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-fg-3 hover:text-fg" onClick={() => onChange(new Set())}>Clear selection</button>}
        </div>
      )}
    </div>
  )
}

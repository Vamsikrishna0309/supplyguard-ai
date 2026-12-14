import { useId } from 'react'

/** SupplyGuard AI shield mark: a shield outline enclosing a three-node supply network with a check path. */
export function LogoMark({ size = 32, className = '' }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`lg${id}`} x1="6" y1="3" x2="34" y2="37" gradientUnits="userSpaceOnUse">
          <stop stopColor="#5CFFD6" />
          <stop offset="0.55" stopColor="#14D9B1" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
        <radialGradient id={`rg${id}`} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(20 18) rotate(90) scale(18)">
          <stop stopColor="#36F5C4" stopOpacity="0.28" />
          <stop offset="1" stopColor="#36F5C4" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M20 3.5 33.5 8.6v10.1c0 8.4-5.6 15.3-13.5 17.8C12.1 34 6.5 27.1 6.5 18.7V8.6L20 3.5Z" fill={`url(#rg${id})`} stroke={`url(#lg${id})`} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="m13.2 19.6 4.6 4.6 9-9.4" stroke={`url(#lg${id})`} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="13.2" cy="19.6" r="1.9" fill="#030D12" stroke="#36F5C4" strokeWidth="1.4" />
      <circle cx="17.8" cy="24.2" r="1.9" fill="#030D12" stroke="#36F5C4" strokeWidth="1.4" />
      <circle cx="26.8" cy="14.8" r="1.9" fill="#030D12" stroke="#22D3EE" strokeWidth="1.4" />
    </svg>
  )
}

export function Wordmark({ compact = false, sub = true }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark size={compact ? 28 : 34} />
      <div className="leading-tight">
        <div className={`${compact ? 'text-[15px]' : 'text-[17px]'} font-semibold tracking-tight text-fg`}>SupplyGuard <span className="text-accent">AI</span></div>
        {sub && <div className="text-[11px] text-fg-3">Pharmaceutical Supply Chain Intelligence</div>}
      </div>
    </div>
  )
}

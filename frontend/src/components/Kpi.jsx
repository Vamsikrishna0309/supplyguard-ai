import { motion } from 'motion/react'
import { ArrowDownRight, ArrowUpRight, ChevronRight } from 'lucide-react'
import { AnimatedNumber, InfoTip, Skeleton, Sparkline } from './ui'

/**
 * KPI card: icon, animated value, optional change indicator, sparkline of real series data, context line and drill-down.
 * `delta` = { text, good } where good decides color; `spark` = number[] (omit when no real series exists).
 */
export default function KpiCard({ icon: Icon, label, value, format, sub, delta, spark, sparkColor = '#36F5C4', sparkLabel, info, onClick, loading, tone = 'accent', index = 0, extra }) {
  const ring = { accent: 'text-accent border-accent/30 bg-accent/[0.08]', crit: 'text-crit border-crit/30 bg-crit/[0.08]', cyan: 'text-cyan border-cyan/30 bg-cyan/[0.08]', med: 'text-med border-med/30 bg-med/[0.08]' }[tone]
  const Tag = onClick ? 'button' : 'div'
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.06, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}>
      <Tag onClick={onClick} className={`panel panel-hover group flex h-full w-full flex-col p-4 text-left sm:p-5 ${onClick ? 'cursor-pointer' : ''}`} aria-label={onClick ? `${label}: open details` : undefined}>
        <div className="flex items-center gap-3">
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${ring}`}><Icon size={19} strokeWidth={1.8} /></span>
          <div className="flex min-w-0 items-center gap-1.5 text-[14px] font-medium text-fg-2"><span className="truncate">{label}</span>{info && <InfoTip label={info} />}</div>
        </div>
        <div className="mt-3 flex items-end justify-between gap-3">
          {loading ? <Skeleton className="h-9 w-28" /> : (
            <div className="flex min-w-0 items-baseline gap-2">
              <AnimatedNumber value={value} format={format} className="block text-[30px] font-semibold leading-none tracking-tight text-fg" />
              {delta && (
                <span className={`inline-flex whitespace-nowrap items-center text-xs font-medium tnum ${delta.good ? 'text-low' : 'text-crit'}`}>
                  {delta.up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{delta.text}{delta.suffix && <span className="ml-1 font-normal text-fg-3">{delta.suffix}</span>}
                </span>
              )}
            </div>
          )}
          <div className="w-[46%] max-w-[150px] shrink-0">
            {spark && spark.length > 1 ? <Sparkline data={spark} color={sparkColor} height={40} label={sparkLabel} /> : extra}
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-fg-3">
          <span className="line-clamp-2 leading-relaxed">{sub}</span>
          {onClick && <ChevronRight size={14} className="shrink-0 opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" />}
        </div>
      </Tag>
    </motion.div>
  )
}

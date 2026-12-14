// Domain helpers that re-express backend formulas for display. They mirror backend/app/services/analytics.py.

const INSPECTION_WEIGHT = { OAI: 1.0, VAI: 0.5, NAI: 0.0 }

/** Break the CMO risk index (0-100) into its five weighted components, as computed in analytics.cmo_risk. */
export function cmoRiskComponents(c) {
  const otif = c.otif_26w ?? 0.9
  const parts = [
    { key: 'late', label: 'Late deliveries (26w)', weight: 35, points: 35 * (1 - otif), evidence: `OTIF ${Math.round(otif * 100)}% on ${c.deliveries_26w} deliveries` },
    { key: 'delay', label: 'Average delay', weight: 20, points: 20 * Math.min(c.avg_delay_weeks / 4, 1), evidence: `${c.avg_delay_weeks.toFixed(1)} weeks average lateness` },
    { key: 'quality', label: 'Quality events (13w)', weight: 20, points: 20 * Math.min(c.quality_events_13w / 10, 1), evidence: `${c.quality_events_13w} non-critical events` },
    { key: 'critical', label: 'Critical events (26w)', weight: 15, points: 15 * Math.min(c.critical_events_26w / 3, 1), evidence: `${c.critical_events_26w} critical events` },
    { key: 'inspection', label: 'Last inspection outcome', weight: 10, points: 10 * (INSPECTION_WEIGHT[c.inspection_outcome] ?? 0.3), evidence: c.inspection_outcome ? `${c.inspection_outcome}${c.last_inspection_date ? ` (${c.last_inspection_date})` : ''}` : 'No inspection on record' },
  ]
  return parts.sort((a, b) => b.points - a.points)
}

export const CMO_FORMULA = 'Risk index = 35% late deliveries (1 − OTIF, 26 weeks) + 20% average delay + 20% quality events (13 weeks) + 15% critical events (26 weeks) + 10% last inspection outcome. High ≥ 45, Medium ≥ 25.'

export const EXPOSURE_FORMULA = 'Expected exposure = P(stock-out) × adverse-path loss + (1 − P) × expected-path loss, where loss = lost gross margin + failure-to-supply penalties over the 12-week projection.'

export const ACTION_LABEL = { EXPEDITE: 'Expedite PO', ALTERNATE_CMO: 'Alternate CMO', QA_PRIORITY: 'QA priority release', ALLOCATE: 'Allocate stock', RAISE_SAFETY_STOCK: 'Raise safety stock' }
export const ACTION_TONE = { EXPEDITE: 'cyan', ALTERNATE_CMO: 'accent', QA_PRIORITY: 'violet', ALLOCATE: 'med', RAISE_SAFETY_STOCK: 'slate' }

export const INSPECTION_LABEL = { OAI: 'Official Action Indicated', VAI: 'Voluntary Action Indicated', NAI: 'No Action Indicated' }

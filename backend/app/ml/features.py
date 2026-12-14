"""Feature engineering for the backorder-risk model.

The SAME function is used to (a) build training rows from simulated history and (b) score live data from the
database, which prevents training/serving skew. Every feature is something a planner could see in SAP/QMS at
the time of the decision: no future information is used.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

API_COUNTRY_RISK = {"India": 0.35, "China": 0.6, "Italy": 0.2, "Spain": 0.2, "USA": 0.1, "Germany": 0.15}

FEATURES: list[str] = [
    "wos_on_hand",
    "wos_quarantine",
    "wos_pipeline",
    "weeks_to_next_receipt",
    "max_po_lateness_weeks",
    "open_po_count",
    "cmo_otif_26w",
    "cmo_avg_delay_26w",
    "cmo_quality_events_13w",
    "cmo_critical_events_26w",
    "sku_rejections_52w",
    "demand_trend",
    "demand_cv_13w",
    "single_source",
    "api_country_risk",
    "nominal_lead_weeks",
    "num_competitors",
]

FEATURE_LABELS = {
    "wos_on_hand": "Weeks of released stock on hand",
    "wos_quarantine": "Weeks of stock in QA quarantine",
    "wos_pipeline": "Weeks of supply on open POs",
    "weeks_to_next_receipt": "Weeks until next promised receipt",
    "max_po_lateness_weeks": "Open PO lateness vs promise (weeks)",
    "open_po_count": "Open purchase orders",
    "cmo_otif_26w": "CMO on-time-in-full, last 26 weeks",
    "cmo_avg_delay_26w": "CMO average delivery delay (weeks)",
    "cmo_quality_events_13w": "CMO quality events, last 13 weeks",
    "cmo_critical_events_26w": "CMO critical events (OOS, rejections, 483s), 26w",
    "sku_rejections_52w": "Batch rejections for this SKU, 52 weeks",
    "demand_trend": "Demand trend (4w vs 13w average)",
    "demand_cv_13w": "Demand volatility (CV, 13 weeks)",
    "single_source": "Single-source product (no qualified alternate CMO)",
    "api_country_risk": "API sourcing country risk index",
    "nominal_lead_weeks": "Nominal CMO lead time (weeks)",
    "num_competitors": "Number of competing ANDA holders",
}


@dataclass
class POView:
    qty: float
    order_week: int
    promised_week: int


@dataclass
class CMODelivery:
    arrival_week: int
    lateness_weeks: float  # actual - promised (negative = early)


@dataclass
class FeatureContext:
    t: int                                   # current week index
    demand_history: np.ndarray               # demand for weeks < t (most recent last)
    on_hand: float
    quarantine: float
    open_pos: list[POView]
    cmo_deliveries: list[CMODelivery]        # all deliveries for the primary CMO (any SKU) up to t
    cmo_quality_event_weeks: list[int]       # weeks of minor/major events at the primary CMO
    cmo_critical_event_weeks: list[int]      # weeks of critical events at the primary CMO
    sku_rejection_weeks: list[int]
    single_source: bool
    api_country: str
    nominal_lead_weeks: int
    num_competitors: int
    extra: dict = field(default_factory=dict)


def avg_demand(hist: np.ndarray, n: int) -> float:
    if len(hist) == 0:
        return 1.0
    return float(max(np.mean(hist[-n:]), 1e-6))


def compute_features(ctx: FeatureContext) -> dict[str, float]:
    t = ctx.t
    h = ctx.demand_history
    a8 = max(avg_demand(h, 8), 0.5)
    a4 = avg_demand(h, 4)
    a13 = avg_demand(h, 13)
    last13 = h[-13:] if len(h) else np.array([1.0])
    cv13 = float(np.std(last13) / max(np.mean(last13), 1e-6))

    open_qty = sum(p.qty for p in ctx.open_pos)
    if ctx.open_pos:
        next_receipt = min(max(p.promised_week - t, 0) for p in ctx.open_pos)
        lateness = max(max(t - p.promised_week, 0) for p in ctx.open_pos)
    else:
        next_receipt, lateness = 26, 0

    recent = [d for d in ctx.cmo_deliveries if t - 26 <= d.arrival_week < t]
    if recent:
        otif = float(np.mean([d.lateness_weeks <= 1 for d in recent]))
        avg_delay = float(np.mean([max(d.lateness_weeks, 0) for d in recent]))
    else:
        otif, avg_delay = 0.9, 0.5

    cap = 52.0
    return {
        "wos_on_hand": min(ctx.on_hand / a8, cap),
        "wos_quarantine": min(ctx.quarantine / a8, cap),
        "wos_pipeline": min(open_qty / a8, cap),
        "weeks_to_next_receipt": float(min(next_receipt, 26)),
        "max_po_lateness_weeks": float(min(lateness, 26)),
        "open_po_count": float(len(ctx.open_pos)),
        "cmo_otif_26w": otif,
        "cmo_avg_delay_26w": avg_delay,
        "cmo_quality_events_13w": float(sum(1 for w in ctx.cmo_quality_event_weeks if t - 13 <= w < t)),
        "cmo_critical_events_26w": float(sum(1 for w in ctx.cmo_critical_event_weeks if t - 26 <= w < t)),
        "sku_rejections_52w": float(sum(1 for w in ctx.sku_rejection_weeks if t - 52 <= w < t)),
        "demand_trend": float(a4 / max(a13, 1e-6)),
        "demand_cv_13w": cv13,
        "single_source": 1.0 if ctx.single_source else 0.0,
        "api_country_risk": API_COUNTRY_RISK.get(ctx.api_country, 0.3),
        "nominal_lead_weeks": float(ctx.nominal_lead_weeks),
        "num_competitors": float(ctx.num_competitors),
    }

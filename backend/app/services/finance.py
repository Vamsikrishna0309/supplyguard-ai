"""Cost assumptions for mitigation actions and the ROI model. All are explicit, editable and shown in the UI.
They are industry-typical placeholders, NOT figures from any specific company; replace them with real values
from procurement/finance before using the numbers for decisions."""

ACTION_ASSUMPTIONS = {
    "expedite_fee_pct_of_po_value": 0.06,     # CMO overtime / schedule-break fee
    "air_freight_overseas_usd": 8000.0,       # per expedited shipment from India/China/EU
    "air_freight_domestic_usd": 1500.0,
    "expedite_max_pull_in_weeks": 4,
    "alternate_cmo_price_premium_pct": 0.10,  # spot buy from qualified secondary CMO
    "alternate_cmo_admin_usd": 5000.0,
    "qa_priority_release_cost_usd": 2500.0,   # QA overtime / weekend review
    "allocation_admin_cost_usd": 1000.0,
    "allocation_penalty_relief_pct": 0.7,     # share of FTS penalty avoidable by allocating to contracted customers
    "senior_approval_cost_threshold_usd": 25000.0,
}

ROI_DEFAULTS = {
    "annual_net_revenue_usd": 250_000_000,    # placeholder: replace with actual
    "current_fill_rate_pct": 94.0,
    "target_fill_rate_improvement_pts": 1.0,
    "gross_margin_pct": 35.0,
    "share_of_shortfall_with_fts_penalty_pct": 40.0,
    "avg_fts_penalty_pct_of_shortfall_value": 50.0,
    "planners": 6,
    "planner_hours_per_week_on_risk_review": 8,
    "loaded_cost_per_hour_usd": 75,
    "time_saved_pct": 50,
    "expedite_spend_usd": 600_000,
    "expedite_spend_reduction_pct": 20,
    "implementation_cost_usd": 180_000,
    "annual_run_cost_usd": 60_000,
}


def roi(inp: dict) -> dict:
    v = {**ROI_DEFAULTS, **{k: float(x) for k, x in inp.items() if k in ROI_DEFAULTS}}
    rev = v["annual_net_revenue_usd"]
    recovered_sales = rev * v["target_fill_rate_improvement_pts"] / 100
    margin_recovered = recovered_sales * v["gross_margin_pct"] / 100
    penalties_avoided = recovered_sales * v["share_of_shortfall_with_fts_penalty_pct"] / 100 * v["avg_fts_penalty_pct_of_shortfall_value"] / 100
    labor = v["planners"] * v["planner_hours_per_week_on_risk_review"] * 48 * v["loaded_cost_per_hour_usd"] * v["time_saved_pct"] / 100
    expedite = v["expedite_spend_usd"] * v["expedite_spend_reduction_pct"] / 100
    annual_benefit = margin_recovered + penalties_avoided + labor + expedite
    net_y1 = annual_benefit - v["implementation_cost_usd"] - v["annual_run_cost_usd"]
    three_year = 3 * annual_benefit - v["implementation_cost_usd"] - 3 * v["annual_run_cost_usd"]
    monthly = (annual_benefit - v["annual_run_cost_usd"]) / 12
    return {
        "inputs": v,
        "benefits": {
            "recovered_gross_margin": round(margin_recovered), "fts_penalties_avoided": round(penalties_avoided),
            "planner_time_value": round(labor), "expedite_savings": round(expedite),
        },
        "annual_benefit": round(annual_benefit), "year1_net": round(net_y1), "three_year_net": round(three_year),
        "payback_months": round(v["implementation_cost_usd"] / monthly, 1) if monthly > 0 else None,
        "three_year_roi_pct": round(100 * three_year / (v["implementation_cost_usd"] + 3 * v["annual_run_cost_usd"]), 1),
        "note": "Directional model. Every input is an editable assumption; none are company actuals.",
    }

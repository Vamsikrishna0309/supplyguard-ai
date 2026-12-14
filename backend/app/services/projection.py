"""Forward inventory projection - the 'digital twin' the risk engine, the recommendation agent and the scenario
simulator all call. Deterministic and fast (microseconds per SKU), so the agent can evaluate many candidate
actions and the UI can run what-if scenarios interactively.

Two paths are projected for every SKU:
  * expected  - forecast mean demand, POs arrive at promise + the CMO's recent average delay;
  * adverse   - demand at the P90 of *cumulative* demand, POs arrive at promise + the CMO's recent P90 delay,
                QA release +1 week. (Using the weekly P90 every week would overstate demand: errors partly cancel
                over time, so the weekly uplift is (P90 - mean) / sqrt(H), which makes the H-week total ~P90.)
The ML backorder probability P is used to weight them:  exposure = P * loss_adverse + (1 - P) * loss_expected.
"""
from __future__ import annotations

from dataclasses import dataclass, field, replace

import numpy as np


@dataclass
class Receipt:
    po_number: str
    qty: float
    arrival_week: int        # weeks from today (0 = this week)
    cmo_id: int
    release_lag: int         # QA release weeks after arrival


@dataclass
class SkuState:
    product_id: int
    on_hand: float
    quarantine: float
    quarantine_release_week: int
    receipts: list[Receipt]
    demand_mean: np.ndarray
    demand_p90: np.ndarray
    net_price: float
    unit_cost: float
    fts_contract: bool
    fts_penalty_pct: float
    extra: dict = field(default_factory=dict)


@dataclass
class Projection:
    on_hand: list[float]
    demand: list[float]
    shipped: list[float]
    shortfall: list[float]
    releases: list[float]
    stockout_week: int | None
    shortfall_units: float
    lost_revenue: float
    lost_margin: float
    penalty: float

    @property
    def loss(self) -> float:
        """Economic loss to the company = lost gross margin + contractual failure-to-supply penalties."""
        return self.lost_margin + self.penalty


def project(s: SkuState, adverse: bool = False, horizon: int | None = None, delay_by_cmo: dict | None = None,
            demand_multiplier: float = 1.0, penalty_relief: float = 0.0) -> Projection:
    H = horizon or len(s.demand_mean)
    if adverse:
        demand = (s.demand_mean + (s.demand_p90 - s.demand_mean) / np.sqrt(H)) * demand_multiplier
    else:
        demand = s.demand_mean * demand_multiplier
    releases = np.zeros(H)
    q_week = s.quarantine_release_week + (1 if adverse else 0)
    if s.quarantine > 0 and q_week < H:
        releases[max(q_week, 0)] += s.quarantine
    delay_by_cmo = delay_by_cmo or {}
    for r in s.receipts:
        d = delay_by_cmo.get(r.cmo_id, (0, 0))
        wk = r.arrival_week + (d[1] if adverse else d[0]) + r.release_lag + (1 if adverse else 0)
        if 0 <= wk < H:
            releases[wk] += r.qty
        elif wk < 0:
            releases[0] += r.qty
    inv = s.on_hand
    oh, sh, sf = [], [], []
    for w in range(H):
        inv += releases[w]
        ship = min(inv, demand[w])
        inv -= ship
        oh.append(inv)
        sh.append(ship)
        sf.append(demand[w] - ship)
    sf_arr = np.array(sf)
    so = next((i for i, (x, d) in enumerate(zip(sf_arr, demand[:H])) if x > 0.05 * max(d, 1)), None)
    units = float(sf_arr.sum())
    margin = max(s.net_price - s.unit_cost, 0)
    penalty = units * s.net_price * s.fts_penalty_pct * (1 - penalty_relief) if s.fts_contract else 0.0
    return Projection([round(x, 1) for x in oh], [round(float(x), 1) for x in demand[:H]], [round(x, 1) for x in sh],
                      [round(x, 1) for x in sf], [round(float(x), 1) for x in releases], so, round(units, 1),
                      round(units * s.net_price, 2), round(units * margin, 2), round(penalty, 2))


def exposure(s: SkuState, p: float, delay_by_cmo: dict, **kw) -> tuple[float, Projection, Projection]:
    exp = project(s, False, delay_by_cmo=delay_by_cmo, **kw)
    adv = project(s, True, delay_by_cmo=delay_by_cmo, **kw)
    return p * adv.loss + (1 - p) * exp.loss, exp, adv


def with_receipts(s: SkuState, receipts: list[Receipt]) -> SkuState:
    return replace(s, receipts=receipts)

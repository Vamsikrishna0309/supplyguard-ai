import numpy as np

from app.services.projection import Receipt, SkuState, exposure, project


def _state(**kw):
    base = dict(product_id=1, on_hand=250, quarantine=0, quarantine_release_week=2, receipts=[],
                demand_mean=np.full(12, 100.0), demand_p90=np.full(12, 150.0), net_price=10.0, unit_cost=4.0,
                fts_contract=False, fts_penalty_pct=0.5)
    base.update(kw)
    return SkuState(**base)


def test_stockout_week_and_shortfall():
    p = project(_state())
    assert p.stockout_week == 2          # 250 units cover weeks 0,1 fully, week 2 only 50%
    assert p.shortfall_units == 1200 - 250
    assert p.lost_margin == p.shortfall_units * 6
    assert p.penalty == 0


def test_receipt_prevents_stockout():
    s = _state(receipts=[Receipt("PO1", 2000, 1, 1, 1)])
    p = project(s)
    assert p.stockout_week is None and p.shortfall_units == 0


def test_penalty_applies_only_with_fts_contract():
    assert project(_state(fts_contract=True)).penalty > 0
    assert project(_state(fts_contract=True), penalty_relief=1.0).penalty == 0


def test_adverse_path_is_worse_and_exposure_between():
    s = _state(receipts=[Receipt("PO1", 600, 4, 1, 1)])
    e, exp_p, adv_p = exposure(s, 0.3, {1: (1, 4)})
    assert adv_p.loss >= exp_p.loss
    assert exp_p.loss <= e <= adv_p.loss

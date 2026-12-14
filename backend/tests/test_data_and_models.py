import json

import numpy as np

from app.data.generator import generate
from app.ml.features import FEATURES, FeatureContext, compute_features


def test_generator_is_reproducible_and_realistic():
    a = generate(seed=11, n_skus=40)
    b = generate(seed=11, n_skus=40)
    assert a.training.equals(b.training)
    assert 0.03 < a.meta["positive_rate"] < 0.4, "backorder rate should be plausible"
    fill = a.demand.shipped_units.sum() / a.demand.demand_units.sum()
    assert 0.85 < fill < 0.995
    assert not a.training[FEATURES].isna().any().any()
    assert set(a.pos.status) <= {"open", "received", "rejected"}


def test_features_do_not_use_future_information():
    hist = np.array([100.0] * 30)
    ctx = FeatureContext(t=30, demand_history=hist, on_hand=500, quarantine=0, open_pos=[], cmo_deliveries=[],
                         cmo_quality_event_weeks=[10, 29, 31, 40], cmo_critical_event_weeks=[35],
                         sku_rejection_weeks=[45], single_source=True, api_country="India", nominal_lead_weeks=12,
                         num_competitors=5)
    f = compute_features(ctx)
    assert f["cmo_quality_events_13w"] == 1  # only week 29 is within [17, 30)
    assert f["cmo_critical_events_26w"] == 0  # week 35 is in the future
    assert f["sku_rejections_52w"] == 0
    assert abs(f["wos_on_hand"] - 5.0) < 1e-9


def test_backorder_model_beats_planner_rule(seeded):
    from app.config import settings
    m = json.loads((settings.artifacts_dir / "backorder_metrics.json").read_text())
    assert m["model"]["roc_auc"] > m["baseline_rule_wos_lt_4"]["roc_auc"]
    assert m["model"]["pr_auc"] > m["baseline_rule_wos_lt_4"]["pr_auc"]
    assert m["model"]["brier"] < m["baseline_rule_wos_lt_4"]["brier"]
    assert m["model"]["roc_auc"] > 0.8
    cm = m["model"]["confusion_matrix"]
    assert sum(cm.values()) == m["n_test"]
    assert abs(m["model"]["accuracy"] - (cm["tp"] + cm["tn"]) / m["n_test"]) < 1e-3


def test_forecast_beats_seasonal_naive(seeded):
    from app.config import settings
    m = json.loads((settings.artifacts_dir / "forecast_metrics.json").read_text())
    assert m["wape"]["model"] < m["wape"]["seasonal_naive"]
    assert m["wape"]["model"] < 0.5

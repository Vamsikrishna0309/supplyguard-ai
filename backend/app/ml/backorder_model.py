"""Backorder-risk classifier: P(stock-out within the next 8 weeks) per SKU.

Model choice: scikit-learn HistGradientBoostingClassifier.
  * Tabular data with non-linear interactions (e.g. low stock only matters when the CMO is also late) ->
    gradient-boosted trees are the industry default and beat linear models here (see metrics vs baselines).
  * No GPU, trains in seconds on a laptop, no heavy dependencies (vs. XGBoost/LightGBM native builds on macOS).
  * Probabilities are calibrated with isotonic regression so "0.6" really means ~60% of such SKUs back-order,
    which matters because the probability is multiplied by dollars to compute exposure.

Validation is *temporal*: train on earlier weeks, test on later weeks. A random split would leak information
because neighbouring weeks of the same SKU are highly correlated.
"""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV, calibration_curve
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, average_precision_score, brier_score_loss, confusion_matrix,
                             precision_recall_fscore_support, roc_auc_score)
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from ..config import settings
from .features import FEATURE_LABELS, FEATURES

MODEL_PATH = settings.artifacts_dir / "backorder_model.joblib"


def _metrics(y, p, threshold):
    pred = (p >= threshold).astype(int)
    prec, rec, f1, _ = precision_recall_fscore_support(y, pred, average="binary", zero_division=0)
    return {
        "roc_auc": round(float(roc_auc_score(y, p)), 4),
        "pr_auc": round(float(average_precision_score(y, p)), 4),
        "brier": round(float(brier_score_loss(y, np.clip(p, 0, 1))), 4),
        "precision": round(float(prec), 4), "recall": round(float(rec), 4), "f1": round(float(f1), 4),
        "accuracy": round(float(accuracy_score(y, pred)), 4),
        "confusion_matrix": {k: int(v) for k, v in zip(("tn", "fp", "fn", "tp"), confusion_matrix(y, pred, labels=[0, 1]).ravel())},
    }


def train(training: pd.DataFrame, meta: dict | None = None, test_fraction: float = 0.25) -> dict:
    df = training.sort_values("week").reset_index(drop=True)
    cutoff = df["week"].quantile(1 - test_fraction)
    gap = 8  # purge weeks between train and test so 8-week labels don't overlap the test period
    tr = df[df["week"] < cutoff - gap]
    te = df[df["week"] >= cutoff]
    Xtr, ytr, Xte, yte = tr[FEATURES], tr["label"], te[FEATURES], te["label"]

    base = HistGradientBoostingClassifier(max_iter=300, learning_rate=0.05, max_leaf_nodes=31,
                                          min_samples_leaf=40, l2_regularization=1.0, random_state=7)
    model = CalibratedClassifierCV(base, method="isotonic", cv=3)
    model.fit(Xtr, ytr)
    p_te = model.predict_proba(Xte)[:, 1]
    thr = settings.high_risk_threshold

    # Baseline 1: the planner's rule of thumb - flag when released stock covers < 4 weeks.
    rule_score = np.clip(1 - Xte["wos_on_hand"] / 8, 0, 1)
    rule_pred_thr = 0.5  # equivalent to wos_on_hand < 4
    # Baseline 2: logistic regression on the same features.
    lr = make_pipeline(StandardScaler(), LogisticRegression(max_iter=2000))
    lr.fit(Xtr, ytr)
    p_lr = lr.predict_proba(Xte)[:, 1]

    # Top-K capture: if planners can only review 20 SKUs a week, how many real backorders are in that list?
    k_hits = {}
    for name, score in [("model", p_te), ("rule_wos_lt_4", rule_score.values), ("logistic", p_lr)]:
        tmp = te[["week", "label"]].copy()
        tmp["s"] = score
        caught = tmp.sort_values("s", ascending=False).groupby("week").head(20)["label"].sum()
        k_hits[name] = round(float(caught / max(te["label"].sum(), 1)), 4)

    frac_pos, mean_pred = calibration_curve(yte, p_te, n_bins=10, strategy="quantile")
    pi = permutation_importance(model, Xte, yte, scoring="roc_auc", n_repeats=5, random_state=0, n_jobs=1)
    importance = sorted(
        [{"feature": f, "label": FEATURE_LABELS[f], "importance": round(float(m), 4)}
         for f, m in zip(FEATURES, pi.importances_mean)], key=lambda r: -r["importance"])

    version = "bo-" + datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    metrics = {
        "version": version,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "algorithm": "HistGradientBoostingClassifier + isotonic calibration",
        "label": f"Stock-out (>5% of weekly demand unfilled) within {settings.horizon_weeks} weeks",
        "validation": f"Temporal holdout: train weeks < {int(cutoff - gap)}, test weeks >= {int(cutoff)} (8-week purge gap)",
        "n_train": int(len(tr)), "n_test": int(len(te)),
        "positive_rate_test": round(float(yte.mean()), 4),
        "threshold": thr,
        "model": _metrics(yte, p_te, thr),
        "baseline_rule_wos_lt_4": _metrics(yte, rule_score.values, rule_pred_thr),
        "baseline_logistic": _metrics(yte, p_lr, thr),
        "top20_weekly_capture": k_hits,
        "calibration": [{"predicted": round(float(a), 3), "observed": round(float(b), 3)} for a, b in zip(mean_pred, frac_pos)],
        "feature_importance": importance,
        "shortfall_weeks_given_backorder": (meta or {}).get("shortfall_weeks_given_backorder", 2.0),
        "feature_medians": {f: float(df[f].median()) for f in FEATURES},
        "data_fingerprint": hashlib.sha256(pd.util.hash_pandas_object(df[FEATURES + ["label"]]).values.tobytes()).hexdigest()[:16],
    }
    # refit on all data for serving (metrics above are from the honest holdout)
    final = CalibratedClassifierCV(base, method="isotonic", cv=3).fit(df[FEATURES], df["label"])
    joblib.dump({"model": final, "metrics": metrics}, MODEL_PATH)
    (settings.artifacts_dir / "backorder_metrics.json").write_text(json.dumps(metrics, indent=2))
    return metrics


_cache: dict = {}


def load() -> dict:
    mtime = MODEL_PATH.stat().st_mtime
    if _cache.get("mtime") != mtime:
        _cache.update(joblib.load(MODEL_PATH), mtime=mtime)
    return _cache


def predict(feature_rows: list[dict]) -> np.ndarray:
    bundle = load()
    X = pd.DataFrame(feature_rows)[FEATURES]
    return bundle["model"].predict_proba(X)[:, 1]


def explain(feature_row: dict, top_n: int = 6) -> list[dict]:
    """Local explanation by baseline substitution: for each feature, replace the SKU's value with the portfolio
    median and measure how much the predicted probability changes. Positive impact = this feature is pushing
    risk UP for this SKU. Simple, model-agnostic and easy to defend to auditors (no black-box explainer needed)."""
    bundle = load()
    medians = bundle["metrics"]["feature_medians"]
    base_row = pd.DataFrame([feature_row])[FEATURES]
    p0 = float(bundle["model"].predict_proba(base_row)[:, 1][0])
    variants = []
    for f in FEATURES:
        r = base_row.copy()
        r[f] = medians[f]
        variants.append(r)
    pv = bundle["model"].predict_proba(pd.concat(variants, ignore_index=True))[:, 1]
    out = []
    for f, p in zip(FEATURES, pv):
        impact = p0 - float(p)
        out.append({"feature": f, "label": FEATURE_LABELS[f], "value": round(float(feature_row[f]), 3),
                    "portfolio_median": round(medians[f], 3), "impact": round(impact, 4)})
    out.sort(key=lambda r: -abs(r["impact"]))
    return out[:top_n]

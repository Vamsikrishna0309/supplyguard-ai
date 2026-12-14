"""Weekly demand forecast (12 weeks) for every SKU.

Approach: one *global* gradient-boosted model across all SKUs on scale-free features (each SKU's demand is
divided by its own recent mean). A global model learns seasonality and shock-recovery patterns from the whole
portfolio, which matters for SKUs with short or noisy history - common in generics after launches.
Forecasts are made recursively and come with an 80% interval derived from holdout residuals.

Benchmarked against the two forecasts planners typically use: 8-week moving average and seasonal naive.
"""
from __future__ import annotations

import json
import math

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor

from ..config import settings

MODEL_PATH = settings.artifacts_dir / "forecast_model.joblib"
LAGS = [1, 2, 3, 4, 8, 13]
FEATS = [f"lag{l}" for l in LAGS] + ["roll4", "roll13", "lag52", "woy_sin", "woy_cos", "area_code"]


def _woy(d) -> int:
    return pd.Timestamp(d).isocalendar().week


def _row(hist: np.ndarray, scale: float, woy: int, area_code: int) -> dict:
    r = {f"lag{l}": hist[-l] / scale for l in LAGS}
    r["roll4"] = float(np.mean(hist[-4:])) / scale
    r["roll13"] = float(np.mean(hist[-13:])) / scale
    r["lag52"] = (hist[-52] / scale) if len(hist) >= 52 else r["roll13"]
    r["woy_sin"] = math.sin(2 * math.pi * woy / 52)
    r["woy_cos"] = math.cos(2 * math.pi * woy / 52)
    r["area_code"] = area_code
    return r


def _dataset(series: dict[int, np.ndarray], weeks: list, areas: dict[int, int], end: int):
    X, y = [], []
    for pid, s in series.items():
        for t in range(26, end):
            hist = s[:t]
            scale = max(float(np.mean(hist[-13:])), 1.0)
            X.append(_row(hist, scale, _woy(weeks[t]), areas[pid]))
            y.append(s[t] / scale)
    return pd.DataFrame(X)[FEATS], np.array(y)


def _recursive(model, hist: np.ndarray, start_week_dates: list, area_code: int) -> np.ndarray:
    h = list(hist)
    out = []
    scale = max(float(np.mean(hist[-13:])), 1.0)
    for d in start_week_dates:
        x = pd.DataFrame([_row(np.array(h), scale, _woy(d), area_code)])[FEATS]
        yhat = max(float(model.predict(x)[0]) * scale, 0.0)
        out.append(yhat)
        h.append(yhat)
    return np.array(out)


def train(demand: pd.DataFrame, products: pd.DataFrame, horizon: int = 12) -> dict:
    weeks = sorted(demand["week_start"].unique())
    piv = demand.pivot(index="product_id", columns="week_start", values="demand_units").reindex(columns=weeks).fillna(0)
    series = {int(pid): piv.loc[pid].values.astype(float) for pid in piv.index}
    area_codes = {a: i for i, a in enumerate(sorted(products["therapeutic_area"].unique()))}
    areas = {int(r.id): area_codes[r.therapeutic_area] for r in products.itertuples()}
    n = len(weeks)
    origin = n - horizon

    X, y = _dataset(series, weeks, areas, origin)
    model = HistGradientBoostingRegressor(max_iter=300, learning_rate=0.05, max_leaf_nodes=31, min_samples_leaf=50,
                                          loss="squared_error", random_state=3)
    model.fit(X, y)

    # holdout: forecast the last `horizon` weeks from the origin and compare with simple benchmarks
    abs_err = {"model": 0.0, "moving_avg_8w": 0.0, "seasonal_naive": 0.0}
    total, rel_resid = 0.0, []
    for pid, s in series.items():
        actual = s[origin:]
        fc = _recursive(model, s[:origin], weeks[origin:], areas[pid])
        ma = np.full(horizon, np.mean(s[origin - 8:origin]))
        sn = s[origin - 52:origin - 52 + horizon]
        abs_err["model"] += np.abs(actual - fc).sum()
        abs_err["moving_avg_8w"] += np.abs(actual - ma).sum()
        abs_err["seasonal_naive"] += np.abs(actual - sn).sum()
        total += actual.sum()
        scale = max(np.mean(s[origin - 13:origin]), 1.0)
        rel_resid.extend(((actual - fc) / scale).tolist())
    wape = {k: round(float(v / max(total, 1)), 4) for k, v in abs_err.items()}
    q10, q90 = np.quantile(rel_resid, [0.1, 0.9])

    final = HistGradientBoostingRegressor(**model.get_params()).fit(*_dataset(series, weeks, areas, n))
    metrics = {
        "algorithm": "Global HistGradientBoostingRegressor (scale-free lags + seasonality), recursive multi-step",
        "holdout": f"Last {horizon} weeks of history, all SKUs",
        "wape": wape,
        "improvement_vs_moving_avg_pct": round(100 * (1 - wape["model"] / wape["moving_avg_8w"]), 1),
        "interval": {"q10_rel": float(q10), "q90_rel": float(q90)},
    }
    joblib.dump({"model": final, "metrics": metrics, "area_codes": area_codes}, MODEL_PATH)
    (settings.artifacts_dir / "forecast_metrics.json").write_text(json.dumps(metrics, indent=2))
    return metrics


_cache: dict = {}


def load() -> dict:
    mtime = MODEL_PATH.stat().st_mtime
    if _cache.get("mtime") != mtime:
        _cache.update(joblib.load(MODEL_PATH), mtime=mtime)
    return _cache


def forecast(history: np.ndarray, future_dates: list, therapeutic_area: str) -> dict:
    b = load()
    code = b["area_codes"].get(therapeutic_area, 0)
    hist = np.asarray(history, dtype=float)
    if len(hist) < 13:
        hist = np.concatenate([np.full(13 - len(hist), hist.mean() if len(hist) else 1.0), hist])
    mean = _recursive(b["model"], hist, future_dates, code)
    scale = max(float(np.mean(hist[-13:])), 1.0)
    iv = b["metrics"]["interval"]
    return {"mean": mean, "p10": np.maximum(mean + iv["q10_rel"] * scale, 0), "p90": mean + iv["q90_rel"] * scale}

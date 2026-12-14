"""Synthetic supply-network simulator for a US generics company with an outsourced (CMO) manufacturing model.

Why a simulator instead of random tables?  Backorder labels must *emerge* from realistic dynamics so the ML
model learns cause and effect rather than a formula we wrote. The simulator models:

* weekly demand with seasonality (allergy, respiratory, anti-infective), noise and competitor-exit demand shocks;
* a planner using a standard reorder-point policy on an 8-week moving average (what many SAP MRP setups do);
* CMOs with a hidden "stressed" state (capacity / compliance trouble) that is never given to the model.
  Stress causes PO slippage, batch rejections and more quality events - which the model can only see through
  observable proxies (late POs, OTIF, deviation counts), exactly like a real planner;
* QA quarantine and release lead time; batch rejections remove a lot entirely;
* alternate-CMO switching when the primary is late (only for dual-sourced SKUs).

All names other than generic molecule names are fictitious. Nothing here describes a real company.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date, timedelta

import numpy as np
import pandas as pd

from ..ml.features import CMODelivery, FeatureContext, POView, compute_features
from .catalog import API_COUNTRIES, CMO_LOCATIONS, GREEK, MOLECULES, QUALITY_EVENT_TEXT, SEASONALITY

PACKS = {"Tablet": [30, 90, 100, 500, 1000], "Capsule": [30, 100, 500], "Oral solution": [118, 473],
         "Cream": [15, 30, 80], "Ointment": [15, 22, 30], "Ophthalmic solution": [5, 10],
         "Injection": [1, 10, 25]}


@dataclass
class SimPO:
    idx: int
    sku: int
    cmo: int
    qty: int
    order_week: int
    promised_week: int
    arrival_week: int
    status: str = "open"   # open | received | rejected
    release_week: int | None = None


@dataclass
class SyntheticWorld:
    anchor: date
    n_weeks: int
    cmos: pd.DataFrame
    products: pd.DataFrame
    demand: pd.DataFrame
    pos: pd.DataFrame
    quality: pd.DataFrame
    inventory: pd.DataFrame
    training: pd.DataFrame
    meta: dict = field(default_factory=dict)

    def week_date(self, w: int) -> date:
        return self.anchor - timedelta(weeks=self.n_weeks - w)


def current_anchor(today: date | None = None) -> date:
    today = today or date.today()
    return today - timedelta(days=today.weekday())  # Monday of this week


def generate(seed: int = 42, n_skus: int = 240, n_weeks: int = 104, horizon: int = 8,
             anchor: date | None = None) -> SyntheticWorld:
    rng = np.random.default_rng(seed)
    anchor = anchor or current_anchor()

    def wdate(w: int) -> date:
        return anchor - timedelta(weeks=n_weeks - w)

    # ---------------- CMOs ----------------
    site_types = ["OSD"] * 12 + ["Liquid"] * 3 + ["Sterile"] * 3
    cmos = []
    for i, st in enumerate(site_types):
        city, country = CMO_LOCATIONS[rng.integers(len(CMO_LOCATIONS))]
        if st == "Sterile":
            city, country = [("Piscataway", "USA"), ("Hyderabad", "India"), ("Milan", "Italy")][i % 3]
        q = float(rng.beta(5, 2))
        if i in (3, 13):          # make a couple of structurally weaker sites so the demo has a story
            q = float(rng.uniform(0.15, 0.3))
        domestic = country in ("USA", "Canada")
        nominal = int(rng.integers(6, 10) if domestic else rng.integers(10, 15))
        cmos.append(dict(
            id=i + 1, code=f"CMO-{i + 1:02d}", name=f"CMO {GREEK[i]}", city=city, country=country, site_type=st,
            nominal_lead_weeks=nominal, qa_release_weeks=int(rng.integers(1, 4)),
            lead_cv=float(rng.uniform(0.06, 0.25)), quality=q,
            p_stress=0.004 + 0.03 * (1 - q), p_recover=float(rng.uniform(0.12, 0.22)),
            capacity_utilization=round(float(rng.uniform(0.62, 0.97)), 2),
        ))
    cmo_by_type = {t: [c for c in cmos if c["site_type"] == t] for t in set(site_types)}

    # ---------------- Products ----------------
    candidates = []
    for mol, form, area, strengths, st, seg in MOLECULES:
        for s in strengths:
            for pk in PACKS[form]:
                candidates.append((mol, form, area, s, st, seg, pk))
    rng.shuffle(candidates)
    chosen = candidates[: min(n_skus, len(candidates))]
    chosen.sort(key=lambda c: (c[0], c[3], c[6]))
    products = []
    for i, (mol, form, area, s, st, seg, pk) in enumerate(chosen):
        sterile = st == "Sterile"
        pack_factor = (pk / 100) ** 0.5 if form in ("Tablet", "Capsule") else 1.0  # bigger bottles: higher price, fewer units
        mu = float(np.exp(rng.normal(5.6 if not sterile else 4.3, 0.8))) / pack_factor
        base_price = {"Rx": 14.0, "OTC": 6.0, "Specialty": 70.0}[seg]
        net = float(np.exp(rng.normal(math.log(base_price), 0.6))) * pack_factor
        pool = cmo_by_type[st]
        primary = pool[rng.integers(len(pool))]
        others = [c for c in pool if c["id"] != primary["id"]]
        secondary = others[rng.integers(len(others))] if (others and rng.random() < 0.35) else None
        ncomp = int(rng.integers(1, 5) if seg == "Specialty" else rng.integers(2, 13))
        batch = int(max(100, round(mu * rng.uniform(3, 8), -2)))
        products.append(dict(
            id=i + 1, sku_code=f"SG-{10001 + i}", molecule=mol, strength=s, dosage_form=form, pack_size=int(pk),
            therapeutic_area=area, segment=seg, net_price=round(net, 2), wac_price=round(net * rng.uniform(1.8, 4.0), 2),
            unit_cost=round(net * rng.uniform(0.35, 0.65), 2), batch_size=batch,
            safety_stock_weeks=round(float(rng.uniform(1.5, 5.0)), 1), num_competitors=ncomp,
            api_country=API_COUNTRIES[rng.integers(len(API_COUNTRIES))],
            fts_contract=bool(rng.random() < 0.55), fts_penalty_pct=round(float(rng.uniform(0.25, 1.0)), 2),
            primary_cmo_id=primary["id"], secondary_cmo_id=secondary["id"] if secondary else None,
            _mu=mu, _order_cover=float(rng.uniform(6, 12)),
        ))
    n = len(products)
    cmo_idx = {c["id"]: c for c in cmos}

    # ---------------- Simulation state ----------------
    demand = np.zeros((n, n_weeks))
    shipped = np.zeros((n, n_weeks))
    shortfall = np.zeros((n, n_weeks))
    end_on_hand = np.zeros((n, n_weeks))
    stressed = {c["id"]: bool(rng.random() < 0.1) for c in cmos}
    shock_left = np.zeros(n, dtype=int)
    shock_mult = np.ones(n)
    on_hand = np.array([p["_mu"] * (p["safety_stock_weeks"] + 6) for p in products])
    pos: list[SimPO] = []
    open_by_sku: dict[int, list[SimPO]] = {i: [] for i in range(n)}
    quarantine_lots: dict[int, list[SimPO]] = {i: [] for i in range(n)}
    quality_rows: list[dict] = []
    cmo_deliveries: dict[int, list[CMODelivery]] = {c["id"]: [] for c in cmos}
    cmo_q_weeks: dict[int, list[int]] = {c["id"]: [] for c in cmos}
    cmo_crit_weeks: dict[int, list[int]] = {c["id"]: [] for c in cmos}
    sku_rej_weeks: dict[int, list[int]] = {i: [] for i in range(n)}

    def add_quality(cmo_id: int, w: int, etype: str, severity: str, sku: int | None):
        text = QUALITY_EVENT_TEXT[etype][rng.integers(len(QUALITY_EVENT_TEXT[etype]))]
        quality_rows.append(dict(cmo_id=cmo_id, product_id=(sku + 1) if sku is not None else None, week=w,
                                 event_type=etype, severity=severity, description=text))
        if severity == "Critical":
            cmo_crit_weeks[cmo_id].append(w)
        else:
            cmo_q_weeks[cmo_id].append(w)

    def place_po(sku: int, cmo_id: int, qty: int, w: int, initial: bool = False):
        c = cmo_idx[cmo_id]
        promised = w + c["nominal_lead_weeks"]
        lt = c["nominal_lead_weeks"] * float(np.exp(rng.normal(0, c["lead_cv"])))
        if stressed[cmo_id]:
            lt += float(rng.integers(2, 7))
        arrival = w + max(1, int(round(lt)))
        if initial:
            arrival = max(arrival, w + 1)
        po = SimPO(idx=len(pos), sku=sku, cmo=cmo_id, qty=int(qty), order_week=w, promised_week=promised,
                   arrival_week=arrival)
        pos.append(po)
        open_by_sku[sku].append(po)

    # seed pipeline so week 0 isn't empty
    for i, p in enumerate(products):
        c = cmo_idx[p["primary_cmo_id"]]
        k = int(rng.integers(1, 3))
        for j in range(k):
            place_po(i, c["id"], p["batch_size"] * max(1, int(round(p["_mu"] * 6 / p["batch_size"]))),
                     -int(rng.integers(1, c["nominal_lead_weeks"])), initial=True)

    for w in range(n_weeks):
        woy = wdate(w).isocalendar()[1]
        # CMO state transitions + background quality events
        for c in cmos:
            cid = c["id"]
            if stressed[cid]:
                if rng.random() < c["p_recover"]:
                    stressed[cid] = False
            elif rng.random() < c["p_stress"]:
                stressed[cid] = True
            lam = 0.12 + (0.9 if stressed[cid] else 0.0)
            for _ in range(rng.poisson(lam)):
                et = "Deviation" if rng.random() < 0.75 else "Complaint"
                add_quality(cid, w, et, "Major" if rng.random() < 0.3 else "Minor", None)
            if stressed[cid] and rng.random() < 0.035:
                add_quality(cid, w, "FDA 483", "Critical", None)

        for i, p in enumerate(products):
            # dynamic slippage of open POs while their CMO is stressed
            for po in open_by_sku[i]:
                if stressed[po.cmo] and po.arrival_week >= w and rng.random() < 0.45:
                    po.arrival_week += 1
            # 1) arrivals
            for po in [x for x in open_by_sku[i] if x.arrival_week == w]:
                open_by_sku[i].remove(po)
                cmo_deliveries[po.cmo].append(CMODelivery(w, w - po.promised_week))
                c = cmo_idx[po.cmo]
                p_rej = 0.012 + (0.16 if stressed[po.cmo] else 0.0) * (1.3 - c["quality"])
                if rng.random() < p_rej:
                    po.status = "rejected"
                    sku_rej_weeks[i].append(w)
                    add_quality(po.cmo, w, "Batch rejection", "Critical", i)
                else:
                    po.status = "received"
                    po.release_week = w + c["qa_release_weeks"] + (1 if stressed[po.cmo] else 0)
                    quarantine_lots[i].append(po)
            # 2) QA releases
            for lot in [x for x in quarantine_lots[i] if x.release_week == w]:
                quarantine_lots[i].remove(lot)
                on_hand[i] += lot.qty
            # 3) demand
            amp, peak = SEASONALITY.get(p["therapeutic_area"], (0.04, 1))
            season = 1 + amp * math.cos(2 * math.pi * (woy - peak) / 52)
            if shock_left[i] > 0:
                shock_left[i] -= 1
                if shock_left[i] == 0:
                    shock_mult[i] = 1.0
            elif rng.random() < 0.004 * 6 / (p["num_competitors"] + 2):
                shock_left[i] = int(rng.integers(6, 17))
                shock_mult[i] = float(rng.uniform(1.3, 2.0))
            lam_d = p["_mu"] * season * shock_mult[i] * rng.gamma(12, 1 / 12)
            d = float(rng.poisson(max(lam_d, 0.1)))
            s = min(on_hand[i], d)
            on_hand[i] -= s
            demand[i, w], shipped[i, w], shortfall[i, w] = d, s, d - s
            end_on_hand[i, w] = on_hand[i]
            # 4) planner reorder-point policy
            a8 = max(float(np.mean(demand[i, max(0, w - 7): w + 1])), 0.5)
            c = cmo_idx[p["primary_cmo_id"]]
            ip = on_hand[i] + sum(x.qty for x in quarantine_lots[i]) + sum(x.qty for x in open_by_sku[i])
            rop = a8 * (c["nominal_lead_weeks"] + c["qa_release_weeks"] + p["safety_stock_weeks"])
            if ip < rop:
                need = max(a8 * p["_order_cover"], rop - ip + a8 * p["_order_cover"] / 2)
                qty = int(math.ceil(need / p["batch_size"]) * p["batch_size"])
                target = c["id"]
                if p["secondary_cmo_id"]:
                    late = any(w - x.promised_week > 3 for x in open_by_sku[i] if x.cmo == c["id"])
                    if late and rng.random() < 0.6:
                        target = p["secondary_cmo_id"]
                place_po(i, target, qty, w)

    # ---------------- Training set (features at week t, label = backorder in t..t+h-1) ----------------
    rows = []
    ep_ratio = []
    for i, p in enumerate(products):
        sku_pos = [po for po in pos if po.sku == i]
        pc = p["primary_cmo_id"]
        cmo_obj = cmo_idx[pc]
        for t in range(16, n_weeks - horizon + 1):
            ctx = _context_at(t, i, p, cmo_obj, demand, end_on_hand, sku_pos, cmo_deliveries, cmo_q_weeks,
                              cmo_crit_weeks, sku_rej_weeks)
            f = compute_features(ctx)
            win_d = demand[i, t:t + horizon]
            win_s = shortfall[i, t:t + horizon]
            label = int(np.any(win_s > 0.05 * np.maximum(win_d, 1)))
            if label:
                a8 = max(float(np.mean(demand[i, t - 8:t])), 0.5)
                ep_ratio.append(float(win_s.sum() / a8))
            rows.append({"product_id": i + 1, "week": t, **f, "label": label})
    training = pd.DataFrame(rows)

    # ---------------- Final state (what the ERP shows today) ----------------
    inv_rows, po_rows = [], []
    for i, p in enumerate(products):
        quarantine_now = sum(l.qty for l in quarantine_lots[i])
        inv_rows.append(dict(product_id=i + 1, on_hand=int(on_hand[i]), quarantine=int(quarantine_now)))
    for po in pos:
        if po.order_week < 0 and po.arrival_week < 0:
            continue
        open_now = po.status == "open"
        po_rows.append(dict(
            po_number=f"45{po.idx + 100000:06d}", product_id=po.sku + 1, cmo_id=po.cmo, quantity=po.qty,
            order_date=wdate(po.order_week), promised_date=wdate(po.promised_week),
            received_date=None if open_now else wdate(po.arrival_week), status=po.status,
        ))
    dem_rows = [dict(product_id=i + 1, week_start=wdate(w), demand_units=int(demand[i, w]),
                     shipped_units=int(shipped[i, w]), end_on_hand=int(end_on_hand[i, w]))
                for i in range(n) for w in range(n_weeks)]
    q_rows = [dict(cmo_id=q["cmo_id"], product_id=q["product_id"], event_date=wdate(q["week"]) + timedelta(days=int(rng.integers(0, 5))),
                   event_type=q["event_type"], severity=q["severity"], description=q["description"]) for q in quality_rows]

    # inspection history (synthetic): stressed / weaker sites more likely to have VAI/OAI
    cmo_rows = []
    for c in cmos:
        outcome = "OAI" if c["quality"] < 0.35 else ("VAI" if c["quality"] < 0.7 else "NAI")
        last_insp = anchor - timedelta(days=int(rng.integers(60, 900)))
        cmo_rows.append({k: v for k, v in c.items() if k not in ("lead_cv", "quality", "p_stress", "p_recover")}
                        | {"last_inspection_date": last_insp, "inspection_outcome": outcome})

    meta = {
        "n_skus": n, "n_weeks": n_weeks, "anchor": anchor.isoformat(), "seed": seed,
        "positive_rate": float(training["label"].mean()),
        "shortfall_weeks_given_backorder": float(np.mean(ep_ratio)) if ep_ratio else 2.0,
        "hidden_stressed_cmos_now": [c["code"] for c in cmos if stressed[c["id"]]],
    }
    prod_df = pd.DataFrame([{k: v for k, v in p.items() if not k.startswith("_")} for p in products])
    return SyntheticWorld(anchor, n_weeks, pd.DataFrame(cmo_rows), prod_df, pd.DataFrame(dem_rows),
                          pd.DataFrame(po_rows), pd.DataFrame(q_rows), pd.DataFrame(inv_rows), training, meta)


def _context_at(t, i, p, cmo, demand, end_on_hand, sku_pos, cmo_deliveries, cmo_q_weeks, cmo_crit_weeks,
                sku_rej_weeks) -> FeatureContext:
    on_hand_t = end_on_hand[i, t - 1]
    quarantine = sum(po.qty for po in sku_pos
                     if po.status == "received" and po.arrival_week <= t - 1 and po.release_week is not None
                     and po.release_week >= t)
    open_pos = [POView(po.qty, po.order_week, po.promised_week) for po in sku_pos
                if po.order_week <= t - 1 and po.arrival_week >= t]
    return FeatureContext(
        t=t, demand_history=demand[i, :t], on_hand=float(on_hand_t), quarantine=float(quarantine), open_pos=open_pos,
        cmo_deliveries=[d for d in cmo_deliveries[cmo["id"]] if d.arrival_week < t],
        cmo_quality_event_weeks=cmo_q_weeks[cmo["id"]], cmo_critical_event_weeks=cmo_crit_weeks[cmo["id"]],
        sku_rejection_weeks=sku_rej_weeks[i], single_source=p["secondary_cmo_id"] is None,
        api_country=p["api_country"], nominal_lead_weeks=cmo["nominal_lead_weeks"],
        num_competitors=p["num_competitors"],
    )

"""Relational schema. Mirrors the objects a generics company already holds in SAP / QMS:
material master (products), vendors (CMOs), purchase orders, stock, demand history and quality events.
AI outputs (risk scores, recommendations) and governance records (approvals, audit trail) live alongside."""
from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(20))  # admin | planner | qa | executive
    password_hash: Mapped[str] = mapped_column(String(200))
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class CMO(Base):
    """Contract manufacturing organisation (vendor master + performance attributes)."""
    __tablename__ = "cmos"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(20), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    city: Mapped[str] = mapped_column(String(60))
    country: Mapped[str] = mapped_column(String(40))
    site_type: Mapped[str] = mapped_column(String(30))
    nominal_lead_weeks: Mapped[int] = mapped_column(Integer)
    qa_release_weeks: Mapped[int] = mapped_column(Integer)
    last_inspection_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    inspection_outcome: Mapped[str | None] = mapped_column(String(10), nullable=True)  # NAI | VAI | OAI
    capacity_utilization: Mapped[float] = mapped_column(Float)


class Product(Base):
    """Finished-goods SKU (material master)."""
    __tablename__ = "products"
    id: Mapped[int] = mapped_column(primary_key=True)
    sku_code: Mapped[str] = mapped_column(String(30), unique=True, index=True)
    molecule: Mapped[str] = mapped_column(String(80))
    strength: Mapped[str] = mapped_column(String(30))
    dosage_form: Mapped[str] = mapped_column(String(30))
    pack_size: Mapped[int] = mapped_column(Integer)
    therapeutic_area: Mapped[str] = mapped_column(String(40))
    segment: Mapped[str] = mapped_column(String(20))  # Rx | OTC | Specialty
    net_price: Mapped[float] = mapped_column(Float)   # average contract net price per pack (USD)
    wac_price: Mapped[float] = mapped_column(Float)
    unit_cost: Mapped[float] = mapped_column(Float)   # CMO transfer price per pack
    batch_size: Mapped[int] = mapped_column(Integer)
    safety_stock_weeks: Mapped[float] = mapped_column(Float)
    num_competitors: Mapped[int] = mapped_column(Integer)
    api_country: Mapped[str] = mapped_column(String(40))
    fts_contract: Mapped[bool] = mapped_column(Boolean)       # customer contract with failure-to-supply clause
    fts_penalty_pct: Mapped[float] = mapped_column(Float)     # penalty as % of shortfall value (synthetic assumption)
    primary_cmo_id: Mapped[int] = mapped_column(ForeignKey("cmos.id"))
    secondary_cmo_id: Mapped[int | None] = mapped_column(ForeignKey("cmos.id"), nullable=True)
    primary_cmo: Mapped[CMO] = relationship(foreign_keys=[primary_cmo_id])
    secondary_cmo: Mapped[CMO | None] = relationship(foreign_keys=[secondary_cmo_id])


class WeeklyDemand(Base):
    __tablename__ = "weekly_demand"
    __table_args__ = (UniqueConstraint("product_id", "week_start"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    week_start: Mapped[date] = mapped_column(Date, index=True)
    demand_units: Mapped[int] = mapped_column(Integer)
    shipped_units: Mapped[int] = mapped_column(Integer)
    end_on_hand: Mapped[int] = mapped_column(Integer)


class InventorySnapshot(Base):
    __tablename__ = "inventory"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), unique=True)
    as_of: Mapped[date] = mapped_column(Date)
    on_hand: Mapped[int] = mapped_column(Integer)        # released, saleable
    quarantine: Mapped[int] = mapped_column(Integer)     # received, awaiting QA release
    source: Mapped[str] = mapped_column(String(30), default="synthetic")


class PurchaseOrder(Base):
    __tablename__ = "purchase_orders"
    id: Mapped[int] = mapped_column(primary_key=True)
    po_number: Mapped[str] = mapped_column(String(20), unique=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    cmo_id: Mapped[int] = mapped_column(ForeignKey("cmos.id"), index=True)
    quantity: Mapped[int] = mapped_column(Integer)
    order_date: Mapped[date] = mapped_column(Date)
    promised_date: Mapped[date] = mapped_column(Date)
    received_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(20))  # open | received | rejected


class QualityEvent(Base):
    __tablename__ = "quality_events"
    id: Mapped[int] = mapped_column(primary_key=True)
    cmo_id: Mapped[int] = mapped_column(ForeignKey("cmos.id"), index=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id"), nullable=True)
    event_date: Mapped[date] = mapped_column(Date, index=True)
    event_type: Mapped[str] = mapped_column(String(30))  # Deviation | Complaint | OOS | Batch rejection | FDA 483
    severity: Mapped[str] = mapped_column(String(10))    # Minor | Major | Critical
    description: Mapped[str] = mapped_column(Text)


class RiskScore(Base):
    __tablename__ = "risk_scores"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), unique=True)
    scored_at: Mapped[datetime] = mapped_column(DateTime)
    model_version: Mapped[str] = mapped_column(String(40))
    prob_backorder: Mapped[float] = mapped_column(Float)
    risk_band: Mapped[str] = mapped_column(String(10))
    weeks_of_supply: Mapped[float] = mapped_column(Float)
    projected_stockout_week: Mapped[int | None] = mapped_column(Integer, nullable=True)
    projected_shortfall_units: Mapped[float] = mapped_column(Float)
    revenue_at_risk: Mapped[float] = mapped_column(Float)
    expected_exposure: Mapped[float] = mapped_column(Float)
    features: Mapped[dict] = mapped_column(JSON)
    drivers: Mapped[list] = mapped_column(JSON)


class Recommendation(Base):
    __tablename__ = "recommendations"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime)
    action_type: Mapped[str] = mapped_column(String(30))  # EXPEDITE | ALTERNATE_CMO | QA_PRIORITY | ALLOCATE | RAISE_SAFETY_STOCK
    title: Mapped[str] = mapped_column(String(200))
    rationale: Mapped[str] = mapped_column(Text)
    narrative_source: Mapped[str] = mapped_column(String(30))  # template | ollama:<model>
    params: Mapped[dict] = mapped_column(JSON)
    est_cost: Mapped[float] = mapped_column(Float)
    est_avoided_loss: Mapped[float] = mapped_column(Float)
    net_benefit: Mapped[float] = mapped_column(Float)
    approver_role: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending | approved | rejected
    decided_by: Mapped[str | None] = mapped_column(String(50), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    decision_comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    product: Mapped[Product] = relationship()


class AuditLog(Base):
    """Append-only, hash-chained audit trail: each row stores the SHA-256 of its content plus the previous hash,
    so any after-the-fact edit or deletion is detectable by /api/audit/verify."""
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    ts: Mapped[datetime] = mapped_column(DateTime, index=True)
    username: Mapped[str] = mapped_column(String(50))
    role: Mapped[str] = mapped_column(String(20))
    action: Mapped[str] = mapped_column(String(60))
    entity: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    details: Mapped[dict] = mapped_column(JSON)
    prev_hash: Mapped[str] = mapped_column(String(64))
    hash: Mapped[str] = mapped_column(String(64))


class ModelRun(Base):
    __tablename__ = "model_runs"
    id: Mapped[int] = mapped_column(primary_key=True)
    model_name: Mapped[str] = mapped_column(String(40))
    version: Mapped[str] = mapped_column(String(40))
    trained_at: Mapped[datetime] = mapped_column(DateTime)
    metrics: Mapped[dict] = mapped_column(JSON)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

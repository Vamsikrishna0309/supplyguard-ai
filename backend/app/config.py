"""Central configuration. Every setting can be overridden with an environment variable
so the same code runs on a laptop (SQLite, no LLM) and in Docker (PostgreSQL, optional Ollama)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent  # backend/


def _env(name: str, default: str) -> str:
    return os.environ.get(name, default)


@dataclass(frozen=True)
class Settings:
    app_name: str = "SupplyGuard AI"
    database_url: str = field(default_factory=lambda: _env("DATABASE_URL", f"sqlite:///{BASE_DIR / 'supplyguard.db'}"))
    artifacts_dir: Path = field(default_factory=lambda: Path(_env("ARTIFACTS_DIR", str(BASE_DIR / "artifacts"))))
    jwt_secret: str = field(default_factory=lambda: _env("JWT_SECRET", "dev-only-change-me-0f3c9a7e5b2d4c18a6e1"))
    jwt_minutes: int = field(default_factory=lambda: int(_env("JWT_MINUTES", "480")))
    seed: int = field(default_factory=lambda: int(_env("SEED", "42")))
    n_skus_target: int = field(default_factory=lambda: int(_env("N_SKUS", "240")))
    history_weeks: int = 104
    horizon_weeks: int = 8          # backorder-risk label horizon
    forecast_weeks: int = 12        # demand forecast / projection horizon
    high_risk_threshold: float = field(default_factory=lambda: float(_env("HIGH_RISK", "0.5")))
    medium_risk_threshold: float = field(default_factory=lambda: float(_env("MEDIUM_RISK", "0.25")))
    # Optional local LLM (Ollama). If unreachable, a deterministic template writer is used and labelled as such.
    llm_provider: str = field(default_factory=lambda: _env("LLM_PROVIDER", "auto"))  # auto | ollama | template
    ollama_url: str = field(default_factory=lambda: _env("OLLAMA_URL", "http://localhost:11434"))
    ollama_model: str = field(default_factory=lambda: _env("OLLAMA_MODEL", "llama3.1:8b"))
    auto_seed: bool = field(default_factory=lambda: _env("AUTO_SEED", "1") == "1")
    cors_origins: str = field(default_factory=lambda: _env("CORS_ORIGINS", "http://localhost:5173,http://localhost:8080"))


settings = Settings()
settings.artifacts_dir.mkdir(parents=True, exist_ok=True)

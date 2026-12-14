"""Narrative generation with a local LLM (Ollama) and a deterministic fallback.

Design rule: the LLM only *writes prose about numbers the system already computed*. It never decides an action,
a quantity or a dollar value. That keeps the decision path deterministic, testable and auditable (important in a
GxP-adjacent setting) and means the demo works with no internet and no paid API.

If Ollama is not running, a template writer produces the text and the UI labels it "template".
"""
from __future__ import annotations

import logging
import time

import httpx

from ..config import settings

log = logging.getLogger("supplyguard.llm")
_status = {"checked": 0.0, "ok": False}


def ollama_available() -> bool:
    if settings.llm_provider == "template":
        return False
    if time.time() - _status["checked"] < 60:
        return _status["ok"]
    ok = False
    try:
        r = httpx.get(f"{settings.ollama_url}/api/tags", timeout=0.8)
        names = [m.get("name", "") for m in r.json().get("models", [])]
        ok = any(n.startswith(settings.ollama_model.split(":")[0]) for n in names)
    except Exception:
        ok = False
    _status.update(checked=time.time(), ok=ok)
    return ok


def provider_name() -> str:
    return f"ollama:{settings.ollama_model}" if ollama_available() else "template"


SYSTEM = ("You are a pharmaceutical supply-chain analyst writing for executives. Use ONLY the facts provided. "
          "Do not invent numbers, products, companies or regulatory claims. Be concise and specific.")


def generate(prompt: str, fallback: str, max_tokens: int = 220) -> tuple[str, str]:
    if not ollama_available():
        return fallback, "template"
    try:
        r = httpx.post(f"{settings.ollama_url}/api/generate", timeout=45, json={
            "model": settings.ollama_model, "system": SYSTEM, "prompt": prompt, "stream": False,
            "options": {"temperature": 0.2, "num_predict": max_tokens},
        })
        r.raise_for_status()
        text = r.json().get("response", "").strip()
        if not text:
            raise ValueError("empty response")
        return text, f"ollama:{settings.ollama_model}"
    except Exception as e:  # never fail the user flow because of the LLM
        log.warning("llm fallback", extra={"error": str(e)})
        return fallback, "template"

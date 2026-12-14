from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_db
from ..security import current_user
from pydantic import BaseModel, Field

from ..services import analyst, analytics, llm, outlook

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"], dependencies=[Depends(current_user)])


@router.get("/summary")
def summary(db: Session = Depends(get_db)):
    return analytics.summary(db)


@router.get("/brief")
def brief(db: Session = Depends(get_db)):
    """Executive brief. Facts are computed by the system; the LLM (if running) only phrases them."""
    s = analytics.summary(db)
    k = s["kpis"]
    top = s["top_risks"][:3]
    cm = s["cmo_risk"][:2]
    fallback = (
        f"{k['high_risk']} of {k['skus_total']} SKUs carry a high modelled risk of stock-out in the next 8 weeks, "
        f"with ${k['expected_exposure_12w']/1e6:.2f}M probability-weighted exposure (lost margin plus failure-to-supply penalties) "
        f"over 12 weeks. Fill rate over the last 13 weeks is {k['fill_rate_13w']:.1f}% versus {k['fill_rate_prev_13w']:.1f}% in the prior 13. "
        f"Largest exposures: " + "; ".join(f"{t['name']} ({t['sku_code']}, {t['prob_backorder']:.0%})" for t in top) + ". "
        f"Highest-risk CMOs: " + ", ".join(f"{c['name']} (index {c['risk_index']:.0f}, OTIF {((c['otif_26w'] or 0)*100):.0f}%)" for c in cm) + ". "
        f"{k['pending_approvals']} mitigation actions await human approval."
    )
    facts = {"kpis": k, "top_risks": [{x: t[x] for x in ("name", "sku_code", "prob_backorder", "expected_exposure", "top_driver")} for t in top],
             "top_cmos": [{x: c[x] for x in ("name", "risk_index", "otif_26w", "critical_events_26w")} for c in cm]}
    text, source = llm.generate("Write a 4-sentence executive supply-risk brief from these facts (JSON): " + str(facts), fallback, 260)
    return {"text": text, "source": source}


@router.get("/outlook")
def exposure_outlook(db: Session = Depends(get_db)):
    """Week-by-week build-up of the probability-weighted 12-week exposure (same model inputs as the risk scores)."""
    return outlook.portfolio_outlook(db)


class AskIn(BaseModel):
    question: str = Field(min_length=2, max_length=300)


@router.post("/ask")
def ask(body: AskIn, db: Session = Depends(get_db)):
    """Grounded Q&A over portfolio data (rule-based intent router; returns rows, sources and the calculation)."""
    return analyst.ask(db, body.question)


@router.get("/ask/suggestions")
def suggestions():
    return {"suggestions": analyst.SUGGESTIONS}

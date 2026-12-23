"""FastAPI backend for the MLB Pitcher Salary Predictor."""
from __future__ import annotations

from datetime import datetime, timezone
import json
import logging
import math
import os
from pathlib import Path
from typing import Any, Dict, List, Optional
import urllib.request

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from model_service import PREDICTORS, SalaryEnsemble

DATA_DIR = Path(__file__).parent / "data"
PLAYERS_PATH = DATA_DIR / "players.json"
CATALOG_PATH = DATA_DIR / "catalog.json"
METRICS_PATH = DATA_DIR / "metrics.json"
LATEST_STATS_PATH = DATA_DIR / "latest_stats.json"
FEEDBACK_PATH = DATA_DIR / "feedback.json"

logger = logging.getLogger("pitcherval.feedback")

_CATALOG_CACHE: Optional[Dict[str, Any]] = None


def _get_catalog() -> Dict[str, Any]:
    global _CATALOG_CACHE
    if _CATALOG_CACHE is None:
        if CATALOG_PATH.exists():
            _CATALOG_CACHE = _load_json(CATALOG_PATH, {})
        else:
            players = _load_json(PLAYERS_PATH, [])
            _CATALOG_CACHE = {
                "counts": {
                    "holdout_2026": len(players),
                    "projected_2027": 0,
                    "archive": 0,
                    "unique_pitchers": len(players),
                },
                "holdout_2026": players,
                "projected_2027": [],
                "archive": [],
            }
    return _CATALOG_CACHE

app = FastAPI(title="PitcherVal — MLB Pitcher Salary Predictor API", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

ensemble = SalaryEnsemble()


def _load_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


class PredictRequest(BaseModel):
    prev_G: Optional[float] = 30
    prev_GS: Optional[float] = 28
    prev_W: Optional[float] = 11
    prev_L: Optional[float] = 8
    prev_SV: Optional[float] = 0
    prev_ip_true: Optional[float] = 165.0
    prev_IBB: Optional[float] = 1
    prev_HBP: Optional[float] = 5
    prev_BK: Optional[float] = 0
    prev_WP: Optional[float] = 4
    prev_GF: Optional[float] = 0
    prev_CG: Optional[float] = 0
    prev_SHO: Optional[float] = 0
    prev_ERA: Optional[float] = 3.60
    prev_WHIP: Optional[float] = 1.18
    prev_K9: Optional[float] = 9.2
    prev_BB9: Optional[float] = 2.6
    prev_HR9: Optional[float] = 1.05
    prev_starting_ratio: Optional[float] = None
    age: Optional[float] = 28
    prior_seasons: Optional[float] = 5
    last_salary_usd: Optional[float] = Field(default=None, ge=0)
    years_since_last_salary: Optional[float] = 1
    has_previous_year: Optional[float] = 1
    year: Optional[float] = 2026


@app.get("/health")
def health() -> Dict[str, Any]:
    catalog = _get_catalog()
    counts = catalog.get("counts", {})
    return {
        "status": "ok",
        "model_mode": "trained_joblib" if ensemble.is_trained_artifact else "fallback_heuristic",
        "players_count": counts.get("holdout_2026", 0),
        "catalog_counts": counts,
        "predictors_count": len(PREDICTORS),
        "has_latest_stats": LATEST_STATS_PATH.exists(),
    }


@app.get("/catalog-counts")
def catalog_counts() -> Dict[str, Any]:
    return _get_catalog().get("counts", {})


@app.get("/players")
def list_players(
    q: Optional[str] = Query(default=None, description="Search by player or team name"),
    role: Optional[str] = Query(default=None, description="Starter, Reliever, or Unknown"),
    experience: Optional[str] = Query(default=None, description="Rookie, Arbitration, or Free Agent"),
    dataset: Optional[str] = Query(
        default="holdout_2026",
        description="holdout_2026, projected_2027, archive, or all",
    ),
    sort: Optional[str] = Query(default="actual_desc", description="Sort order"),
) -> List[Dict[str, Any]]:
    catalog = _get_catalog()
    ds = (dataset or "holdout_2026").lower()

    if ds == "projected_2027":
        players = list(catalog.get("projected_2027", []))
    elif ds == "archive":
        players = list(catalog.get("archive", []))
    elif ds == "all":
        # One entry per unique pitcher: prefer projected_2027 -> holdout_2026 -> archive
        by_pid: Dict[str, Dict[str, Any]] = {}
        for key in ("archive", "holdout_2026", "projected_2027"):
            for item in catalog.get(key, []):
                by_pid[str(item.get("player_id"))] = item
        players = list(by_pid.values())
    else:
        players = list(catalog.get("holdout_2026", []))

    if q:
        ql = q.lower()
        players = [
            p for p in players
            if ql in p.get("name", "").lower() or ql in p.get("team", "").lower()
        ]
    if role:
        rl = role.lower()
        players = [p for p in players if p.get("role", "").lower() == rl]
    if experience:
        el = experience.lower()
        players = [p for p in players if p.get("experience", "").lower() == el]

    if sort == "predicted_desc":
        players.sort(key=lambda p: p.get("predicted_salary_usd") or 0, reverse=True)
    elif sort == "underpaid":
        players.sort(
            key=lambda p: (
                (p.get("predicted_salary_usd") or 0) - (p.get("actual_salary_usd") or 0)
                if p.get("actual_salary_usd") is not None
                else (p.get("predicted_salary_usd") or 0) - (p.get("last_salary_usd") or 0)
            ),
            reverse=True,
        )
    elif sort == "overpaid":
        players.sort(
            key=lambda p: (
                (p.get("predicted_salary_usd") or 0) - (p.get("actual_salary_usd") or 0)
                if p.get("actual_salary_usd") is not None
                else (p.get("predicted_salary_usd") or 0) - (p.get("last_salary_usd") or 0)
            ),
            reverse=False,
        )
    elif sort == "era_asc":
        players.sort(key=lambda p: p.get("era") if p.get("era") is not None else 999)
    else:
        players.sort(
            key=lambda p: p.get("actual_salary_usd")
            if p.get("actual_salary_usd") is not None
            else (p.get("predicted_salary_usd") or 0),
            reverse=True,
        )

    return players


@app.get("/players/{player_id}")
def get_player(player_id: str) -> Dict[str, Any]:
    catalog = _get_catalog()
    for key in ("projected_2027", "holdout_2026", "archive"):
        for p in catalog.get(key, []):
            if str(p.get("player_id")) == player_id:
                return p
    raise HTTPException(status_code=404, detail="Player not found")


@app.get("/metrics")
def get_metrics() -> Dict[str, Any]:
    return _load_json(METRICS_PATH, {})


@app.get("/latest-stats")
def get_latest_stats() -> Dict[str, Any]:
    data = _load_json(LATEST_STATS_PATH, None)
    if data is None:
        return {"updated_at": None, "season": None, "count": 0, "pitchers": []}
    return data


class FeedbackRequest(BaseModel):
    name: Optional[str] = Field(default=None, max_length=80)
    contact: Optional[str] = Field(default=None, max_length=120)
    category: str = Field(default="General Feedback", max_length=40)
    message: str = Field(..., min_length=3, max_length=1000)
    website: Optional[str] = Field(default=None, max_length=100)  # honeypot


@app.post("/feedback")
def submit_feedback(payload: FeedbackRequest) -> Dict[str, Any]:
    # Ignore bots filling the hidden honeypot field
    if payload.website:
        return {"status": "ok", "id": "ignored"}

    entry = {
        "id": datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S%f"),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "category": payload.category.strip() or "General Feedback",
        "name": (payload.name or "").strip() or "Anonymous",
        "contact": (payload.contact or "").strip() or None,
        "message": payload.message.strip(),
    }

    items = _load_json(FEEDBACK_PATH, [])
    if not isinstance(items, list):
        items = []
    items.append(entry)
    FEEDBACK_PATH.parent.mkdir(parents=True, exist_ok=True)
    with FEEDBACK_PATH.open("w", encoding="utf-8") as f:
        json.dump(items, f, indent=2, ensure_ascii=False)

    # Also emit a structured log line so submissions remain visible in Render Logs
    logger.warning("FEEDBACK_RECEIVED %s", json.dumps(entry, ensure_ascii=False))

    # Optional email forwarding via FormSubmit (set FEEDBACK_TO_EMAIL in Render env vars)
    emailed = False
    to_email = os.getenv("FEEDBACK_TO_EMAIL", "").strip()
    if to_email:
        try:
            email_payload = json.dumps(
                {
                    "_subject": f"[PitcherVal Feedback] {entry['category']} from {entry['name']}",
                    "_template": "table",
                    "Category": entry["category"],
                    "Name": entry["name"],
                    "Contact": entry["contact"] or "—",
                    "Message": entry["message"],
                    "Submitted (UTC)": entry["created_at"],
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                f"https://formsubmit.co/ajax/{to_email}",
                data=email_payload,
                headers={
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                    "Origin": os.getenv("FRONTEND_ORIGIN", "https://mlb-pitcher-salary-prediction.vercel.app"),
                    "Referer": os.getenv("FRONTEND_ORIGIN", "https://mlb-pitcher-salary-prediction.vercel.app") + "/",
                    "User-Agent": "PitcherVal-Backend/1.0",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                emailed = resp.status == 200
        except Exception as exc:
            logger.warning("FEEDBACK_EMAIL_FAILED %s", exc)

    return {"status": "ok", "id": entry["id"], "created_at": entry["created_at"], "emailed": emailed}


@app.get("/feedback")
def list_feedback() -> List[Dict[str, Any]]:
    items = _load_json(FEEDBACK_PATH, [])
    if not isinstance(items, list):
        return []
    return list(reversed(items))


@app.post("/predict")
def predict_salary(payload: PredictRequest) -> Dict[str, Any]:
    data = payload.model_dump()
    last_sal = data.pop("last_salary_usd")

    has_prev_sal = last_sal is not None and last_sal > 0
    data["has_previous_salary"] = 1.0 if has_prev_sal else 0.0
    data["last_log_salary"] = math.log(last_sal) if has_prev_sal else None

    prior_seasons = payload.prior_seasons if payload.prior_seasons is not None else 0.0
    data["has_prior_season"] = 1.0 if prior_seasons > 0 else 0.0

    if data.get("prev_starting_ratio") is None:
        g = payload.prev_G or 0.0
        gs = payload.prev_GS or 0.0
        data["prev_starting_ratio"] = (gs / g) if g > 0 else None

    rf_usd, xgb_usd, ens_usd = ensemble.predict(data)
    return {
        "rf_predicted_usd": round(rf_usd, 2),
        "xgb_predicted_usd": round(xgb_usd, 2),
        "ensemble_predicted_usd": round(ens_usd, 2),
        "log_salary": round(math.log(max(ens_usd, 1.0)), 4),
        "model_mode": "trained_joblib" if ensemble.is_trained_artifact else "fallback_heuristic",
    }

"""FastAPI backend for the MLB Pitcher Salary Predictor."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
import json
import logging
import math
from pathlib import Path
import time
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from model_service import POS_GROUPS, POS_PREDICTORS, PREDICTORS, PositionEnsemble, SalaryEnsemble

DATA_DIR = Path(__file__).parent / "data"
PLAYERS_PATH = DATA_DIR / "players.json"
CATALOG_PATH = DATA_DIR / "catalog.json"
METRICS_PATH = DATA_DIR / "metrics.json"
POS_PLAYERS_PATH = DATA_DIR / "pos_players.json"
POS_CATALOG_PATH = DATA_DIR / "pos_catalog.json"
POS_METRICS_PATH = DATA_DIR / "pos_metrics.json"
LATEST_STATS_PATH = DATA_DIR / "latest_stats.json"

logger = logging.getLogger("pitcherval.feedback")

_CATALOG_CACHE: Optional[Dict[str, Any]] = None
_POS_CATALOG_CACHE: Optional[Dict[str, Any]] = None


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


def _get_pos_catalog() -> Dict[str, Any]:
    global _POS_CATALOG_CACHE
    if _POS_CATALOG_CACHE is None:
        if POS_CATALOG_PATH.exists():
            _POS_CATALOG_CACHE = _load_json(POS_CATALOG_PATH, {})
        else:
            players = _load_json(POS_PLAYERS_PATH, [])
            _POS_CATALOG_CACHE = {
                "counts": {
                    "holdout_2026": len(players),
                    "projected_2027": 0,
                    "archive": 0,
                    "unique_players": len(players),
                },
                "holdout_2026": players,
                "projected_2027": [],
                "archive": [],
            }
    return _POS_CATALOG_CACHE

ALLOWED_ORIGINS = [
    "https://mlb-pitcher-salary-prediction.vercel.app",
    "https://mlb-player-salary-prediction.vercel.app",
    "https://how-much-is-he-worth.vercel.app",
    "http://localhost:5173",
]

app = FastAPI(title="How much is he worth? — MLB Player Salary Prediction API", version="3.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Accept"],
)

# Simple in-memory rate limit for POST /feedback (max 5 submissions per 10 min per IP)
_FEEDBACK_HITS: Dict[str, List[float]] = defaultdict(list)
_FEEDBACK_WINDOW_SEC = 600
_FEEDBACK_MAX_PER_WINDOW = 5

ensemble = SalaryEnsemble()
pos_ensemble = PositionEnsemble()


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
    prev_WAR: Optional[float] = None
    war_3yr_sum: Optional[float] = None
    war_3yr_avg: Optional[float] = None
    war_trend: Optional[float] = None
    career_WAR: Optional[float] = None


@app.get("/health")
def health() -> Dict[str, Any]:
    catalog = _get_catalog()
    counts = catalog.get("counts", {})
    pos_counts = _get_pos_catalog().get("counts", {})
    return {
        "status": "ok",
        "model_mode": "trained_joblib" if ensemble.is_trained_artifact else "fallback_heuristic",
        "pos_model_mode": "trained_joblib" if pos_ensemble.is_trained_artifact else "fallback_heuristic",
        "players_count": counts.get("holdout_2026", 0),
        "catalog_counts": counts,
        "pos_catalog_counts": pos_counts,
        "predictors_count": len(PREDICTORS),
        "pos_predictors_count": len(POS_PREDICTORS),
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
    elif sort == "war_desc":
        players.sort(key=lambda p: p.get("prev_war") if p.get("prev_war") is not None else -99, reverse=True)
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
def submit_feedback(payload: FeedbackRequest, request: Request) -> Dict[str, Any]:
    # Ignore bots filling the hidden honeypot field
    if payload.website:
        return {"status": "ok", "id": "ignored"}

    client_ip = (request.headers.get("x-forwarded-for") or "").split(",")[0].strip() or (
        request.client.host if request.client else "unknown"
    )
    now = time.time()
    recent = [t for t in _FEEDBACK_HITS[client_ip] if now - t < _FEEDBACK_WINDOW_SEC]
    if len(recent) >= _FEEDBACK_MAX_PER_WINDOW:
        raise HTTPException(status_code=429, detail="Too many submissions. Please try again later.")
    recent.append(now)
    _FEEDBACK_HITS[client_ip] = recent

    entry_id = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S%f")
    created_at = datetime.now(timezone.utc).isoformat()
    category = payload.category.strip() or "General Feedback"

    # Log only non-PII metadata; full message is delivered privately via Web3Forms to owner email
    logger.warning(
        "FEEDBACK_RECEIVED id=%s category=%s created_at=%s",
        entry_id,
        category,
        created_at,
    )
    return {"status": "ok", "id": entry_id, "created_at": created_at}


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

    # Auto-compute derived WAR trend if user filled prev_WAR + war_3yr_avg
    if data.get("war_trend") is None and data.get("prev_WAR") is not None and data.get("war_3yr_avg") is not None:
        data["war_trend"] = data["prev_WAR"] - data["war_3yr_avg"]

    rf_usd, xgb_usd, ens_usd = ensemble.predict(data)
    return {
        "rf_predicted_usd": round(rf_usd, 2),
        "xgb_predicted_usd": round(xgb_usd, 2),
        "ensemble_predicted_usd": round(ens_usd, 2),
        "log_salary": round(math.log(max(ens_usd, 1.0)), 4),
        "model_mode": "trained_joblib" if ensemble.is_trained_artifact else "fallback_heuristic",
    }


class PosPredictRequest(BaseModel):
    pos_group: Optional[str] = "OF"
    age: Optional[float] = 28
    prior_seasons: Optional[float] = 5
    year: Optional[float] = 2026
    last_salary_usd: Optional[float] = Field(default=None, ge=0)
    years_since_last_salary: Optional[float] = 1
    has_previous_year: Optional[float] = 1
    prev_G: Optional[float] = 140
    prev_PA: Optional[float] = 580
    prev_AB: Optional[float] = 515
    prev_R: Optional[float] = 80
    prev_H: Optional[float] = 140
    prev_2B: Optional[float] = 28
    prev_3B: Optional[float] = 2
    prev_HR: Optional[float] = 24
    prev_RBI: Optional[float] = 78
    prev_SB: Optional[float] = 8
    prev_CS: Optional[float] = 2
    prev_BB: Optional[float] = 55
    prev_IBB: Optional[float] = 3
    prev_SO: Optional[float] = 125
    prev_HBP: Optional[float] = 5
    prev_TB: Optional[float] = 244
    prev_SF: Optional[float] = 4
    prev_AVG: Optional[float] = 0.272
    prev_OBP: Optional[float] = 0.345
    prev_SLG: Optional[float] = 0.474
    prev_OPS: Optional[float] = 0.819
    ops_3yr_avg: Optional[float] = None
    hr_3yr_sum: Optional[float] = None
    pa_3yr_sum: Optional[float] = None
    career_PA: Optional[float] = None
    career_H: Optional[float] = None
    career_HR: Optional[float] = None
    career_R: Optional[float] = None
    career_RBI: Optional[float] = None
    career_SB: Optional[float] = None
    prev_fld_inn: Optional[float] = None
    prev_assists: Optional[float] = None
    prev_putouts: Optional[float] = None
    prev_errors: Optional[float] = None
    prev_dp: Optional[float] = None
    prev_fld_pct: Optional[float] = None
    prev_rf9: Optional[float] = None


@app.get("/pos-players")
def list_pos_players(
    q: Optional[str] = Query(default=None),
    pos_group: Optional[str] = Query(default=None),
    experience: Optional[str] = Query(default=None),
    dataset: Optional[str] = Query(default="holdout_2026"),
    sort: Optional[str] = Query(default="actual_desc"),
) -> List[Dict[str, Any]]:
    catalog = _get_pos_catalog()
    ds = (dataset or "holdout_2026").lower()

    if ds == "projected_2027":
        players = list(catalog.get("projected_2027", []))
    elif ds == "archive":
        players = list(catalog.get("archive", []))
    elif ds == "all":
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
    if pos_group:
        pgl = pos_group.upper()
        players = [p for p in players if str(p.get("pos_group", "")).upper() == pgl]
    if experience:
        el = experience.lower()
        players = [p for p in players if p.get("experience", "").lower() == el]

    if sort == "predicted_desc":
        players.sort(key=lambda p: p.get("predicted_salary_usd") or 0, reverse=True)
    elif sort == "war_desc":
        players.sort(key=lambda p: p.get("prev_war") if p.get("prev_war") is not None else -99, reverse=True)
    elif sort == "ops_desc":
        players.sort(key=lambda p: p.get("ops") if p.get("ops") is not None else -1, reverse=True)
    elif sort == "hr_desc":
        players.sort(key=lambda p: p.get("hr") if p.get("hr") is not None else -1, reverse=True)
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
    else:
        players.sort(
            key=lambda p: p.get("actual_salary_usd")
            if p.get("actual_salary_usd") is not None
            else (p.get("predicted_salary_usd") or 0),
            reverse=True,
        )

    return players


@app.get("/pos-metrics")
def get_pos_metrics() -> Dict[str, Any]:
    return _load_json(POS_METRICS_PATH, {})


@app.post("/pos-predict")
def predict_pos_salary(payload: PosPredictRequest) -> Dict[str, Any]:
    data = payload.model_dump()
    last_sal = data.pop("last_salary_usd")
    pg_sel = (data.pop("pos_group") or "OF").upper()

    has_prev_sal = last_sal is not None and last_sal > 0
    data["has_previous_salary"] = 1.0 if has_prev_sal else 0.0
    data["last_log_salary"] = math.log(last_sal) if has_prev_sal else None
    prior_seasons = payload.prior_seasons if payload.prior_seasons is not None else 0.0
    data["has_prior_season"] = 1.0 if prior_seasons > 0 else 0.0

    # Derive rate/delta features cleanly
    pa = payload.prev_PA or 0.0
    avg = payload.prev_AVG
    slg = payload.prev_SLG
    data["prev_ISO"] = (slg - avg) if (slg is not None and avg is not None) else None
    data["prev_BB_rate"] = (payload.prev_BB / pa) if (pa > 0 and payload.prev_BB is not None) else None
    data["prev_K_rate"] = (payload.prev_SO / pa) if (pa > 0 and payload.prev_SO is not None) else None
    data["prev_HR_rate"] = (payload.prev_HR / pa) if (pa > 0 and payload.prev_HR is not None) else None
    data["prev_SB_net"] = (payload.prev_SB or 0.0) - (payload.prev_CS or 0.0)
    data["ops_trend"] = (
        (payload.prev_OPS - payload.ops_3yr_avg)
        if (payload.prev_OPS is not None and payload.ops_3yr_avg is not None)
        else None
    )

    for pg in POS_GROUPS:
        data[f"pos_{pg}"] = 1.0 if pg_sel == pg else 0.0

    rf_usd, xgb_usd, ens_usd = pos_ensemble.predict(data)
    return {
        "rf_predicted_usd": round(rf_usd, 2),
        "xgb_predicted_usd": round(xgb_usd, 2),
        "ensemble_predicted_usd": round(ens_usd, 2),
        "log_salary": round(math.log(max(ens_usd, 1.0)), 4),
        "model_mode": "trained_joblib" if pos_ensemble.is_trained_artifact else "fallback_heuristic",
    }

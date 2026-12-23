"""FastAPI backend for the MLB Pitcher Salary Predictor."""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from model_service import PREDICTORS, SalaryEnsemble

DATA_DIR = Path(__file__).parent / "data"
PLAYERS_PATH = DATA_DIR / "players.json"
METRICS_PATH = DATA_DIR / "metrics.json"
LATEST_STATS_PATH = DATA_DIR / "latest_stats.json"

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
    players = _load_json(PLAYERS_PATH, [])
    return {
        "status": "ok",
        "model_mode": "trained_joblib" if ensemble.is_trained_artifact else "fallback_heuristic",
        "players_count": len(players),
        "predictors_count": len(PREDICTORS),
        "has_latest_stats": LATEST_STATS_PATH.exists(),
    }


@app.get("/players")
def list_players(
    q: Optional[str] = Query(default=None, description="Search by player or team name"),
    role: Optional[str] = Query(default=None, description="Starter, Reliever, or Unknown"),
    experience: Optional[str] = Query(default=None, description="Rookie, Arbitration, or Free Agent"),
    sort: Optional[str] = Query(default="actual_desc", description="Sort order"),
) -> List[Dict[str, Any]]:
    players = _load_json(PLAYERS_PATH, [])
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
        # Predicted > Actual means model thinks player is worth more than paid (surplus value)
        players.sort(
            key=lambda p: (p.get("predicted_salary_usd") or 0) - (p.get("actual_salary_usd") or 0),
            reverse=True,
        )
    elif sort == "overpaid":
        players.sort(
            key=lambda p: (p.get("predicted_salary_usd") or 0) - (p.get("actual_salary_usd") or 0),
            reverse=False,
        )
    elif sort == "era_asc":
        players.sort(key=lambda p: p.get("era") if p.get("era") is not None else 999)
    else:
        players.sort(key=lambda p: p.get("actual_salary_usd") or 0, reverse=True)

    return players


@app.get("/players/{player_id}")
def get_player(player_id: str) -> Dict[str, Any]:
    players = _load_json(PLAYERS_PATH, [])
    for p in players:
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

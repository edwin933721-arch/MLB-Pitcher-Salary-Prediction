"""FastAPI backend for the MLB Pitcher Salary Predictor."""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from model_service import SalaryEnsemble

DATA_DIR = Path(__file__).parent / "data"
PLAYERS_PATH = DATA_DIR / "players.json"
METRICS_PATH = DATA_DIR / "metrics.json"

app = FastAPI(title="MLB Pitcher Salary Predictor API", version="1.0.0")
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
    prev_G: float = 30
    prev_GS: float = 20
    prev_W: float = 8
    prev_L: float = 7
    prev_SV: float = 0
    prev_IPouts: float = 360
    prev_H: float = 110
    prev_R: float = 55
    prev_ER: float = 50
    prev_HR: float = 15
    prev_BB: float = 40
    prev_IBB: float = 1
    prev_SO: float = 120
    prev_HBP: float = 5
    prev_BK: float = 0
    prev_WP: float = 4
    prev_GF: float = 2
    prev_CG: float = 0
    prev_SHO: float = 0
    age: float = 27
    prior_seasons: float = 4
    last_salary_usd: Optional[float] = Field(default=None, ge=0)
    years_since_last_salary: float = 1
    has_previous_year: float = 1
    year: float = 2026


@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "model_mode": "trained_joblib" if ensemble.is_trained_artifact else "fallback_heuristic",
    }


@app.get("/players")
def list_players(
    q: Optional[str] = Query(default=None, description="Search by player name"),
    role: Optional[str] = Query(default=None, description="Starter or Reliever"),
    experience: Optional[str] = Query(default=None, description="Rookie, Arbitration, or Free Agent"),
) -> List[Dict[str, Any]]:
    players = _load_json(PLAYERS_PATH, [])
    if q:
        ql = q.lower()
        players = [p for p in players if ql in p.get("name", "").lower()]
    if role:
        rl = role.lower()
        players = [p for p in players if p.get("role", "").lower() == rl]
    if experience:
        el = experience.lower()
        players = [p for p in players if p.get("experience", "").lower() == el]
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


@app.post("/predict")
def predict_salary(payload: PredictRequest) -> Dict[str, Any]:
    data = payload.model_dump()
    last_sal = data.pop("last_salary_usd")
    data["has_previous_salary"] = 1.0 if (last_sal and last_sal > 0) else 0.0
    data["last_log_salary"] = math.log(last_sal) if (last_sal and last_sal > 0) else 0.0
    data["has_prior_season"] = 1.0 if payload.prior_seasons > 0 else 0.0

    rf_usd, xgb_usd, ens_usd = ensemble.predict(data)
    return {
        "rf_predicted_usd": round(rf_usd, 2),
        "xgb_predicted_usd": round(xgb_usd, 2),
        "ensemble_predicted_usd": round(ens_usd, 2),
        "log_salary": round(math.log(max(ens_usd, 1.0)), 4),
        "model_mode": "trained_joblib" if ensemble.is_trained_artifact else "fallback_heuristic",
    }

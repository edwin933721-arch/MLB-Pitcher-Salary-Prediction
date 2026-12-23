"""Model loading and prediction helpers for the MLB Pitcher Salary Predictor (v2 WAR-Enhanced).

Loads the trained 50/50 Random Forest + XGBoost pipelines (`backend/models/final_rf.joblib`
and `backend/models/final_xgb.joblib`) using the 32 ex-ante predictors (base 27 from
`Predicting_Salary.ipynb` + 5 Baseball-Reference WAR features: `prev_WAR`, `war_3yr_sum`,
`war_3yr_avg`, `war_trend`, `career_WAR`).
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

import numpy as np
import pandas as pd

MODELS_DIR = Path(__file__).parent / "models"
RF_PATH = MODELS_DIR / "final_rf.joblib"
XGB_PATH = MODELS_DIR / "final_xgb.joblib"

# Exact 32 predictors: base 27 from Predicting_Salary.ipynb + 5 strictly ex-ante WAR features
PREDICTORS = [
    "prev_G", "prev_GS", "prev_W", "prev_L", "prev_SV", "prev_ip_true",
    "prev_IBB", "prev_HBP", "prev_BK", "prev_WP", "prev_GF", "prev_CG",
    "prev_SHO",
    "prev_ERA", "prev_WHIP", "prev_K9", "prev_BB9", "prev_HR9",
    "prev_starting_ratio",
    "age", "prior_seasons", "last_log_salary", "years_since_last_salary",
    "has_previous_salary", "has_prior_season", "has_previous_year", "year",
    "prev_WAR", "war_3yr_sum", "war_3yr_avg", "war_trend", "career_WAR",
]


def _to_float_or_nan(val: Any) -> float:
    if val is None or val == "":
        return float("nan")
    try:
        fv = float(val)
        return float("nan") if (math.isnan(fv) or math.isinf(fv)) else fv
    except (TypeError, ValueError):
        return float("nan")


class SalaryEnsemble:
    def __init__(self) -> None:
        self.rf_model = None
        self.xgb_model = None
        self.is_trained_artifact = False
        self._try_load()

    def _try_load(self) -> None:
        if RF_PATH.exists() and XGB_PATH.exists():
            import joblib

            self.rf_model = joblib.load(RF_PATH)
            self.xgb_model = joblib.load(XGB_PATH)
            self.is_trained_artifact = True

    def predict(self, features: Dict[str, Optional[float]]) -> Tuple[float, float, float]:
        """Return (rf_usd, xgb_usd, ensemble_usd) using the exact 32 features."""
        row_data = {col: _to_float_or_nan(features.get(col)) for col in PREDICTORS}
        row = pd.DataFrame([row_data], columns=PREDICTORS)

        if self.is_trained_artifact:
            rf_usd = float(np.exp(self.rf_model.predict(row)[0]))
            xgb_usd = float(np.exp(self.xgb_model.predict(row)[0]))
            return rf_usd, xgb_usd, 0.5 * (rf_usd + xgb_usd)

        # Fallback heuristic only if joblib artifacts are missing
        last_log = row_data["last_log_salary"]
        has_prev = row_data["has_previous_salary"]
        prior_seasons = 0.0 if math.isnan(row_data["prior_seasons"]) else row_data["prior_seasons"]
        era = 4.20 if math.isnan(row_data["prev_ERA"]) else row_data["prev_ERA"]
        perf_factor = max(0.75, min(1.35, 1.0 + (4.20 - era) * 0.06))

        if has_prev == 1 and not math.isnan(last_log) and last_log > 0:
            base_usd = math.exp(last_log)
        elif prior_seasons < 3:
            base_usd = 780_000.0
        elif prior_seasons < 6:
            base_usd = 3_500_000.0
        else:
            base_usd = 10_000_000.0

        rf_usd = max(780_000.0, base_usd * perf_factor * 0.98)
        xgb_usd = max(780_000.0, base_usd * perf_factor * 1.02)
        return rf_usd, xgb_usd, 0.5 * (rf_usd + xgb_usd)

"""Model loading and prediction helpers for the MLB Pitcher Salary Predictor.

Loads the exported 50/50 Random Forest + XGBoost pipelines from
`backend/models/final_rf.joblib` and `backend/models/final_xgb.joblib`
when available. If those artifacts have not been exported from the
Colab notebook yet, falls back to a transparent heuristic estimator so
the API and UI work out of the box.
"""
from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, Tuple

MODELS_DIR = Path(__file__).parent / "models"
RF_PATH = MODELS_DIR / "final_rf.joblib"
XGB_PATH = MODELS_DIR / "final_xgb.joblib"

PREDICTORS = [
    "prev_G", "prev_GS", "prev_W", "prev_L", "prev_SV", "prev_IPouts",
    "prev_H", "prev_R", "prev_ER", "prev_HR", "prev_BB", "prev_IBB",
    "prev_SO", "prev_HBP", "prev_BK", "prev_WP", "prev_GF", "prev_CG",
    "prev_SHO",
    "age", "prior_seasons", "last_log_salary", "years_since_last_salary",
    "has_previous_salary", "has_prior_season", "has_previous_year", "year",
]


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

    def predict(self, features: Dict[str, float]) -> Tuple[float, float, float]:
        """Return (rf_usd, xgb_usd, ensemble_usd)."""
        if self.is_trained_artifact:
            import pandas as pd

            row = pd.DataFrame([{col: features.get(col, 0.0) for col in PREDICTORS}])
            rf_usd = float(math.exp(self.rf_model.predict(row)[0]))
            xgb_usd = float(math.exp(self.xgb_model.predict(row)[0]))
            return rf_usd, xgb_usd, 0.5 * (rf_usd + xgb_usd)

        # Fallback heuristic (used only until joblib artifacts are dropped in)
        last_sal = features.get("last_log_salary")
        has_prev = features.get("has_previous_salary", 0)
        prior_seasons = features.get("prior_seasons", 0)
        ip = features.get("prev_IPouts", 0) / 3.0
        so = features.get("prev_SO", 0)
        er = features.get("prev_ER", 0)

        era = (er * 9.0 / ip) if ip > 0 else 4.50
        perf_factor = max(0.75, min(1.35, 1.0 + (4.20 - era) * 0.06 + (so - 60) * 0.001))

        if has_prev and last_sal and last_sal > 0:
            base_usd = math.exp(last_sal)
        elif prior_seasons < 3:
            base_usd = 780_000.0
        elif prior_seasons < 6:
            base_usd = 3_500_000.0
        else:
            base_usd = 10_000_000.0

        rf_usd = max(780_000.0, base_usd * perf_factor * 0.98)
        xgb_usd = max(780_000.0, base_usd * perf_factor * 1.02)
        return rf_usd, xgb_usd, 0.5 * (rf_usd + xgb_usd)

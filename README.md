# PitcherVal — MLB Pitcher Salary Predictor

Web app built from `Predicting Salary.ipynb` using a **50/50 Random Forest + XGBoost** ex-ante (`t-1 → t`) salary prediction ensemble.

## Structure
- `backend/` — FastAPI service exposing `/health`, `/players`, `/players/{id}`, `/predict`, and `/metrics`.
- `frontend/` — React + Vite dashboard with Player Explorer, Salary Calculator, and Model & Metrics views.
- `pipeline/` — Automated MLB Stats API fetcher (`fetch_mlb_stats.py`).
- `.github/workflows/update-data.yml` — Daily GitHub Actions cron job that refreshes pitching stats and commits `backend/data/latest_stats.json`.

## Plugging in your trained model
Export `final_rf` and `final_xgb` from `Predicting Salary.ipynb`:
```python
import joblib
joblib.dump(final_rf, "final_rf.joblib")
joblib.dump(final_xgb, "final_xgb.joblib")
```
Place both files in `backend/models/`. Until then, the API uses a fallback heuristic estimator so you can test the UI immediately.

## Local run
```bash
# Backend
cd backend && pip install -r requirements.txt && uvicorn main:app --reload

# Frontend
cd frontend && npm install && npm run dev
```

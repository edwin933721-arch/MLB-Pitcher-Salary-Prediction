# MLB Pitcher Salary Forecasting (2001–2026)

A supervised regression pipeline for forecasting Major League Baseball (MLB) pitcher salaries using strictly *ex-ante* ($t-1$) pitching performance, lagged compensation, service time, and career efficiency metrics.

---

## 1. Problem Statement & Business Case

In MLB, player compensation is a club's largest controllable expenditure, yet pitcher salaries span nearly two orders of magnitude—from league-minimum pre-arbitration contracts (~$200K in 2000; ~$780K in 2026) to elite free-agent deals exceeding $30M–$42M annually.

### Who Benefits
* **MLB Front Offices & Baseball Operations Analysts:** Gain an objective quantitative benchmark to forecast upcoming payroll obligations, prepare salary-arbitration comparables, and identify surplus-value ("underpaid") vs. over-extended ("overpaid") arms before each season.
* **Player Agents & Union Representatives:** Establish fair market valuations grounded in prior compensation anchors, cumulative track records, and recent platform performance.

### Success Criteria
Following Magel & Hoffman (2015), a practically useful pitcher salary model should explain at least **68% of the variance in log-salary ($R^2 \ge 0.68$)** out-of-sample. Moving from contemporaneous explanation to **strictly ex-ante forecasting**, this project targets **$\text{Log } R^2 > 0.85$** on modern out-of-time validation seasons (2020–2025) while explicitly diagnosing nominal dollar errors in the upper tail ($\ge \$20\text{M}$).

---

## 2. Prediction Task & Evaluation Metrics

* **Task:** Supervised Regression across three structural formulations:
  1. **Yearly Forecasting Model ($t-1 \rightarrow t$):** Uses prior-season pitching stats, lagged salary, service time, age, and career efficiency rates.
  2. **Rolling Cumulative Model:** Uses expanding career statistics accumulated strictly through season $t-1$.
  3. **Career Snapshot Model:** Aggregates each pitcher's career profile to evaluate cross-sectional valuation structure.
* **Target Variable:** $\ln(\text{Salary}_{i,t})$ in nominal U.S. dollars. Raw salaries are heavily right-skewed ($\text{skewness} = 2.66$, median $\$1.03\text{M}$ vs. mean $\$3.32\text{M}$); the log transformation stabilizes residual variance across service-time tiers.
* **Dual-Space Evaluation:**
  * **Log Space ($\text{Log } R^2$, $\text{Log RMSE}$, $\text{Log MAE}$):** Penalizes multiplicative percentage errors uniformly across pre-arbitration, arbitration, and free-agent tiers.
  * **Nominal Dollar Space ($\text{Dollar } R^2$, $\text{Dollar RMSE}$, $\text{Dollar MAE}$, $\text{Dollar Bias}$):** Captures asymmetric financial risk at the top of the market, where pitchers earning over $20M represent only 3.2% of validation observations yet drive roughly half of total squared dollar error.

---

## 3. Data Sources

> **Note:** Raw datasets (`.csv` and `.xlsx` files) are **not included** in this repository due to file size and third-party licensing considerations. Please obtain them from the sources below to reproduce the pipeline.

| Expected Filename | Description | Coverage | Suggested Source |
| :--- | :--- | :--- | :--- |
| `People.csv` | Lahman / Chadwick biographical metadata (`playerID`, `bbrefID`, `birthYear`, `debut`) | 20,673 players | [Lahman Baseball Database](https://www.seanlahman.com/baseball-archive/statistics/) / [Chadwick Bureau](https://github.com/chadwickbureau/baseballdatabank) |
| `Pitching (1).csv` | Historical seasonal pitching records | 1871–2020 (49,430 raw rows; 44,723 player-seasons pre-2021) | Lahman Baseball Database |
| `pitcher_data.xlsx` | Modern seasonal pitching exports | 2021–2026 (6,663 raw rows; 5,239 player-seasons) | [Baseball-Reference](https://www.baseball-reference.com/) |
| `MLB-Salaries 2000-26.xlsx` | Annual MLB compensation, listed position, and MLB Service Time (`MLS`) | 2000–2026 (27,423 raw rows; 23,409 valid; 11,906 pitcher rows) | Spotrac / USA Today / Cot's Baseball Contracts |

---

## 4. Data Pipeline & Preprocessing

The notebook produces `cleaned_pitcher_dataset.csv` (`49,060` player-seasons, `10,733` unique pitchers, `10,414` matched salary records across `2,423` pitchers) via the following steps:

1. **Unicode Name Normalization & Aliasing:** Standardizes names via NFKD normalization (stripping diacritics, punctuation, and generational suffixes like `Jr.`, `Sr.`, `II`, `III`) and flips `"Last, First"` salary names to match `People.csv` and Baseball-Reference IDs.
2. **Conflict & Ambiguity Removal:** Excludes 358 pitchers whose names map to multiple players or produce conflicting salaries/questionable position labels within the same season, ensuring **0 duplicate player-seasons**.
3. **Multi-Team Stint Consolidation:** Aggregates historical stints by `(player_id, year)` and selects the combined row (`3TM` over `2TM`) for traded pitchers in the modern dataset.
4. **Exact Innings Conversion:** Converts baseball notation (`.1` = $1/3$, `.2` = $2/3$ inning) to integer outs (`IPouts`) before computing true decimal innings (`ip_true`), `ERA`, and `WHIP`.
5. **Ex-Ante Feature Engineering & Leakage Prevention:**
   * All cumulative career totals, lagged salaries (`last_salary`, `last_log_salary`), `years_since_last_salary`, `prior_seasons`, and `prior_service_time` are shifted strictly to $t-1$.
   * Explicit missingness flags (`has_previous_salary`, `has_prior_season`, `has_previous_year`) preserve structural differences between rookies/returnees and veterans.
   * Multicollinearity pruning removes 6 redundant cumulative/rate columns (`career_R`, `career_ER`, `career_H`, `career_BB`, `career_HR`, `career_WHIP`), reducing predictors from 39 to **33 features** (and **27 features** for the Yearly $t-1$ model).

---

## 5. Key EDA Highlights

* **Overall Salary Coverage (2000–2026):** **56.1%** of pitcher-seasons match a valid salary record, rising sharply with experience (10.4% for pitchers with 0 prior games vs. 82.96% for 200+ prior games).
* **Eliminating Survivorship Bias:** No longevity filter (e.g., active in 2021–2026) is applied, preventing artificial inflation of pre-arbitration salary estimates.
* **Experience Cliffs:** Compensation stays near league minimum during pre-arbitration (years 0–2), jumps in arbitration (years 3–5), and widens sharply in free agency (years 6+).
* **Role Gap:** Starting pitchers (`GS / G >= 0.5`, $n = 3,945$) average **$5.39M** (median **$2.40M**), while relievers ($n = 6,011$) average **$1.96M** (median **$0.80M**).
* **Structured Missingness:** In the training set, `last_log_salary` is missing in **21.39%** of rows (1,500 observations), mostly reflecting rookies or pitchers returning from injury/minor-league gaps.

---

## 6. Chronological Train / Validation / Test Split

To prevent look-ahead bias from league-wide payroll inflation, the final modeling dataset (**10,194 pitcher-seasons**, **2,421 unique pitchers**, 2001–2026) is split chronologically:

| Split | Years | Observations | Purpose |
| :--- | :--- | :--- | :--- |
| **Train** | `<= 2019` | 7,014 | Model fitting, feature screening, hyperparameter tuning |
| **Validation** | `2020–2025` | 2,722 | Out-of-time model selection and ensembling |
| **Holdout Test** | `2026` | 458 | Strictly isolated final evaluation |

---

## 7. Quickstart

### Requirements
* Python 3.9+
* `pandas`, `numpy`, `matplotlib`, `seaborn`, `openpyxl`

### Setup & Running the Pipeline
1. **Clone the repository:**
   ```bash
   git clone <your-repo-url>
   cd <your-repo-name>
---

## 8. Team & Contributors

* **Edwin (Yung Yuan) Lee** — [@<your-github-username>](https://github.com/<your-github-username>)
* **Aarav Taneja** 
* **Foluso Adesanya**

---

## 9. Web App (`PitcherVal`)

Interactive web app built from `Predicting_Salary.ipynb` using a **50/50 Random Forest + XGBoost** ensemble:

- `backend/` — FastAPI service exposing `/health`, `/players`, `/players/{id}`, `/predict`, and `/metrics`.
- `frontend/` — React + Vite dashboard with Player Explorer, Salary Calculator, and Model & Metrics views.
- `pipeline/` — Automated MLB Stats API fetcher (`fetch_mlb_stats.py`).
- `.github/workflows/update-data.yml` — Daily GitHub Actions cron job that refreshes pitching stats and commits `backend/data/latest_stats.json`.

### Plugging in your trained model
Export `final_rf` and `final_xgb` from `Predicting_Salary.ipynb` and place them in `backend/models/`:
```python
import joblib
joblib.dump(final_rf, "final_rf.joblib")
joblib.dump(final_xgb, "final_xgb.joblib")
```
Until then, the API uses a fallback heuristic estimator so you can test the UI immediately.

### Local run
```bash
# Backend
cd backend && pip install -r requirements.txt && uvicorn main:app --reload

# Frontend
cd frontend && npm install && npm run dev
```

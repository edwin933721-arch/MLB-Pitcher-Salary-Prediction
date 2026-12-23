import React, { useEffect, useState } from "react";

const API_BASE = import.meta.env.VITE_API_URL || "/api";

const fmtUSD = (val) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(val || 0);

const INITIAL_FORM = {
  age: 27,
  prior_seasons: 4,
  year: 2026,
  last_salary_usd: 4500000,
  prev_G: 30,
  prev_GS: 28,
  prev_W: 11,
  prev_L: 8,
  prev_SV: 0,
  prev_IPouts: 480,
  prev_ER: 62,
  prev_SO: 165,
  prev_BB: 44,
  prev_HR: 18,
};

export default function App() {
  const [tab, setTab] = useState("explorer");
  const [players, setPlayers] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [experience, setExperience] = useState("");
  const [form, setForm] = useState(INITIAL_FORM);
  const [prediction, setPrediction] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (role) params.set("role", role);
    if (experience) params.set("experience", experience);
    fetch(`${API_BASE}/players?${params.toString()}`)
      .then((r) => r.json())
      .then(setPlayers)
      .catch(() => setPlayers([]));
  }, [search, role, experience]);

  useEffect(() => {
    fetch(`${API_BASE}/metrics`)
      .then((r) => r.json())
      .then(setMetrics)
      .catch(() => setMetrics(null));
  }, []);

  const handlePredict = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      setPrediction(await res.json());
    } finally {
      setLoading(false);
    }
  };

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: Number(value) }));
  };

  return (
    <div className="container">
      <header>
        <div>
          <h1>PitcherVal</h1>
          <p className="subtitle">
            Ex-ante MLB Pitcher Salary Predictor (50/50 Random Forest + XGBoost Ensemble)
          </p>
        </div>
        <div className="tabs">
          <button className={`tab ${tab === "explorer" ? "active" : ""}`} onClick={() => setTab("explorer")}>
            Player Explorer
          </button>
          <button className={`tab ${tab === "calculator" ? "active" : ""}`} onClick={() => setTab("calculator")}>
            Salary Calculator
          </button>
          <button className={`tab ${tab === "metrics" ? "active" : ""}`} onClick={() => setTab("metrics")}>
            Model & Metrics
          </button>
        </div>
      </header>

      {tab === "explorer" && (
        <div className="card">
          <div className="controls">
            <input
              placeholder="Search pitcher..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">All Roles</option>
              <option value="Starter">Starter</option>
              <option value="Reliever">Reliever</option>
            </select>
            <select value={experience} onChange={(e) => setExperience(e.target.value)}>
              <option value="">All Experience Tiers</option>
              <option value="Rookie">Rookie</option>
              <option value="Arbitration">Arbitration</option>
              <option value="Free Agent">Free Agent</option>
            </select>
          </div>
          <table>
            <thead>
              <tr>
                <th>Player</th>
                <th>Role</th>
                <th>Tier</th>
                <th>ERA</th>
                <th>Actual</th>
                <th>Predicted</th>
                <th>Diff</th>
              </tr>
            </thead>
            <tbody>
              {players.map((p) => {
                const diff = (p.predicted_salary_usd || 0) - (p.actual_salary_usd || 0);
                return (
                  <tr key={p.player_id}>
                    <td>
                      <strong>{p.name}</strong> ({p.team})
                    </td>
                    <td>{p.role}</td>
                    <td>{p.experience}</td>
                    <td>{p.era}</td>
                    <td>{fmtUSD(p.actual_salary_usd)}</td>
                    <td>{fmtUSD(p.predicted_salary_usd)}</td>
                    <td className={diff >= 0 ? "pos" : "neg"}>
                      {diff >= 0 ? "+" : ""}
                      {fmtUSD(diff)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === "calculator" && (
        <div className="card">
          <form onSubmit={handlePredict}>
            <div className="grid">
              {Object.entries(form).map(([key, val]) => (
                <label key={key}>
                  {key}
                  <input
                    type="number"
                    step="any"
                    value={val}
                    onChange={(e) => updateField(key, e.target.value)}
                  />
                </label>
              ))}
            </div>
            <button className="btn" type="submit" disabled={loading}>
              {loading ? "Predicting..." : "Predict Salary"}
            </button>
          </form>

          {prediction && (
            <div className="kpi-row">
              <div className="kpi">
                <div className="kpi-label">Ensemble Prediction</div>
                <div className="kpi-value">{fmtUSD(prediction.ensemble_predicted_usd)}</div>
              </div>
              <div className="kpi">
                <div className="kpi-label">Random Forest</div>
                <div className="kpi-value">{fmtUSD(prediction.rf_predicted_usd)}</div>
              </div>
              <div className="kpi">
                <div className="kpi-label">XGBoost</div>
                <div className="kpi-value">{fmtUSD(prediction.xgb_predicted_usd)}</div>
              </div>
              <div className="kpi">
                <div className="kpi-label">Log Salary (ln USD)</div>
                <div className="kpi-value">{prediction.log_salary}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "metrics" && (
        <div className="card">
          <h2>Model Overview</h2>
          <p className="subtitle">
            Strictly ex-ante forecasting (`t-1 → t`) of `ln(Salary)` back-transformed to nominal USD.
          </p>
          {metrics?.dataset && (
            <div className="kpi-row">
              <div className="kpi">
                <div className="kpi-label">Training Observations</div>
                <div className="kpi-value">{metrics.dataset.train_observations.toLocaleString()}</div>
              </div>
              <div className="kpi">
                <div className="kpi-label">Holdout Test Observations</div>
                <div className="kpi-value">{metrics.dataset.test_observations.toLocaleString()}</div>
              </div>
              <div className="kpi">
                <div className="kpi-label">Predictors</div>
                <div className="kpi-value">{metrics.dataset.predictors}</div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

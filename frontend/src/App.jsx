import React, { useEffect, useMemo, useState } from "react";

const API_BASE = import.meta.env.VITE_API_URL || "/api";
const WEB3FORMS_KEY = "b20c8a7d-fb72-4f90-a06f-a089b8a14d7d";

const fmtUSD = (val) =>
  val == null
    ? "—"
    : new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
      }).format(val);

const fmtM = (val) => (val == null ? "—" : `$${(val / 1e6).toFixed(2)}M`);

const INITIAL_FORM = {
  age: 28,
  prior_seasons: 5,
  year: 2026,
  last_salary_usd: 4500000,
  years_since_last_salary: 1,
  has_previous_year: 1,
  prev_G: 30,
  prev_GS: 28,
  prev_W: 11,
  prev_L: 8,
  prev_SV: 0,
  prev_ip_true: 165,
  prev_GF: 0,
  prev_CG: 0,
  prev_SHO: 0,
  prev_IBB: 1,
  prev_HBP: 5,
  prev_BK: 0,
  prev_WP: 4,
  prev_ERA: 3.45,
  prev_WHIP: 1.15,
  prev_K9: 9.4,
  prev_BB9: 2.5,
  prev_HR9: 1.0,
};

const SECTION_FIELDS = [
  {
    title: "Profile & Contract History",
    fields: [
      ["age", "Age"],
      ["prior_seasons", "Prior MLB Seasons"],
      ["year", "Target Season Year"],
      ["last_salary_usd", "Previous Salary (USD)"],
      ["years_since_last_salary", "Years Since Last Salary"],
      ["has_previous_year", "Pitched Prior Year (1/0)"],
    ],
  },
  {
    title: "Workload & Role (t-1)",
    fields: [
      ["prev_G", "Games (G)"],
      ["prev_GS", "Starts (GS)"],
      ["prev_ip_true", "Innings Pitched (IP)"],
      ["prev_W", "Wins (W)"],
      ["prev_L", "Losses (L)"],
      ["prev_SV", "Saves (SV)"],
      ["prev_GF", "Games Finished (GF)"],
      ["prev_CG", "Complete Games (CG)"],
      ["prev_SHO", "Shutouts (SHO)"],
    ],
  },
  {
    title: "Efficiency & Discipline (t-1)",
    fields: [
      ["prev_ERA", "ERA"],
      ["prev_WHIP", "WHIP"],
      ["prev_K9", "K / 9"],
      ["prev_BB9", "BB / 9"],
      ["prev_HR9", "HR / 9"],
      ["prev_IBB", "Intentional Walks (IBB)"],
      ["prev_HBP", "Hit By Pitch (HBP)"],
      ["prev_WP", "Wild Pitches (WP)"],
      ["prev_BK", "Balks (BK)"],
    ],
  },
];

const FEATURE_LABELS = {
  last_log_salary: "Last Salary (log)",
  prior_seasons: "Prior MLB Seasons",
  prev_starting_ratio: "Starting Ratio (GS/G)",
  year: "Season Year",
  prev_GS: "Games Started",
  prev_ip_true: "Innings Pitched",
  age: "Age",
  prev_W: "Wins",
  prev_G: "Games",
  prev_ERA: "ERA",
  prev_WHIP: "WHIP",
  prev_K9: "K / 9",
  prev_BB9: "BB / 9",
  prev_HR9: "HR / 9",
  prev_SV: "Saves",
  prev_GF: "Games Finished",
  prev_L: "Losses",
  prev_HBP: "HBP",
  prev_WP: "Wild Pitches",
  prev_IBB: "IBB",
  years_since_last_salary: "Yrs Since Salary",
  has_previous_salary: "Has Prev Salary",
  has_prior_season: "Has Prior Season",
  has_previous_year: "Pitched Last Yr",
  prev_CG: "Complete Games",
  prev_SHO: "Shutouts",
  prev_BK: "Balks",
};

const PAGE_SIZE = 25;

export default function App() {
  const [tab, setTab] = useState("explorer");
  const [health, setHealth] = useState(null);
  const [players, setPlayers] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [loadingPlayers, setLoadingPlayers] = useState(true);

  const [search, setSearch] = useState("");
  const [dataset, setDataset] = useState("holdout_2026");
  const [role, setRole] = useState("");
  const [experience, setExperience] = useState("");
  const [sort, setSort] = useState("actual_desc");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  const [form, setForm] = useState(INITIAL_FORM);
  const [formLabel, setFormLabel] = useState("Custom Pitcher");
  const [prediction, setPrediction] = useState(null);
  const [loadingPred, setLoadingPred] = useState(false);

  const [robDim, setRobDim] = useState("Salary Bracket");
  const [showGuideBanner, setShowGuideBanner] = useState(true);

  const [fbName, setFbName] = useState("");
  const [fbContact, setFbContact] = useState("");
  const [fbCategory, setFbCategory] = useState("Feature Idea");
  const [fbMessage, setFbMessage] = useState("");
  const [fbWebsite, setFbWebsite] = useState("");
  const [fbSending, setFbSending] = useState(false);
  const [fbDone, setFbDone] = useState(false);
  const [fbError, setFbError] = useState("");

  useEffect(() => {
    fetch(`${API_BASE}/health`)
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setHealth(null));
    fetch(`${API_BASE}/metrics`)
      .then((r) => r.json())
      .then(setMetrics)
      .catch(() => setMetrics(null));
  }, []);

  useEffect(() => {
    setLoadingPlayers(true);
    const params = new URLSearchParams();
    params.set("dataset", dataset);
    if (search) params.set("q", search);
    if (role) params.set("role", role);
    if (experience) params.set("experience", experience);
    if (sort) params.set("sort", sort);

    fetch(`${API_BASE}/players?${params.toString()}`)
      .then((r) => r.json())
      .then((rows) => {
        setPlayers(Array.isArray(rows) ? rows : []);
        setPage(1);
      })
      .catch(() => setPlayers([]))
      .finally(() => setLoadingPlayers(false));
  }, [dataset, search, role, experience, sort]);

  const ensembleMetrics = useMemo(
    () => metrics?.test_results?.find((m) => m.model === "Nominal Ensemble"),
    [metrics]
  );

  const totalPages = Math.max(1, Math.ceil(players.length / PAGE_SIZE));
  const pagedPlayers = players.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const summaryStats = useMemo(() => {
    if (!players.length) return null;
    const withActual = players.filter((p) => p.actual_salary_usd != null);
    const avgActual = withActual.length
      ? withActual.reduce((s, p) => s + p.actual_salary_usd, 0) / withActual.length
      : null;
    const avgPred = players.reduce((s, p) => s + (p.predicted_salary_usd || 0), 0) / players.length;
    return { avgActual, avgPred };
  }, [players]);

  const counts = health?.catalog_counts || {
    holdout_2026: 458,
    projected_2027: 819,
    archive: 1963,
    unique_pitchers: 2677,
  };

  const datasetLabel = (ds) => {
    if (ds === "projected_2027") return "2027 Projected";
    if (ds === "archive") return "Archive (In-Sample)";
    return "2026 Holdout";
  };

  const updateField = (key, value) => {
    setForm((prev) => ({
      ...prev,
      [key]: value === "" ? null : Number(value),
    }));
  };

  const loadPlayerIntoCalculator = (player) => {
    const f = player.features || {};
    const next = { ...INITIAL_FORM };
    Object.keys(next).forEach((k) => {
      if (k === "last_salary_usd") {
        next[k] = player.last_salary_usd ?? "";
      } else if (f[k] !== undefined && f[k] !== null) {
        next[k] = f[k];
      } else if (k === "age" && player.age != null) {
        next[k] = player.age;
      } else if (k === "prior_seasons" && player.prior_seasons != null) {
        next[k] = player.prior_seasons;
      }
    });
    setForm(next);
    const refText =
      player.actual_salary_usd != null
        ? `${player.year} actual: ${fmtUSD(player.actual_salary_usd)}`
        : `${player.year} projection (last salary: ${fmtUSD(player.last_salary_usd)})`;
    setFormLabel(`${player.name} (${player.team}, ${refText})`);
    setPrediction({
      ensemble_predicted_usd: player.predicted_salary_usd,
      rf_predicted_usd: player.rf_predicted_usd,
      xgb_predicted_usd: player.xgb_predicted_usd,
      log_salary: Number(Math.log(Math.max(player.predicted_salary_usd || 1, 1)).toFixed(4)),
      model_mode: health?.model_mode || "trained_joblib",
    });
    setTab("calculator");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handlePredict = async (e) => {
    e.preventDefault();
    setLoadingPred(true);
    try {
      const payload = { ...form };
      if (payload.last_salary_usd === "" || payload.last_salary_usd === 0) {
        payload.last_salary_usd = null;
      }
      const res = await fetch(`${API_BASE}/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setPrediction(await res.json());
    } finally {
      setLoadingPred(false);
    }
  };

  const isRealModel = health?.model_mode === "trained_joblib";
  const topFeatures = metrics?.feature_importances?.slice(0, 12) || [];
  const maxImp = topFeatures[0]?.avg_importance || 1;
  const robDims = Object.keys(metrics?.robustness || {});

  return (
    <div className="container">
      <header>
        <div className="brand">
          <div className="brand-row">
            <h1>PitcherVal</h1>
            <span className={`badge ${isRealModel ? "live" : ""}`}>
              {isRealModel ? "● Real RF + XGBoost Model" : "Connecting model..."}
            </span>
            <span className="badge">{counts.unique_pitchers.toLocaleString()} unique pitchers (2001–2027)</span>
          </div>
          <p className="subtitle">
            Ex-ante MLB Pitcher Salary Forecasting (`t-1 → t`) · 27 Predictors · Trained on 9,736 pitcher-seasons (2001–2025)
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
          <button className={`tab ${tab === "guide" ? "active" : ""}`} onClick={() => setTab("guide")}>
            How to Use
          </button>
          <button className={`tab ${tab === "feedback" ? "active" : ""}`} onClick={() => setTab("feedback")}>
            Feedback
          </button>
        </div>
      </header>

      {tab === "explorer" && (
        <>
          {showGuideBanner && (
            <div className="guide-banner">
              <span>
                <strong>Quick Start:</strong> Explore <strong>{counts.unique_pitchers.toLocaleString()} MLB pitchers</strong> across 2026 Holdout, 2027 Projections, and the 2001–2025 Archive — click any row to inspect or run a what-if forecast.
              </span>
              <div className="btn-row">
                <button className="btn-ghost" onClick={() => setTab("guide")}>
                  Full Guide
                </button>
                <button className="btn-ghost" onClick={() => setShowGuideBanner(false)}>
                  Dismiss
                </button>
              </div>
            </div>
          )}
          <div className="kpi-grid">
            <div className="kpi highlight">
              <div className="kpi-label">Holdout Log R²</div>
              <div className="kpi-value">{ensembleMetrics ? ensembleMetrics.log_r2.toFixed(4) : "—"}</div>
              <div className="kpi-sub">Target ≥ 0.68 (Magel & Hoffman)</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">Ensemble RMSE</div>
              <div className="kpi-value">{ensembleMetrics ? fmtM(ensembleMetrics.rmse_usd) : "—"}</div>
              <div className="kpi-sub">vs. $3.72M prev-salary baseline</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">Showing Pitchers</div>
              <div className="kpi-value">{players.length.toLocaleString()}</div>
              <div className="kpi-sub">
                {summaryStats?.avgActual != null
                  ? `Avg actual: ${fmtM(summaryStats.avgActual)}`
                  : "Forward-looking 2027 forecasts"}
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-label">Avg Predicted</div>
              <div className="kpi-value">{summaryStats ? fmtM(summaryStats.avgPred) : "—"}</div>
              <div className="kpi-sub">50/50 RF + XGBoost</div>
            </div>
          </div>

          {selected && (
            <div className="detail-drawer">
              <div className="detail-head">
                <div>
                  <h2 style={{ marginBottom: "0.2rem" }}>
                    {selected.name} <span className="pill">{selected.team}</span>
                  </h2>
                  <p className="subtitle">
                    {selected.role} · {selected.experience} · Age {selected.age ?? "—"} · {selected.prior_seasons} prior seasons
                  </p>
                </div>
                <div className="btn-row">
                  <button className="btn" onClick={() => loadPlayerIntoCalculator(selected)}>
                    Run What-If in Calculator
                  </button>
                  <button className="btn-ghost" onClick={() => setSelected(null)}>
                    Close
                  </button>
                </div>
              </div>
              <div className="kpi-grid" style={{ marginBottom: 0 }}>
                <div className="kpi">
                  <div className="kpi-label">
                    {selected.actual_salary_usd != null ? `${selected.year} Actual` : "Latest Known Salary"}
                  </div>
                  <div className="kpi-value">
                    {fmtUSD(selected.actual_salary_usd ?? selected.last_salary_usd)}
                  </div>
                  <div className="kpi-sub">
                    {selected.dataset ? datasetLabel(selected.dataset) : `${selected.year}`}
                    {selected.actual_salary_usd != null ? ` · Prev: ${fmtUSD(selected.last_salary_usd)}` : ""}
                  </div>
                </div>
                <div className="kpi highlight">
                  <div className="kpi-label">
                    {selected.dataset === "projected_2027" ? "2027 Projected" : "Ensemble Predicted"}
                  </div>
                  <div className="kpi-value">{fmtUSD(selected.predicted_salary_usd)}</div>
                  {(() => {
                    const base = selected.actual_salary_usd ?? selected.last_salary_usd;
                    if (base == null) return <div className="kpi-sub">No prior salary on file</div>;
                    const delta = selected.predicted_salary_usd - base;
                    return (
                      <div className={`kpi-sub ${delta >= 0 ? "pos" : "neg"}`}>
                        {delta >= 0 ? "+" : ""}
                        {fmtUSD(delta)} vs. {selected.actual_salary_usd != null ? "actual" : "prev salary"}
                      </div>
                    );
                  })()}
                </div>
                <div className="kpi">
                  <div className="kpi-label">Model Breakdown</div>
                  <div className="kpi-value" style={{ fontSize: "1.05rem" }}>
                    RF: {fmtM(selected.rf_predicted_usd)}
                  </div>
                  <div className="kpi-sub">XGB: {fmtM(selected.xgb_predicted_usd)}</div>
                </div>
                <div className="kpi">
                  <div className="kpi-label">2025 Pitching Line</div>
                  <div className="kpi-value" style={{ fontSize: "1.05rem" }}>
                    {selected.era != null ? `${selected.era.toFixed(2)} ERA` : "Did not pitch"}
                  </div>
                  <div className="kpi-sub">
                    {selected.innings != null
                      ? `${selected.innings} IP · ${selected.whip ?? "—"} WHIP · ${selected.k9 ?? "—"} K/9`
                      : "Missing t-1 pitching season"}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="card">
            <div className="subtabs" style={{ marginBottom: "0.95rem" }}>
              <button
                className={`subtab ${dataset === "holdout_2026" ? "active" : ""}`}
                onClick={() => { setDataset("holdout_2026"); setSelected(null); }}
              >
                2026 Holdout ({counts.holdout_2026})
              </button>
              <button
                className={`subtab ${dataset === "projected_2027" ? "active" : ""}`}
                onClick={() => { setDataset("projected_2027"); setSort("predicted_desc"); setSelected(null); }}
              >
                2027 Projections ({counts.projected_2027})
              </button>
              <button
                className={`subtab ${dataset === "archive" ? "active" : ""}`}
                onClick={() => { setDataset("archive"); setSelected(null); }}
              >
                Historical Archive ({counts.archive.toLocaleString()})
              </button>
              <button
                className={`subtab ${dataset === "all" ? "active" : ""}`}
                onClick={() => { setDataset("all"); setSelected(null); }}
              >
                All Pitchers ({counts.unique_pitchers.toLocaleString()})
              </button>
            </div>

            {dataset === "archive" && (
              <p className="subtitle" style={{ marginBottom: "0.85rem" }}>
                Historical pitchers (2001–2025, latest labelled season each) are <strong>in-sample</strong> (used in training) and included so you can explore legends like Strasburg, Price, Cliff Lee, and Felix Hernandez.
              </p>
            )}
            {dataset === "projected_2027" && (
              <p className="subtitle" style={{ marginBottom: "0.85rem" }}>
                Forward-looking <strong>2027 salary forecasts</strong> for all 819 active 2026 pitchers using their actual 2026 pitching stats — including 361 pitchers who weren&apos;t in the 2026 salary sheet!
              </p>
            )}

            <div className="controls">
              <input
                className="search-input"
                placeholder="Search any pitcher or team (e.g. Skubal, Kimbrel, Kershaw, LAD)..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="">All Roles</option>
                <option value="Starter">Starter</option>
                <option value="Reliever">Reliever</option>
                <option value="Unknown">Unknown (no t-1)</option>
              </select>
              <select value={experience} onChange={(e) => setExperience(e.target.value)}>
                <option value="">All Experience Tiers</option>
                <option value="Rookie">Rookie (0–2 yrs)</option>
                <option value="Arbitration">Arbitration (3–5 yrs)</option>
                <option value="Free Agent">Free Agent (6+ yrs)</option>
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="actual_desc">Sort: Highest Actual Salary</option>
                <option value="predicted_desc">Sort: Highest Predicted</option>
                <option value="underpaid">Sort: Most Underpaid (Pred &gt; Actual)</option>
                <option value="overpaid">Sort: Most Overpaid (Actual &gt; Pred)</option>
                <option value="era_asc">Sort: Lowest ERA</option>
              </select>
            </div>

            {loadingPlayers ? (
              <div className="empty-state">Loading 2026 MLB pitchers…</div>
            ) : pagedPlayers.length === 0 ? (
              <div className="empty-state">No pitchers match those filters.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Player</th>
                      <th>Year / Set</th>
                      <th>Role</th>
                      <th>Tier</th>
                      <th className="num">ERA</th>
                      <th className="num">IP</th>
                      <th className="num">{dataset === "projected_2027" ? "Prev Salary" : "Actual / Prev"}</th>
                      <th className="num">Predicted</th>
                      <th className="num">Diff</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedPlayers.map((p) => {
                      const refSal = p.actual_salary_usd ?? p.last_salary_usd;
                      const diff = refSal != null ? (p.predicted_salary_usd || 0) - refSal : null;
                      return (
                        <tr
                          key={p.id || `${p.player_id}-${p.year}`}
                          className="clickable"
                          onClick={() => setSelected(p)}
                        >
                          <td>
                            <strong>{p.name}</strong>{" "}
                            <span style={{ color: "var(--muted)", fontSize: "0.82rem" }}>{p.team}</span>
                          </td>
                          <td>
                            <span style={{ fontSize: "0.82rem", color: "var(--muted)" }}>
                              {p.year} {p.dataset === "projected_2027" ? "Proj" : p.dataset === "archive" ? "Hist" : "Test"}
                            </span>
                          </td>
                          <td>
                            <span className={`pill ${p.role.toLowerCase()}`}>{p.role}</span>
                          </td>
                          <td>{p.experience}</td>
                          <td className="num">{p.era != null ? p.era.toFixed(2) : "—"}</td>
                          <td className="num">{p.innings != null ? p.innings.toFixed(1) : "—"}</td>
                          <td className="num">
                            {refSal != null ? fmtUSD(refSal) : "—"}
                            {p.actual_salary_usd == null && p.last_salary_usd != null ? (
                              <span style={{ color: "var(--muted)", fontSize: "0.72rem" }}> prev</span>
                            ) : null}
                          </td>
                          <td className="num">{fmtUSD(p.predicted_salary_usd)}</td>
                          <td className={`num ${diff == null ? "" : diff >= 0 ? "pos" : "neg"}`}>
                            {diff == null ? "—" : `${diff >= 0 ? "+" : ""}${fmtUSD(diff)}`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="pagination">
              <span>
                Showing {(page - 1) * PAGE_SIZE + (pagedPlayers.length ? 1 : 0)}–
                {(page - 1) * PAGE_SIZE + pagedPlayers.length} of {players.length} pitchers (click any row for details)
              </span>
              <div className="btn-row">
                <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  ← Prev
                </button>
                <span>
                  Page {page} / {totalPages}
                </span>
                <button className="btn-ghost" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                  Next →
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {tab === "calculator" && (
        <div className="card">
          <div className="detail-head">
            <div>
              <h2>Interactive Salary Calculator</h2>
              <p className="subtitle">Loaded profile: {formLabel}</p>
            </div>
            <div className="btn-row">
              {players.slice(0, 3).map((p) => (
                <button key={p.player_id} className="btn-ghost" onClick={() => loadPlayerIntoCalculator(p)}>
                  Load {p.name.split(" ").pop()}
                </button>
              ))}
              <button
                className="btn-ghost"
                onClick={() => {
                  setForm(INITIAL_FORM);
                  setFormLabel("Custom Pitcher");
                  setPrediction(null);
                }}
              >
                Reset
              </button>
            </div>
          </div>

          {prediction && (
            <div className="kpi-grid">
              <div className="kpi highlight">
                <div className="kpi-label">Ensemble Prediction</div>
                <div className="kpi-value">{fmtUSD(prediction.ensemble_predicted_usd)}</div>
                <div className="kpi-sub">50% RF + 50% XGBoost</div>
              </div>
              <div className="kpi">
                <div className="kpi-label">Random Forest</div>
                <div className="kpi-value">{fmtUSD(prediction.rf_predicted_usd)}</div>
                <div className="kpi-sub">300 trees · depth 15</div>
              </div>
              <div className="kpi">
                <div className="kpi-label">XGBoost</div>
                <div className="kpi-value">{fmtUSD(prediction.xgb_predicted_usd)}</div>
                <div className="kpi-sub">500 trees · depth 4 · lr 0.05</div>
              </div>
              <div className="kpi">
                <div className="kpi-label">Log Salary (ln USD)</div>
                <div className="kpi-value">{prediction.log_salary}</div>
                <div className="kpi-sub">
                  Mode: {prediction.model_mode === "trained_joblib" ? "Trained Model" : "Heuristic"}
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handlePredict}>
            {SECTION_FIELDS.map((section) => (
              <div className="form-section" key={section.title}>
                <h3>{section.title}</h3>
                <div className="grid">
                  {section.fields.map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="number"
                        step="any"
                        value={form[key] ?? ""}
                        placeholder="optional"
                        onChange={(e) => updateField(key, e.target.value)}
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <button className="btn" type="submit" disabled={loadingPred}>
              {loadingPred ? "Running ensemble..." : "Predict 2026 Salary"}
            </button>
          </form>
        </div>
      )}

      {tab === "metrics" && (
        <>
          <div className="kpi-grid">
            <div className="kpi">
              <div className="kpi-label">Training Observations</div>
              <div className="kpi-value">{metrics?.dataset?.train_observations?.toLocaleString() || "—"}</div>
              <div className="kpi-sub">{metrics?.dataset?.train_years || "2001–2025"}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">2026 Holdout Test</div>
              <div className="kpi-value">{metrics?.dataset?.test_observations?.toLocaleString() || "—"}</div>
              <div className="kpi-sub">Strictly isolated future season</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">Predictors</div>
              <div className="kpi-value">{metrics?.dataset?.predictors || 27}</div>
              <div className="kpi-sub">19 pitching + 8 history/context</div>
            </div>
            <div className="kpi highlight">
              <div className="kpi-label">Ensemble Dollar R²</div>
              <div className="kpi-value">{ensembleMetrics ? ensembleMetrics.r2.toFixed(4) : "—"}</div>
              <div className="kpi-sub">Log R²: {ensembleMetrics ? ensembleMetrics.log_r2.toFixed(4) : "—"}</div>
            </div>
          </div>

          <div className="card">
            <h2>Part F — 2026 Holdout Model Comparison</h2>
            <p className="subtitle" style={{ marginBottom: "1rem" }}>
              Out-of-time evaluation across all 458 MLB pitchers in 2026. The 50/50 RF + XGBoost ensemble achieves the lowest RMSE in both dollar and log space.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Model</th>
                    <th className="num">MAE ($)</th>
                    <th className="num">RMSE ($)</th>
                    <th className="num">Dollar R²</th>
                    <th className="num">Log MAE</th>
                    <th className="num">Log RMSE</th>
                    <th className="num">Log R²</th>
                    <th className="num">Dollar Bias</th>
                  </tr>
                </thead>
                <tbody>
                  {(metrics?.test_results || []).map((row) => (
                    <tr key={row.model} className={row.model === "Nominal Ensemble" ? "best-row" : ""}>
                      <td>
                        <strong>{row.model}</strong>
                      </td>
                      <td className="num">{fmtUSD(row.mae_usd)}</td>
                      <td className="num">{fmtUSD(row.rmse_usd)}</td>
                      <td className="num">{row.r2.toFixed(4)}</td>
                      <td className="num">{row.log_mae.toFixed(4)}</td>
                      <td className="num">{row.log_rmse.toFixed(4)}</td>
                      <td className="num">{row.log_r2.toFixed(4)}</td>
                      <td className="num">{fmtUSD(row.dollar_bias_usd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h2>Top Feature Importances (RF + XGBoost Avg)</h2>
            <p className="subtitle" style={{ marginBottom: "1rem" }}>
              Lagged salary (`last_log_salary`) and MLB experience (`prior_seasons`) anchor compensation predictions, refined by role and prior-season performance.
            </p>
            {topFeatures.map((item) => (
              <div className="bar-row" key={item.feature}>
                <span>{FEATURE_LABELS[item.feature] || item.feature}</span>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{ width: `${Math.max(2, (item.avg_importance / maxImp) * 100)}%` }}
                  />
                </div>
                <span className="num">{(item.avg_importance * 100).toFixed(1)}%</span>
              </div>
            ))}
          </div>

          <div className="card">
            <h2>Holdout Robustness Breakdown</h2>
            <div className="subtabs">
              {robDims.map((dim) => (
                <button
                  key={dim}
                  className={`subtab ${robDim === dim ? "active" : ""}`}
                  onClick={() => setRobDim(dim)}
                >
                  {dim}
                </button>
              ))}
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Group</th>
                    <th className="num">Pitchers</th>
                    <th className="num">MAE ($M)</th>
                    <th className="num">RMSE ($M)</th>
                    <th className="num">Log RMSE</th>
                    <th className="num">Bias ($M)</th>
                  </tr>
                </thead>
                <tbody>
                  {(metrics?.robustness?.[robDim] || []).map((row) => (
                    <tr key={row.group}>
                      <td>
                        <strong>{row.group}</strong>
                      </td>
                      <td className="num">{row.observations}</td>
                      <td className="num">${row.mae_m.toFixed(3)}M</td>
                      <td className="num">${row.rmse_m.toFixed(3)}M</td>
                      <td className="num">{row.log_rmse.toFixed(3)}</td>
                      <td className={`num ${row.bias_m >= 0 ? "pos" : "neg"}`}>
                        {row.bias_m >= 0 ? "+" : ""}${row.bias_m.toFixed(3)}M
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === "guide" && (
        <>
          <div className="card">
            <h2>How to Use PitcherVal</h2>
            <p className="subtitle" style={{ marginBottom: "1.1rem" }}>
              PitcherVal forecasts a pitcher&apos;s upcoming annual MLB salary (season <em>t</em>) using only information available <strong>before</strong> that season starts (prior-season <em>t−1</em> stats, age, experience, and salary history).
            </p>

            <div className="guide-grid">
              <div className="guide-step">
                <div className="step-num">1</div>
                <h3>Explore 2026 Pitchers</h3>
                <ul className="guide-list">
                  <li>Use the search box to find any pitcher by <strong>name or team</strong> (e.g., <code>Wheeler</code>, <code>LAD</code>, <code>Ohtani</code>).</li>
                  <li>Filter by <strong>Role</strong> (<code>Starter</code>, <code>Reliever</code>, <code>Unknown</code>) and <strong>Experience</strong> (<code>Rookie</code>, <code>Arbitration</code>, <code>Free Agent</code>).</li>
                  <li>Sort by <strong>Most Underpaid</strong> (Predicted &gt; Actual) or <strong>Most Overpaid</strong> (Actual &gt; Predicted) to spot surplus value.</li>
                  <li>Click any pitcher row to open their 2025 pitching line and Random Forest vs. XGBoost breakdown.</li>
                </ul>
              </div>

              <div className="guide-step">
                <div className="step-num">2</div>
                <h3>Run What-If Predictions</h3>
                <ul className="guide-list">
                  <li>Click <strong>Run What-If in Calculator</strong> from any player&apos;s drawer, or pick a <code>Load …</code> shortcut at the top of <strong>Salary Calculator</strong>.</li>
                  <li>Adjust any inputs — profile, previous salary, workload, or ERA/WHIP/K9/BB9/HR9 (leave optional fields blank for rookies or missed seasons).</li>
                  <li>Click <strong>Predict 2026 Salary</strong> to see the live <strong>50/50 Ensemble</strong>, <strong>Random Forest</strong>, and <strong>XGBoost</strong> outputs.</li>
                </ul>
              </div>

              <div className="guide-step">
                <div className="step-num">3</div>
                <h3>Review Model Performance</h3>
                <ul className="guide-list">
                  <li>Open <strong>Model &amp; Metrics</strong> for the full Part F 2026 holdout comparison against baselines and OLS.</li>
                  <li>Check <strong>Top Feature Importances</strong> to see which signals drive salary predictions most (e.g., lagged salary &amp; prior seasons).</li>
                  <li>Switch across the 4 <strong>Robustness Breakdown</strong> tabs to inspect accuracy by salary bracket, experience, role, and salary history.</li>
                </ul>
              </div>
            </div>

            <div className="tip-box">
              <strong>Reading the Colors &amp; Status Badge:</strong> A green <strong>+Diff</strong> means the model predicts a higher salary than the pitcher actually earns (<em>potentially underpaid / surplus value</em>). A red <strong>−Diff</strong> means actual salary exceeds the prediction. Wait ~15–20 seconds on first load after inactivity until the top badge turns green (<strong>● Real RF + XGBoost Model</strong>).
            </div>
          </div>

          <div className="card">
            <h2>Key Terms &amp; Notes</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Term</th>
                    <th>What It Means</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>Ex-Ante (t−1 → t)</strong></td>
                    <td>Predicts season <em>t</em> salary using only prior-season stats and prior contract history (no future data leakage).</td>
                  </tr>
                  <tr>
                    <td><strong>Unknown Role</strong></td>
                    <td>Pitchers who did not throw in the previous MLB season (e.g., injury, rookies, or returning from overseas/minors).</td>
                  </tr>
                  <tr>
                    <td><strong>Experience Tiers</strong></td>
                    <td><strong>Rookie:</strong> 0–2 prior seasons · <strong>Arbitration:</strong> 3–5 · <strong>Free Agent:</strong> 6+.</td>
                  </tr>
                  <tr>
                    <td><strong>Log Salary (ln USD)</strong></td>
                    <td>Natural log of nominal salary. The model trains in log space to stabilize variance across league-minimum vs. $30M+ deals, then exponentiates back to USD.</td>
                  </tr>
                  <tr>
                    <td><strong>Daily Data Refresh</strong></td>
                    <td>A GitHub Actions job runs daily at <code>12:00 UTC</code> to fetch fresh pitching stats from the MLB Stats API into <code>backend/data/latest_stats.json</code>.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="btn-row" style={{ marginTop: "1rem" }}>
              <button className="btn" onClick={() => setTab("explorer")}>
                Explore 2026 Pitchers
              </button>
              <button className="btn-ghost" onClick={() => setTab("calculator")}>
                Open Salary Calculator
              </button>
            </div>
          </div>
        </>
      )}

      {tab === "feedback" && (
        <div className="card">
          <h2>Send Feedback &amp; Suggestions</h2>
          <p className="subtitle" style={{ marginBottom: "1.1rem" }}>
            Found a bug, a missing player name, or have an idea to make PitcherVal better? Leave a note below!
          </p>

          {fbDone ? (
            <div className="success-box">
              <strong style={{ color: "var(--green)", fontSize: "1rem" }}>
                Thanks for your feedback!
              </strong>
              <p className="subtitle" style={{ marginTop: "0.35rem", marginBottom: "0.9rem" }}>
                Your message was received and logged. We appreciate you taking the time to help improve PitcherVal.
              </p>
              <button
                className="btn-ghost"
                onClick={() => {
                  setFbDone(false);
                  setFbMessage("");
                  setFbError("");
                }}
              >
                Send Another Message
              </button>
            </div>
          ) : (
            <form
              className="feedback-form"
              onSubmit={async (e) => {
                e.preventDefault();
                setFbError("");
                if (fbMessage.trim().length < 3) {
                  setFbError("Please write at least a few characters.");
                  return;
                }
                setFbSending(true);
                try {
                  const withTimeout = (url, options, ms = 8000) => {
                    const controller = new AbortController();
                    const timer = setTimeout(() => controller.abort(), ms);
                    return fetch(url, { ...options, signal: controller.signal }).finally(() =>
                      clearTimeout(timer)
                    );
                  };

                  const requests = [
                    withTimeout(`${API_BASE}/feedback`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        name: fbName,
                        contact: fbContact,
                        category: fbCategory,
                        message: fbMessage,
                        website: fbWebsite,
                      }),
                    }),
                  ];

                  if (!fbWebsite) {
                    requests.push(
                      withTimeout("https://api.web3forms.com/submit", {
                        method: "POST",
                        headers: {
                          "Content-Type": "application/json",
                          Accept: "application/json",
                        },
                        body: JSON.stringify({
                          access_key: WEB3FORMS_KEY,
                          subject: `[PitcherVal Feedback] ${fbCategory} from ${fbName.trim() || "Anonymous"}`,
                          from_name: "PitcherVal Website",
                          category: fbCategory,
                          name: fbName.trim() || "Anonymous",
                          contact: fbContact.trim() || "—",
                          message: fbMessage.trim(),
                        }),
                      })
                    );
                  }

                  const results = await Promise.allSettled(requests);
                  const anyOk = results.some(
                    (r) => r.status === "fulfilled" && r.value.ok
                  );
                  if (!anyOk) {
                    throw new Error("Could not submit feedback right now.");
                  }
                  setFbDone(true);
                } catch {
                  setFbError("Submission failed. Please try again in a moment or open a GitHub Issue below.");
                } finally {
                  setFbSending(false);
                }
              }}
            >
              <div className="subtabs" style={{ marginBottom: "0.1rem" }}>
                {["Feature Idea", "Data / Name Fix", "Bug Report", "General Feedback"].map((cat) => (
                  <button
                    type="button"
                    key={cat}
                    className={`subtab ${fbCategory === cat ? "active" : ""}`}
                    onClick={() => setFbCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="feedback-row">
                <label>
                  Name (optional)
                  <input
                    type="text"
                    maxLength={80}
                    placeholder="Your name"
                    value={fbName}
                    onChange={(e) => setFbName(e.target.value)}
                  />
                </label>
                <label>
                  Email / Handle (optional)
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="If you'd like a reply"
                    value={fbContact}
                    onChange={(e) => setFbContact(e.target.value)}
                  />
                </label>
              </div>

              <label className="hp-field" aria-hidden="true">
                Website
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={fbWebsite}
                  onChange={(e) => setFbWebsite(e.target.value)}
                />
              </label>

              <label>
                Message * ({fbMessage.length}/1000)
                <textarea
                  required
                  maxLength={1000}
                  placeholder="Share your suggestion, player data issue, or question..."
                  value={fbMessage}
                  onChange={(e) => setFbMessage(e.target.value)}
                />
              </label>

              {fbError && <div className="error-box">{fbError}</div>}

              <div className="btn-row">
                <button className="btn" type="submit" disabled={fbSending}>
                  {fbSending ? "Sending..." : "Send Feedback"}
                </button>
                <a
                  className="github-link"
                  href="https://github.com/edwin933721-arch/MLB-Pitcher-Salary-Prediction/issues/new"
                  target="_blank"
                  rel="noreferrer"
                >
                  Prefer GitHub? Open an Issue →
                </a>
              </div>
            </form>
          )}
        </div>
      )}

      <footer>
        PitcherVal · Built from <code>Predicting_Salary.ipynb</code> · Automated daily stats via GitHub Actions + MLB Stats API ·{" "}
        <button className="link-btn" onClick={() => setTab("feedback")}>
          Send Feedback
        </button>
      </footer>
    </div>
  );
}

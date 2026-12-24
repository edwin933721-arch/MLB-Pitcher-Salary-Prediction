import React, { useEffect, useMemo, useState } from "react";
import { LANG_OPTIONS, TRANSLATIONS, detectInitialLang, fmtTemplate } from "./i18n";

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
const fmtPredM = (val) => (val == null ? "—" : `$${(val / 1e6).toFixed(1)}M`);
const OVERALL_RMSE_USD = 3_070_189;
const POS_RMSE_USD = 3_385_705;

const fmtRange = (val, rmse = OVERALL_RMSE_USD) => {
  if (val == null) return null;
  const low = Math.max(780_000, val - rmse);
  const high = val + rmse;
  return { low: fmtPredM(low), high: fmtPredM(high), lowNum: low, highNum: high };
};

const isMultiTeam = (team) => /^\d+TM$/i.test(team || "");
const teamCount = (team) => (team || "").replace(/\D+/g, "") || "2";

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
  prev_WAR: 2.5,
  war_3yr_sum: 6.5,
  war_3yr_avg: 2.2,
  war_trend: 0.3,
  career_WAR: 8.5,
};

const INITIAL_POS_FORM = {
  pos_group: "OF",
  age: 28,
  prior_seasons: 5,
  year: 2026,
  last_salary_usd: 8500000,
  years_since_last_salary: 1,
  has_previous_year: 1,
  prev_G: 145,
  prev_PA: 610,
  prev_AB: 540,
  prev_R: 88,
  prev_H: 150,
  prev_HR: 28,
  prev_RBI: 86,
  prev_SB: 12,
  prev_BB: 60,
  prev_SO: 130,
  prev_TB: 268,
  prev_AVG: 0.278,
  prev_OBP: 0.352,
  prev_SLG: 0.496,
  prev_OPS: 0.848,
  ops_3yr_avg: 0.835,
  hr_3yr_sum: 80,
  pa_3yr_sum: 1780,
  career_PA: 2800,
  career_H: 710,
  career_HR: 130,
  career_R: 405,
  career_RBI: 390,
  career_SB: 55,
};

const SECTION_KEYS = [
  {
    key: "profile",
    defaultOpen: true,
    fields: ["age", "prior_seasons", "year", "last_salary_usd", "years_since_last_salary", "has_previous_year"],
  },
  {
    key: "war",
    defaultOpen: true,
    fields: ["prev_WAR", "war_3yr_sum", "war_3yr_avg", "war_trend", "career_WAR"],
  },
  {
    key: "workload",
    defaultOpen: false,
    fields: ["prev_G", "prev_GS", "prev_ip_true", "prev_W", "prev_L", "prev_SV", "prev_GF", "prev_CG", "prev_SHO"],
  },
  {
    key: "efficiency",
    defaultOpen: false,
    fields: ["prev_ERA", "prev_WHIP", "prev_K9", "prev_BB9", "prev_HR9", "prev_IBB", "prev_HBP", "prev_WP", "prev_BK"],
  },
];

const POS_SECTION_KEYS = [
  {
    key: "secProfile",
    defaultOpen: true,
    fields: ["age", "prior_seasons", "year", "last_salary_usd", "years_since_last_salary", "has_previous_year"],
  },
  {
    key: "secBatting",
    defaultOpen: true,
    fields: ["prev_G", "prev_PA", "prev_AB", "prev_R", "prev_H", "prev_HR", "prev_RBI", "prev_SB", "prev_BB", "prev_SO", "prev_TB", "prev_AVG", "prev_OBP", "prev_SLG", "prev_OPS"],
  },
  {
    key: "secCareer",
    defaultOpen: false,
    fields: ["ops_3yr_avg", "hr_3yr_sum", "pa_3yr_sum", "career_PA", "career_H", "career_HR", "career_R", "career_RBI", "career_SB"],
  },
];

const SLIDER_META = {
  age: { min: 20, max: 42, step: 1, tip: "Player age during target season" },
  prior_seasons: { min: 0, max: 20, step: 1, tip: "Prior MLB seasons played (drives arbitration & FA eligibility)" },
  last_salary_usd: { min: 0, max: 45000000, step: 250000, tip: "Previous known annual MLB salary (set 0 for rookies)" },
  prev_WAR: { min: -2, max: 10, step: 0.1, tip: "Prior-season Baseball-Reference Wins Above Replacement" },
  career_WAR: { min: -2, max: 80, step: 0.5, tip: "Cumulative career bWAR through t−1" },
  prev_ip_true: { min: 0, max: 230, step: 1, tip: "Total innings pitched in prior season" },
  prev_ERA: { min: 1.0, max: 7.5, step: 0.05, tip: "Earned Run Average (lower is better)" },
  prev_WHIP: { min: 0.65, max: 1.9, step: 0.01, tip: "Walks + Hits per Inning Pitched" },
  prev_K9: { min: 3.0, max: 15.0, step: 0.1, tip: "Strikeouts per 9 innings" },
  prev_OPS: { min: 0.45, max: 1.25, step: 0.005, tip: "On-base Plus Slugging (league average ~0.720)" },
  prev_HR: { min: 0, max: 62, step: 1, tip: "Home runs hit in prior season" },
  prev_RBI: { min: 0, max: 145, step: 1, tip: "Runs batted in during prior season" },
  career_HR: { min: 0, max: 600, step: 5, tip: "Cumulative career home runs through t−1" },
};

const POS_GROUPS = ["C", "SS", "CF", "2B", "3B", "OF", "1B", "DH"];
const PAGE_SIZE = 25;

function detectInitialTheme() {
  try {
    const saved = localStorage.getItem("pitcherval_theme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore storage errors
  }
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches) {
    return "light";
  }
  return "dark";
}

export default function App() {
  const [theme, setTheme] = useState(detectInitialTheme);
  const [lang, setLang] = useState(detectInitialLang);
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem("pitcherval_theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    const opt = LANG_OPTIONS.find((o) => o.code === lang);
    document.documentElement.lang = opt?.htmlLang || "en";
    document.title = t.pageTitle;
    try {
      localStorage.setItem("pitcherval_lang", lang);
    } catch {
      // ignore storage errors
    }
  }, [lang, t.pageTitle]);

  const [playerMode, setPlayerMode] = useState("pitcher");
  const [tab, setTab] = useState("explorer");
  const [health, setHealth] = useState(null);
  const [playersState, setPlayersState] = useState({
    mode: "pitcher",
    dataset: "holdout_2026",
    rows: [],
  });
  const [metrics, setMetrics] = useState(null);
  const [posMetrics, setPosMetrics] = useState(null);
  const [loadingPlayers, setLoadingPlayers] = useState(true);
  const [apiError, setApiError] = useState("");

  const [search, setSearch] = useState("");
  const [dataset, setDataset] = useState("holdout_2026");
  const [role, setRole] = useState("");
  const [posFilter, setPosFilter] = useState("");
  const [experience, setExperience] = useState("");
  const [sort, setSort] = useState("actual_desc");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  const [form, setForm] = useState(INITIAL_FORM);
  const [posForm, setPosForm] = useState(INITIAL_POS_FORM);
  const [formLabel, setFormLabel] = useState("");
  const [prediction, setPrediction] = useState(null);
  const [loadingPred, setLoadingPred] = useState(false);
  const [predError, setPredError] = useState("");

  const [robDim, setRobDim] = useState("Salary Bracket");
  const [showGuideBanner, setShowGuideBanner] = useState(true);
  const [showGlossary, setShowGlossary] = useState(false);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setSelected(null);
        setShowGlossary(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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
      .then((d) => {
        setHealth(d);
        setApiError("");
      })
      .catch(() => {
        setHealth(null);
        setApiError("Unable to reach the prediction backend right now. If Render was sleeping, wait ~20s and refresh.");
      });
    fetch(`${API_BASE}/metrics`)
      .then((r) => r.json())
      .then(setMetrics)
      .catch(() => setMetrics(null));
    fetch(`${API_BASE}/pos-metrics`)
      .then((r) => r.json())
      .then(setPosMetrics)
      .catch(() => setPosMetrics(null));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const reqMode = playerMode;
    const reqDataset = dataset;

    setLoadingPlayers(true);
    const params = new URLSearchParams();
    params.set("dataset", reqDataset);
    if (search) params.set("q", search);
    if (reqMode === "pitcher") {
      if (role) params.set("role", role);
    } else if (posFilter) {
      params.set("pos_group", posFilter);
    }
    if (experience) params.set("experience", experience);
    if (sort) params.set("sort", sort);

    const endpoint = reqMode === "pitcher" ? "/players" : "/pos-players";
    fetch(`${API_BASE}${endpoint}?${params.toString()}`, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error("API error");
        return r.json();
      })
      .then((rows) => {
        if (!active) return;
        setPlayersState({
          mode: reqMode,
          dataset: reqDataset,
          rows: Array.isArray(rows) ? rows : [],
        });
        setPage(1);
        setApiError("");
      })
      .catch((err) => {
        if (!active || err?.name === "AbortError") return;
        setPlayersState({ mode: reqMode, dataset: reqDataset, rows: [] });
        setApiError("Failed to load player data from the backend. Please retry in a few seconds.");
      })
      .finally(() => {
        if (active) setLoadingPlayers(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [playerMode, dataset, search, role, posFilter, experience, sort]);

  // Strict guard: never render stale rows from the opposite player mode or dataset
  const players =
    playersState.mode === playerMode && playersState.dataset === dataset
      ? playersState.rows
      : [];

  const activeMetrics = playerMode === "pitcher" ? metrics : posMetrics;
  const activeRmseUsd = playerMode === "pitcher" ? OVERALL_RMSE_USD : POS_RMSE_USD;
  const baselineMetrics = useMemo(
    () => activeMetrics?.test_results?.find((m) => m.model === "Previous Salary"),
    [activeMetrics]
  );
  const ensembleMetrics = useMemo(
    () =>
      playerMode === "pitcher"
        ? metrics?.test_results?.find((m) => m.model === "WAR Ensemble (v2, 32 feats)") ||
          metrics?.test_results?.find((m) => m.model === "Nominal Ensemble")
        : posMetrics?.test_results?.find((m) => m.model === "Position Ensemble (v2 +Fielding)") ||
          posMetrics?.test_results?.find((m) => m.model === "Position Ensemble"),
    [playerMode, metrics, posMetrics]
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

  const counts =
    playerMode === "pitcher"
      ? health?.catalog_counts || {
          holdout_2026: 458,
          projected_2027: 819,
          archive: 1963,
          unique_pitchers: 2677,
        }
      : {
          holdout_2026: health?.pos_catalog_counts?.holdout_2026 || 419,
          projected_2027: health?.pos_catalog_counts?.projected_2027 || 659,
          archive: health?.pos_catalog_counts?.archive || 1656,
          unique_pitchers: health?.pos_catalog_counts?.unique_players || 2237,
        };
  const pitcherUnique = health?.catalog_counts?.unique_pitchers || 2677;
  const posUnique = health?.pos_catalog_counts?.unique_players || 2237;

  const roleLabel = (r) => {
    if (r === "Starter") return t.filters.starter;
    if (r === "Reliever") return t.filters.reliever;
    return t.filters.unknownRole;
  };

  const tierLabel = (tier) => {
    if (tier === "Rookie") return t.filters.rookie;
    if (tier === "Arbitration") return t.filters.arbitration;
    if (tier === "Free Agent") return t.filters.freeAgent;
    return tier;
  };

  const datasetTag = (ds) => t.datasets[`tag_${ds}`] || t.datasets.tag_holdout_2026;
  const datasetShort = (ds) => t.datasets[`short_${ds}`] || t.datasets.short_holdout_2026;

  const updateField = (key, value) => {
    setForm((prev) => ({
      ...prev,
      [key]: value === "" ? null : Number(value),
    }));
  };

  const updatePosField = (key, value) => {
    setPosForm((prev) => ({
      ...prev,
      [key]: value === "" ? null : Number(value),
    }));
  };

  const loadPlayerIntoCalculator = (player) => {
    const f = player.features || {};
    if (playerMode === "position") {
      const next = { ...INITIAL_POS_FORM, pos_group: player.pos_group || "OF" };
      Object.keys(next).forEach((k) => {
        if (k === "pos_group") return;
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
      setPosForm(next);
    } else {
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
    }
    const refText =
      player.actual_salary_usd != null
        ? `${fmtTemplate(t.kpi.actualYear, { year: player.year })}: ${fmtUSD(player.actual_salary_usd)}`
        : `${player.year} (${t.kpi.prevPrefix}: ${fmtUSD(player.last_salary_usd)})`;
    setFormLabel(`${player.name} (${player.team}, ${refText})`);
    setPredError("");
    setPrediction({
      ensemble_predicted_usd: player.predicted_salary_usd,
      rf_predicted_usd: player.rf_predicted_usd,
      xgb_predicted_usd: player.xgb_predicted_usd,
      log_salary: Number(Math.log(Math.max(player.predicted_salary_usd || 1, 1)).toFixed(4)),
      model_mode: health?.model_mode || "trained_joblib",
    });
    setSelected(null);
    setTab("calculator");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handlePredict = async (e) => {
    e.preventDefault();
    setLoadingPred(true);
    setPredError("");
    try {
      const isPos = playerMode === "position";
      const payload = isPos ? { ...posForm } : { ...form };
      if (payload.last_salary_usd === "" || payload.last_salary_usd === 0) {
        payload.last_salary_usd = null;
      }
      const res = await fetch(`${API_BASE}${isPos ? "/pos-predict" : "/predict"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Prediction failed");
      setPrediction(await res.json());
    } catch {
      setPredError("Could not reach the prediction API. Please wait a moment and try again.");
    } finally {
      setLoadingPred(false);
    }
  };

  const isRealModel = health?.model_mode === "trained_joblib";
  const topFeatures = activeMetrics?.feature_importances?.slice(0, 12) || [];
  const maxImp = topFeatures[0]?.avg_importance || 1;
  const robDims = Object.keys(activeMetrics?.robustness || {});

  const renderFieldInput = (key, label, value, onChange) => {
    const sm = SLIDER_META[key];
    if (sm) {
      const numericVal = value === "" || value == null ? sm.min : Number(value);
      return (
        <div className="slider-field" key={key} title={sm.tip}>
          <div className="slider-head">
            <span className="hint-abbr" title={sm.tip}>{label}</span>
            <strong className="tabular" style={{ color: "var(--text)" }}>
              {key === "last_salary_usd" ? fmtPredM(numericVal) : numericVal}
            </strong>
          </div>
          <input
            type="range"
            min={sm.min}
            max={sm.max}
            step={sm.step}
            value={Math.min(sm.max, Math.max(sm.min, numericVal))}
            onChange={(e) => onChange(key, e.target.value)}
          />
          <input
            type="number"
            step="any"
            value={value ?? ""}
            placeholder={t.calc.optionalPlaceholder}
            onChange={(e) => onChange(key, e.target.value)}
            style={{ padding: "0.35rem 0.6rem", fontSize: "0.82rem" }}
          />
        </div>
      );
    }
    return (
      <label key={key}>
        {label}
        <input
          type="number"
          step="any"
          value={value ?? ""}
          placeholder={t.calc.optionalPlaceholder}
          onChange={(e) => onChange(key, e.target.value)}
        />
      </label>
    );
  };

  const activePrevSal =
    playerMode === "pitcher"
      ? Number(form.last_salary_usd) || null
      : Number(posForm.last_salary_usd) || null;

  return (
    <div className="container">
      <header>
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2L22 12L12 22L2 12Z" />
              <path d="M8 12h8M12 8v8" />
            </svg>
          </div>
          <div className="brand-text">
            <div className="brand-row">
              <h1>How much is he worth?</h1>
              <span className={`badge ${isRealModel ? "live" : ""}`}>
                {isRealModel ? t.modelLive : t.modelConnecting}
              </span>
              <span className="badge">
                {fmtTemplate(t.uniquePitchersBadge, {
                  n: (pitcherUnique + posUnique).toLocaleString(),
                })}
              </span>
            </div>
            <p className="subtitle">
              {playerMode === "pitcher" ? t.subtitle : t.posUI.subtitle}
            </p>
          </div>
        </div>

        <div className="header-controls">
          <div className="top-right-row">
            <div className="lang-switch" role="group" aria-label="Language switcher">
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  className={`lang-btn ${lang === opt.code ? "active" : ""}`}
                  onClick={() => setLang(opt.code)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="theme-toggle"
              aria-label="Toggle light/dark mode"
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
            >
              {theme === "dark" ? (
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              )}
            </button>
          </div>

          <div className="tabs">
            <button className={`tab ${tab === "explorer" ? "active" : ""}`} onClick={() => setTab("explorer")}>
              {t.tabs.explorer}
            </button>
            <button className={`tab ${tab === "calculator" ? "active" : ""}`} onClick={() => setTab("calculator")}>
              {t.tabs.calculator}
            </button>
            <button className={`tab ${tab === "metrics" ? "active" : ""}`} onClick={() => setTab("metrics")}>
              {t.tabs.metrics}
            </button>
            <button className={`tab ${tab === "guide" ? "active" : ""}`} onClick={() => setTab("guide")}>
              {t.tabs.guide}
            </button>
            <button className={`tab ${tab === "feedback" ? "active" : ""}`} onClick={() => setTab("feedback")}>
              {t.tabs.feedback}
            </button>
          </div>
        </div>
      </header>

      {apiError && <div className="api-error-banner">{apiError}</div>}

      {(tab === "explorer" || tab === "calculator" || tab === "metrics") && (
        <div className="mode-bar">
          <div className="mode-switch" role="group" aria-label="Player type switcher">
            <button
              type="button"
              className={`mode-btn ${playerMode === "pitcher" ? "active" : ""}`}
              onClick={() => {
                if (playerMode === "pitcher") return;
                setPlayersState({ mode: "pitcher", dataset, rows: [] });
                setLoadingPlayers(true);
                setPlayerMode("pitcher");
                setSelected(null);
                setPrediction(null);
                setFormLabel("");
                setPosFilter("");
                setSort("actual_desc");
                setRobDim("Salary Bracket");
              }}
            >
              {fmtTemplate(t.modePitchers, { n: pitcherUnique.toLocaleString() })}
            </button>
            <button
              type="button"
              className={`mode-btn ${playerMode === "position" ? "active" : ""}`}
              onClick={() => {
                if (playerMode === "position") return;
                setPlayersState({ mode: "position", dataset, rows: [] });
                setLoadingPlayers(true);
                setPlayerMode("position");
                setSelected(null);
                setPrediction(null);
                setFormLabel("");
                setRole("");
                setSort("actual_desc");
                setRobDim("Salary Bracket");
              }}
            >
              {fmtTemplate(t.modePosition, { n: posUnique.toLocaleString() })}
            </button>
          </div>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setShowGlossary(true)}
          >
            {t.statsGuideBtn}
          </button>
        </div>
      )}

      {tab === "explorer" && (
        <>
          {showGuideBanner && (
            <div className="guide-banner">
              <span>
                <strong>{t.quickStartTitle}</strong>{" "}
                {fmtTemplate(t.quickStartBody, {
                  n: counts.unique_pitchers.toLocaleString(),
                })}
              </span>
              <div className="btn-row">
                <button className="btn-ghost" onClick={() => setTab("guide")}>
                  {t.fullGuide}
                </button>
                <button className="btn-ghost" onClick={() => setShowGuideBanner(false)}>
                  {t.dismiss}
                </button>
              </div>
            </div>
          )}

          <div className="kpi-grid">
            <div className="kpi highlight">
              <div className="kpi-label">{t.kpi.holdoutLogR2}</div>
              <div className="kpi-value">{ensembleMetrics ? ensembleMetrics.log_r2.toFixed(4) : "—"}</div>
              <div className="kpi-sub">{t.kpi.targetNote}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">{t.kpi.ensembleRmse}</div>
              <div className="kpi-value">{ensembleMetrics ? fmtM(ensembleMetrics.rmse_usd) : "—"}</div>
              <div className="kpi-sub">
                {baselineMetrics
                  ? fmtTemplate(t.kpi.vsBaseline, { v: fmtM(baselineMetrics.rmse_usd) })
                  : "—"}
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-label">
                {playerMode === "pitcher" ? t.kpi.showingPitchers : t.metrics.colPlayers}
              </div>
              <div className="kpi-value">{players.length.toLocaleString()}</div>
              <div className="kpi-sub">
                {summaryStats?.avgActual != null
                  ? fmtTemplate(t.kpi.avgActual, { v: fmtM(summaryStats.avgActual) })
                  : t.kpi.forward2027}
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-label">{t.kpi.avgPredicted}</div>
              <div className="kpi-value">{summaryStats ? fmtM(summaryStats.avgPred) : "—"}</div>
              <div className="kpi-sub">{t.kpi.rfXgbSplit}</div>
            </div>
          </div>

          <div className="card">
            <div className="subtabs">
              <button
                className={`subtab ${dataset === "holdout_2026" ? "active" : ""}`}
                onClick={() => { setDataset("holdout_2026"); setSelected(null); }}
              >
                {fmtTemplate(t.datasets.holdout_2026, { n: counts.holdout_2026 })}
              </button>
              <button
                className={`subtab ${dataset === "projected_2027" ? "active" : ""}`}
                onClick={() => { setDataset("projected_2027"); setSort("predicted_desc"); setSelected(null); }}
              >
                {fmtTemplate(t.datasets.projected_2027, { n: counts.projected_2027 })}
              </button>
              <button
                className={`subtab ${dataset === "archive" ? "active" : ""}`}
                onClick={() => { setDataset("archive"); setSelected(null); }}
              >
                {fmtTemplate(t.datasets.archive, { n: counts.archive.toLocaleString() })}
              </button>
              <button
                className={`subtab ${dataset === "all" ? "active" : ""}`}
                onClick={() => { setDataset("all"); setSelected(null); }}
              >
                {fmtTemplate(t.datasets.all, { n: counts.unique_pitchers.toLocaleString() })}
              </button>
            </div>

            {dataset === "archive" && (
              <p className="subtitle" style={{ marginBottom: "0.8rem" }}>
                {playerMode === "pitcher" ? t.datasets.archiveNote : t.posUI.archiveNote}
              </p>
            )}
            {dataset === "projected_2027" && (
              <p className="subtitle" style={{ marginBottom: "0.8rem" }}>
                {fmtTemplate(
                  playerMode === "pitcher" ? t.datasets.projectedNote : t.posUI.projectedNote,
                  { n: counts.projected_2027.toLocaleString() }
                )}
              </p>
            )}

            <div className="controls">
              <input
                className="search-input"
                placeholder={
                  playerMode === "pitcher"
                    ? t.filters.searchPlaceholder
                    : t.posUI.searchPlaceholder
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {playerMode === "pitcher" ? (
                <select value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="">{t.filters.allRoles}</option>
                  <option value="Starter">{t.filters.starter}</option>
                  <option value="Reliever">{t.filters.reliever}</option>
                  <option value="Unknown">{t.filters.unknownRoleOption}</option>
                </select>
              ) : (
                <select value={posFilter} onChange={(e) => setPosFilter(e.target.value)}>
                  <option value="">{t.posUI.allPositions}</option>
                  {POS_GROUPS.map((pg) => (
                    <option key={pg} value={pg}>
                      {pg}
                    </option>
                  ))}
                </select>
              )}
              <select value={experience} onChange={(e) => setExperience(e.target.value)}>
                <option value="">{t.filters.allTiers}</option>
                <option value="Rookie">{t.filters.rookieOption}</option>
                <option value="Arbitration">{t.filters.arbOption}</option>
                <option value="Free Agent">{t.filters.faOption}</option>
              </select>
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="actual_desc">{t.filters.sortActual}</option>
                <option value="predicted_desc">{t.filters.sortPredicted}</option>
                <option value="underpaid">{t.filters.sortUnderpaid}</option>
                <option value="overpaid">{t.filters.sortOverpaid}</option>
                {playerMode === "pitcher" ? (
                  <>
                    <option value="war_desc">{t.filters.sortWar}</option>
                    <option value="era_asc">{t.filters.sortEra}</option>
                  </>
                ) : (
                  <>
                    <option value="war_desc">Sort: Highest est. WAR</option>
                    <option value="ops_desc">{t.posUI.sortOps}</option>
                    <option value="hr_desc">{t.posUI.sortHr}</option>
                  </>
                )}
              </select>
            </div>

            <div className="table-legend">
              {playerMode === "pitcher" ? t.table.legendText : t.posUI.legendText}
            </div>

            {loadingPlayers ? (
              <div className="skeleton-list" aria-label={t.table.loading}>
                {[...Array(7)].map((_, i) => (
                  <div className="skeleton" key={i} style={{ height: "34px", opacity: 1 - i * 0.1 }} />
                ))}
              </div>
            ) : pagedPlayers.length === 0 ? (
              <div className="empty-state">{t.table.empty}</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t.table.player}</th>
                      <th>{t.table.yearSet}</th>
                      <th>{playerMode === "pitcher" ? t.table.role : t.posUI.colPos}</th>
                      <th>{t.table.tier}</th>
                      <th className="num">{playerMode === "pitcher" ? t.table.era : t.posUI.colOps}</th>
                      <th className="num">{playerMode === "pitcher" ? t.table.ip : t.posUI.colHr}</th>
                      <th
                        className="num hint-abbr"
                        title={
                          playerMode === "pitcher"
                            ? "Prior-season bWAR"
                            : "Estimated WAR (wOBA + BsR + Statcast FRV + Position Adj)"
                        }
                      >
                        {playerMode === "pitcher" ? t.table.war : "est. WAR"}
                      </th>
                      <th className="num hint-abbr" title={t.table.tooltipActual}>
                        {dataset === "projected_2027" ? t.table.prevSalary : t.table.actualOrPrev}
                      </th>
                      <th className="num hint-abbr" title={playerMode === "pitcher" ? t.table.rmseBadge : t.posUI.rmseBadge}>
                        {t.table.predicted}
                      </th>
                      <th className="num hint-abbr" title={t.table.tooltipDiff}>
                        {dataset === "projected_2027" ? t.table.diffProj : t.table.diff}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedPlayers.map((p) => {
                      const refSal = p.actual_salary_usd ?? p.last_salary_usd;
                      const diff = refSal != null ? (p.predicted_salary_usd || 0) - refSal : null;
                      const multi = isMultiTeam(p.team);
                      return (
                        <tr
                          key={p.id || `${p.player_id}-${p.year}`}
                          className="clickable"
                          onClick={() => setSelected(p)}
                        >
                          <td>
                            <strong>{p.name}</strong>{" "}
                            <span
                              className={multi ? "hint-abbr" : ""}
                              style={{ color: "var(--muted)", fontSize: "0.8rem" }}
                              title={
                                multi
                                  ? fmtTemplate(t.table.tooltipMultiTeam, { n: teamCount(p.team) })
                                  : undefined
                              }
                            >
                              {p.team}
                            </span>
                          </td>
                          <td>
                            <span style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
                              {p.year} {datasetShort(p.dataset)}
                            </span>
                          </td>
                          <td>
                            {playerMode === "pitcher" ? (
                              <span
                                className={`pill ${(p.role || "unknown").toLowerCase()} ${p.role === "Unknown" ? "hint-abbr" : ""}`}
                                title={p.role === "Unknown" ? t.table.tooltipNoPrev : undefined}
                              >
                                {roleLabel(p.role)}
                              </span>
                            ) : (
                              <span className="pill">{p.pos_group || "UT"}</span>
                            )}
                          </td>
                          <td>{tierLabel(p.experience)}</td>
                          {playerMode === "pitcher" ? (
                            <>
                              <td className="num" title={p.era == null ? t.table.tooltipNoPrev : undefined}>
                                {p.era != null ? p.era.toFixed(2) : "—"}
                              </td>
                              <td className="num" title={p.innings == null ? t.table.tooltipNoPrev : undefined}>
                                {p.innings != null ? p.innings.toFixed(1) : "—"}
                              </td>
                              <td className="num" title={p.career_war != null ? `Career bWAR: ${p.career_war.toFixed(1)}` : undefined}>
                                {p.prev_war != null ? p.prev_war.toFixed(1) : "—"}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="num">{p.ops != null ? p.ops.toFixed(3) : "—"}</td>
                              <td className="num">{p.hr != null ? p.hr : "—"}</td>
                              <td className="num" title={p.career_war != null ? `Career est. WAR: ${p.career_war.toFixed(1)}` : undefined}>
                                {p.prev_war != null ? p.prev_war.toFixed(1) : "—"}
                              </td>
                            </>
                          )}
                          <td className="num">
                            {refSal != null ? fmtPredM(refSal) : "—"}
                            {p.actual_salary_usd == null && p.last_salary_usd != null ? (
                              <span style={{ color: "var(--muted)", fontSize: "0.7rem" }}>
                                {" "}
                                {t.table.prevTag}
                              </span>
                            ) : null}
                          </td>
                          <td className="num" style={{ fontWeight: 600 }}>{fmtPredM(p.predicted_salary_usd)}</td>
                          <td className={`num ${diff == null ? "" : diff >= 0 ? "pos" : "neg"}`}>
                            {diff == null ? "—" : `${diff >= 0 ? "+" : "−"}${fmtPredM(Math.abs(diff))}`}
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
                {fmtTemplate(t.table.showing, {
                  start: (page - 1) * PAGE_SIZE + (pagedPlayers.length ? 1 : 0),
                  end: (page - 1) * PAGE_SIZE + pagedPlayers.length,
                  total: players.length,
                })}
              </span>
              <div className="btn-row">
                <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  {t.table.prevBtn}
                </button>
                <span className="tabular">{fmtTemplate(t.table.pageOf, { page, total: totalPages })}</span>
                <button className="btn-ghost" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                  {t.table.nextBtn}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {tab === "calculator" && (
        <div className="predictor-layout">
          {/* LEFT COLUMN: Collapsible Inputs & Sliders */}
          <div className="predictor-left">
            <div className="detail-head" style={{ marginBottom: "0.75rem" }}>
              <div>
                <h2>{playerMode === "pitcher" ? t.calc.title : t.posUI.calcTitle}</h2>
                <p className="subtitle">
                  {fmtTemplate(t.calc.loadedProfile, {
                    label: formLabel || t.calc.customPitcher,
                  })}
                </p>
              </div>
              <button
                className="btn-ghost"
                onClick={() => {
                  setForm(INITIAL_FORM);
                  setPosForm(INITIAL_POS_FORM);
                  setFormLabel("");
                  setPrediction(null);
                  setPredError("");
                }}
              >
                {t.calc.reset}
              </button>
            </div>

            <div className="btn-row" style={{ marginBottom: "0.95rem" }}>
              {players.slice(0, 3).map((p) => (
                <button
                  key={p.id || p.player_id}
                  type="button"
                  className="btn-ghost"
                  onClick={() => loadPlayerIntoCalculator(p)}
                >
                  {fmtTemplate(t.calc.loadBtn, { name: p.name.split(" ").pop() })}
                </button>
              ))}
            </div>

            <form onSubmit={handlePredict}>
              {playerMode === "pitcher"
                ? SECTION_KEYS.map((section) => (
                    <details className="accordion" key={section.key} open={section.defaultOpen}>
                      <summary>{t.calc.sections[section.key]}</summary>
                      <div className="accordion-body">
                        <div className="grid">
                          {section.fields.map((key) =>
                            renderFieldInput(key, t.calc.fields[key] || key, form[key], updateField)
                          )}
                        </div>
                      </div>
                    </details>
                  ))
                : POS_SECTION_KEYS.map((section) => (
                    <details className="accordion" key={section.key} open={section.defaultOpen}>
                      <summary>{t.posUI[section.key]}</summary>
                      <div className="accordion-body">
                        <div className="grid">
                          {section.key === "secProfile" && (
                            <label>
                              {t.posUI.posField}
                              <select
                                value={posForm.pos_group}
                                onChange={(e) =>
                                  setPosForm((prev) => ({ ...prev, pos_group: e.target.value }))
                                }
                              >
                                {POS_GROUPS.map((pg) => (
                                  <option key={pg} value={pg}>
                                    {pg}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          {section.fields.map((key) =>
                            renderFieldInput(key, t.posUI.fields[key] || key, posForm[key], updatePosField)
                          )}
                        </div>
                      </div>
                    </details>
                  ))}

              {predError && <div className="error-box" style={{ marginBottom: "0.75rem" }}>{predError}</div>}

              <button className="btn" type="submit" disabled={loadingPred} style={{ width: "100%", marginTop: "0.35rem" }}>
                {loadingPred && <span className="spinner" aria-hidden="true" />}
                {loadingPred ? t.calc.predicting : t.calc.predictBtn}
              </button>
            </form>
          </div>

          {/* RIGHT COLUMN: Hero Prediction Output & Breakdown */}
          <div className="predictor-right">
            <div className="hero-card">
              <div className="hero-eyebrow">
                <span>{t.calc.ensemblePred}</span>
                <span className="badge live">
                  {playerMode === "pitcher" ? "RF + XGBoost (+WAR)" : "RF + XGBoost (+Fielding)"}
                </span>
              </div>

              {loadingPred ? (
                <div className="skeleton-list" style={{ marginTop: "0.5rem" }}>
                  <div className="skeleton" style={{ height: "54px", width: "65%" }} />
                  <div className="skeleton" style={{ height: "16px", width: "45%" }} />
                </div>
              ) : prediction ? (
                <>
                  <div className="hero-salary">{fmtPredM(prediction.ensemble_predicted_usd)}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
                    <span className="subtitle tabular">{fmtUSD(prediction.ensemble_predicted_usd)}</span>
                    {activePrevSal != null && activePrevSal > 0 && (() => {
                      const diff = prediction.ensemble_predicted_usd - activePrevSal;
                      return (
                        <span className={`hero-delta ${diff >= 0 ? "pos" : "neg"}`}>
                          {diff >= 0 ? "+" : "−"}
                          {fmtPredM(Math.abs(diff))} vs. {t.kpi.prevPrefix}
                        </span>
                      );
                    })()}
                  </div>

                  {(() => {
                    const rng = fmtRange(prediction.ensemble_predicted_usd, activeRmseUsd);
                    const scaleMax = Math.max(45_000_000, rng.highNum * 1.12);
                    const leftPct = (rng.lowNum / scaleMax) * 100;
                    const widthPct = Math.max(4, ((rng.highNum - rng.lowNum) / scaleMax) * 100);
                    const dotPct = (prediction.ensemble_predicted_usd / scaleMax) * 100;
                    return (
                      <div className="range-meter">
                        <div className="range-labels">
                          <span>{rng.low}</span>
                          <span>{fmtTemplate(playerMode === "pitcher" ? t.table.rmseRangeNote : t.posUI.rmseRangeNote, rng)}</span>
                          <span>{rng.high}</span>
                        </div>
                        <div className="range-track">
                          <div className="range-fill" style={{ left: `${leftPct}%`, width: `${widthPct}%` }} />
                          <div className="range-dot" style={{ left: `${dotPct}%` }} />
                        </div>
                      </div>
                    );
                  })()}

                  {/* RF vs XGBoost Visual Comparison */}
                  <div style={{ marginTop: "1.15rem" }}>
                    <div className="bar-row" style={{ gridTemplateColumns: "110px 1fr 72px" }}>
                      <span style={{ color: "var(--muted)" }}>{t.calc.rfLabel}</span>
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{
                            width: `${Math.min(100, (prediction.rf_predicted_usd / Math.max(prediction.rf_predicted_usd, prediction.xgb_predicted_usd, 1)) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="num tabular" style={{ fontWeight: 700 }}>{fmtPredM(prediction.rf_predicted_usd)}</span>
                    </div>
                    <div className="bar-row" style={{ gridTemplateColumns: "110px 1fr 72px", marginBottom: 0 }}>
                      <span style={{ color: "var(--muted)" }}>{t.calc.xgbLabel}</span>
                      <div className="bar-track">
                        <div
                          className="bar-fill xgb"
                          style={{
                            width: `${Math.min(100, (prediction.xgb_predicted_usd / Math.max(prediction.rf_predicted_usd, prediction.xgb_predicted_usd, 1)) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="num tabular" style={{ fontWeight: 700 }}>{fmtPredM(prediction.xgb_predicted_usd)}</span>
                    </div>
                  </div>
                </>
              ) : (
                <div style={{ padding: "1.25rem 0 0.5rem" }}>
                  <div className="hero-salary" style={{ color: "var(--muted)" }}>—</div>
                  <p className="subtitle">
                    Adjust sliders on the left or pick a real player preset, then click <strong>{t.calc.predictBtn}</strong>.
                  </p>
                </div>
              )}
            </div>

            {prediction && (
              <div className="kpi-grid" style={{ marginBottom: 0 }}>
                <div className="kpi">
                  <div className="kpi-label">{t.calc.logSalary}</div>
                  <div className="kpi-value">{prediction.log_salary}</div>
                  <div className="kpi-sub">
                    {prediction.model_mode === "trained_joblib" ? t.calc.modeTrained : t.calc.modeHeuristic}
                  </div>
                </div>
                <div className="kpi">
                  <div className="kpi-label">{t.kpi.holdoutLogR2}</div>
                  <div className="kpi-value">{ensembleMetrics ? ensembleMetrics.log_r2.toFixed(4) : "—"}</div>
                  <div className="kpi-sub">
                    RMSE {ensembleMetrics ? fmtPredM(ensembleMetrics.rmse_usd) : "—"}
                  </div>
                </div>
              </div>
            )}

            {topFeatures.length > 0 && (
              <div className="card" style={{ marginBottom: 0 }}>
                <h3>{playerMode === "pitcher" ? t.metrics.featTitle : t.posUI.featTitle}</h3>
                {topFeatures.slice(0, 6).map((item) => (
                  <div className="bar-row" key={item.feature}>
                    <span>{t.featureLabels[item.feature] || t.posUI.fields[item.feature] || item.feature}</span>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{ width: `${Math.max(3, (item.avg_importance / maxImp) * 100)}%` }}
                      />
                    </div>
                    <span className="num tabular">{(item.avg_importance * 100).toFixed(1)}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "metrics" && (
        <>
          <div className="kpi-grid">
            <div className="kpi">
              <div className="kpi-label">{t.kpi.trainObs}</div>
              <div className="kpi-value">{activeMetrics?.dataset?.train_observations?.toLocaleString() || "—"}</div>
              <div className="kpi-sub">{activeMetrics?.dataset?.train_years || "2001–2025"}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">{t.kpi.holdout2026Card}</div>
              <div className="kpi-value">{activeMetrics?.dataset?.test_observations?.toLocaleString() || "—"}</div>
              <div className="kpi-sub">{t.kpi.strictlyIsolated}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">{t.kpi.predictorsCard}</div>
              <div className="kpi-value">{activeMetrics?.dataset?.predictors || "—"}</div>
              <div className="kpi-sub">{playerMode === "pitcher" ? t.kpi.predictorsSub : "Hitting + Fielding + Career + Pos"}</div>
            </div>
            <div className="kpi highlight">
              <div className="kpi-label">{t.kpi.ensembleDollarR2}</div>
              <div className="kpi-value">{ensembleMetrics ? ensembleMetrics.r2.toFixed(4) : "—"}</div>
              <div className="kpi-sub">Log R²: {ensembleMetrics ? ensembleMetrics.log_r2.toFixed(4) : "—"}</div>
            </div>
          </div>

          <div className="card">
            <h2>{playerMode === "pitcher" ? t.metrics.partFTitle : t.posUI.partFTitle}</h2>
            <p className="subtitle" style={{ marginBottom: "1rem" }}>
              {playerMode === "pitcher" ? t.metrics.partFSub : t.posUI.partFSub}
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t.metrics.colModel}</th>
                    <th className="num">{t.metrics.colMae}</th>
                    <th className="num">{t.metrics.colRmse}</th>
                    <th className="num">{t.metrics.colDollarR2}</th>
                    <th className="num">{t.metrics.colLogMae}</th>
                    <th className="num">{t.metrics.colLogRmse}</th>
                    <th className="num">{t.metrics.colLogR2}</th>
                    <th className="num">{t.metrics.colBias}</th>
                  </tr>
                </thead>
                <tbody>
                  {(activeMetrics?.test_results || []).map((row) => (
                    <tr
                      key={row.model}
                      className={
                        row.model ===
                        (playerMode === "pitcher"
                          ? "WAR Ensemble (v2, 32 feats)"
                          : "Position Ensemble (v2 +Fielding)")
                          ? "best-row"
                          : ""
                      }
                    >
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

          {activeMetrics?.market_values?.items && (
            <div className="card">
              <h2>
                {playerMode === "pitcher"
                  ? "Market Value — What Is +1 bWAR Worth?"
                  : "Market Value — What Is +1 est. WAR / FRV (DRS) / OAA / HR Worth?"}
              </h2>
              <p className="subtitle" style={{ marginBottom: "1rem" }}>
                {activeMetrics.market_values.sample} · Controlled OLS/Ridge estimates on annual payroll (includes extensions &amp; team options).
              </p>
              <div className="kpi-grid" style={{ marginBottom: 0 }}>
                {activeMetrics.market_values.items.map((mv) => (
                  <div className="kpi" key={mv.metric}>
                    <div className="kpi-label">{mv.metric}</div>
                    <div className="kpi-value" style={{ fontSize: "1.2rem" }}>
                      {mv.value_usd >= 1_000_000
                        ? `+$${(mv.value_usd / 1e6).toFixed(2)}M`
                        : `+$${Math.round(mv.value_usd / 1000)}K`}
                    </div>
                    <div className="kpi-sub">{mv.note}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="card">
            <h2>{playerMode === "pitcher" ? t.metrics.featTitle : t.posUI.featTitle}</h2>
            <p className="subtitle" style={{ marginBottom: "1rem" }}>
              {playerMode === "pitcher" ? t.metrics.featSub : t.posUI.featSub}
            </p>
            {topFeatures.map((item) => (
              <div className="bar-row" key={item.feature}>
                <span>{t.featureLabels[item.feature] || t.posUI.fields[item.feature] || item.feature}</span>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{ width: `${Math.max(2, (item.avg_importance / maxImp) * 100)}%` }}
                  />
                </div>
                <span className="num tabular">{(item.avg_importance * 100).toFixed(1)}%</span>
              </div>
            ))}
          </div>

          <div className="card">
            <h2>{t.metrics.robTitle}</h2>
            <div className="subtabs">
              {robDims.map((dim) => (
                <button
                  key={dim}
                  className={`subtab ${robDim === dim ? "active" : ""}`}
                  onClick={() => setRobDim(dim)}
                >
                  {(playerMode === "pitcher" ? t.metrics.robDims[dim] : t.posUI.robDims[dim]) || dim}
                </button>
              ))}
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t.metrics.colGroup}</th>
                    <th className="num">{playerMode === "pitcher" ? t.metrics.colPitchers : t.metrics.colPlayers}</th>
                    <th className="num">{t.metrics.colMaeM}</th>
                    <th className="num">{t.metrics.colRmseM}</th>
                    <th className="num">{t.metrics.colLogRmse}</th>
                    <th className="num">{t.metrics.colBiasM}</th>
                  </tr>
                </thead>
                <tbody>
                  {(activeMetrics?.robustness?.[robDim] || []).map((row) => (
                    <tr key={row.group}>
                      <td>
                        <strong>{row.group}</strong>
                      </td>
                      <td className="num">{row.observations}</td>
                      <td className="num">${row.mae_m.toFixed(3)}M</td>
                      <td className="num">${row.rmse_m.toFixed(3)}M</td>
                      <td className="num">{row.log_rmse.toFixed(3)}</td>
                      <td className={`num ${row.bias_m >= 0 ? "pos" : "neg"}`}>
                        {row.bias_m >= 0 ? "+" : "−"}${Math.abs(row.bias_m).toFixed(3)}M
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
            <h2>{t.guide.title}</h2>
            <p className="subtitle" style={{ marginBottom: "1.1rem" }}>
              {t.guide.subtitle}
            </p>

            <div className="guide-grid">
              {t.guide.steps.map((step, i) => (
                <div className="guide-step" key={step.title}>
                  <div className="step-num">{i + 1}</div>
                  <h3>{step.title}</h3>
                  <ul className="guide-list">
                    {step.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="tip-box">
              <strong>{t.guide.tipTitle}</strong> {t.guide.tipBody}
            </div>
          </div>

          <div className="card">
            <h2>{t.guide.termsTitle}</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t.guide.termCol}</th>
                    <th>{t.guide.meaningCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {t.guide.terms.map(([term, desc]) => (
                    <tr key={term}>
                      <td>
                        <strong>{term}</strong>
                      </td>
                      <td>{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="btn-row" style={{ marginTop: "1rem" }}>
              <button className="btn" onClick={() => setTab("explorer")}>
                {t.guide.ctaExplore}
              </button>
              <button className="btn-ghost" onClick={() => setTab("calculator")}>
                {t.guide.ctaCalc}
              </button>
            </div>
          </div>
        </>
      )}

      {tab === "feedback" && (
        <div className="card">
          <h2>{t.feedback.title}</h2>
          <p className="subtitle" style={{ marginBottom: "1.1rem" }}>
            {t.feedback.subtitle}
          </p>

          {fbDone ? (
            <div className="success-box">
              <strong style={{ color: "var(--green)", fontSize: "1rem" }}>
                {t.feedback.thanksTitle}
              </strong>
              <p className="subtitle" style={{ marginTop: "0.35rem", marginBottom: "0.9rem" }}>
                {t.feedback.thanksBody}
              </p>
              <button
                className="btn-ghost"
                onClick={() => {
                  setFbDone(false);
                  setFbMessage("");
                  setFbError("");
                }}
              >
                {t.feedback.sendAnother}
              </button>
            </div>
          ) : (
            <form
              className="feedback-form"
              onSubmit={async (e) => {
                e.preventDefault();
                setFbError("");
                if (fbMessage.trim().length < 3) {
                  setFbError(t.feedback.errShort);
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
                          subject: `[How much is he worth?] ${fbCategory} from ${fbName.trim() || "Anonymous"}`,
                          from_name: "How much is he worth?",
                          category: fbCategory,
                          name: fbName.trim() || "Anonymous",
                          contact: fbContact.trim() || "—",
                          message: fbMessage.trim(),
                        }),
                      })
                    );
                  }

                  const results = await Promise.allSettled(requests);
                  const anyOk = results.some((r) => r.status === "fulfilled" && r.value.ok);
                  if (!anyOk) throw new Error("Could not submit feedback right now.");
                  setFbDone(true);
                } catch {
                  setFbError(t.feedback.errSend);
                } finally {
                  setFbSending(false);
                }
              }}
            >
              <div className="subtabs" style={{ marginBottom: "0.1rem" }}>
                {t.feedback.categories.map((cat) => (
                  <button
                    type="button"
                    key={cat.value}
                    className={`subtab ${fbCategory === cat.value ? "active" : ""}`}
                    onClick={() => setFbCategory(cat.value)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="feedback-row">
                <label>
                  {t.feedback.nameLabel}
                  <input
                    type="text"
                    maxLength={80}
                    placeholder={t.feedback.namePlaceholder}
                    value={fbName}
                    onChange={(e) => setFbName(e.target.value)}
                  />
                </label>
                <label>
                  {t.feedback.contactLabel}
                  <input
                    type="text"
                    maxLength={120}
                    placeholder={t.feedback.contactPlaceholder}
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
                {fmtTemplate(t.feedback.messageLabel, { n: fbMessage.length })}
                <textarea
                  required
                  maxLength={1000}
                  placeholder={t.feedback.messagePlaceholder}
                  value={fbMessage}
                  onChange={(e) => setFbMessage(e.target.value)}
                />
              </label>

              {fbError && <div className="error-box">{fbError}</div>}

              <div className="btn-row">
                <button className="btn" type="submit" disabled={fbSending}>
                  {fbSending ? t.feedback.sending : t.feedback.sendBtn}
                </button>
                <a
                  className="github-link"
                  href="https://github.com/edwin933721-arch/MLB-Player-Salary-Prediction/issues/new"
                  target="_blank"
                  rel="noreferrer"
                >
                  {t.feedback.githubIssue}
                </a>
              </div>
            </form>
          )}
        </div>
      )}

      {selected && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={selected.name}
          onClick={() => setSelected(null)}
        >
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 style={{ fontSize: "1.35rem", marginBottom: "0.25rem" }}>
                  {selected.name}{" "}
                  <span
                    className={`pill ${isMultiTeam(selected.team) ? "hint-abbr" : ""}`}
                    title={
                      isMultiTeam(selected.team)
                        ? fmtTemplate(t.table.tooltipMultiTeam, { n: teamCount(selected.team) })
                        : undefined
                    }
                  >
                    {selected.team}
                  </span>
                </h2>
                <p className="subtitle">
                  {playerMode === "pitcher" ? roleLabel(selected.role) : selected.pos_group} ·{" "}
                  {tierLabel(selected.experience)} ·{" "}
                  {fmtTemplate(t.kpi.ageLabel, { age: selected.age ?? "—" })} ·{" "}
                  {fmtTemplate(t.kpi.priorSeasonsLabel, { n: selected.prior_seasons })}
                </p>
              </div>
              <button
                type="button"
                className="modal-close"
                aria-label={t.drawer.close}
                onClick={() => setSelected(null)}
              >
                ×
              </button>
            </div>

            <div className="kpi-grid">
              <div className="kpi">
                <div className="kpi-label">
                  {selected.actual_salary_usd != null
                    ? fmtTemplate(t.kpi.actualYear, { year: selected.year })
                    : t.kpi.latestKnownSalary}
                </div>
                <div className="kpi-value">
                  {fmtUSD(selected.actual_salary_usd ?? selected.last_salary_usd)}
                </div>
                <div className="kpi-sub">
                  {datasetTag(selected.dataset)}
                  {selected.actual_salary_usd != null
                    ? ` · ${t.kpi.prevPrefix}: ${fmtUSD(selected.last_salary_usd)}`
                    : ""}
                </div>
              </div>

              <div className="kpi highlight">
                <div className="kpi-label">
                  {selected.dataset === "projected_2027"
                    ? t.kpi.projected2027
                    : t.kpi.ensemblePredicted}
                </div>
                <div className="kpi-value">{fmtPredM(selected.predicted_salary_usd)}</div>
                {(() => {
                  const rng = fmtRange(selected.predicted_salary_usd, activeRmseUsd);
                  const base = selected.actual_salary_usd ?? selected.last_salary_usd;
                  const delta = base != null ? selected.predicted_salary_usd - base : null;
                  return (
                    <>
                      {delta != null ? (
                        <div className={`kpi-sub ${delta >= 0 ? "pos" : "neg"}`}>
                          {delta >= 0 ? "+" : "−"}
                          {fmtPredM(Math.abs(delta))}{" "}
                          {selected.actual_salary_usd != null ? t.kpi.vsActual : t.kpi.vsPrevSalary}
                        </div>
                      ) : (
                        <div className="kpi-sub">{t.kpi.noPriorSalary}</div>
                      )}
                      {rng && (
                        <div className="kpi-sub">
                          {fmtTemplate(
                            playerMode === "pitcher" ? t.table.rmseRangeNote : t.posUI.rmseRangeNote,
                            rng
                          )}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              <div className="kpi">
                <div className="kpi-label">{t.kpi.modelBreakdown}</div>
                <div className="kpi-value" style={{ fontSize: "1.1rem" }}>
                  RF: {fmtPredM(selected.rf_predicted_usd)}
                </div>
                <div className="kpi-sub">XGB: {fmtPredM(selected.xgb_predicted_usd)}</div>
              </div>

              <div className="kpi">
                <div className="kpi-label">
                  {playerMode === "pitcher" ? t.kpi.prevPitchingLine : t.posUI.prevBattingLine}
                </div>
                <div className="kpi-value" style={{ fontSize: "1.1rem" }}>
                  {playerMode === "pitcher" ? (
                    <>
                      {selected.era != null ? `${selected.era.toFixed(2)} ERA` : t.kpi.didNotPitch}
                      {selected.prev_war != null ? ` · ${selected.prev_war.toFixed(1)} bWAR` : ""}
                    </>
                  ) : (
                    <>
                      {selected.ops != null ? `${selected.ops.toFixed(3)} OPS` : "—"}
                      {selected.hr != null ? ` · ${selected.hr} HR` : ""}
                      {selected.prev_war != null ? ` · ${selected.prev_war.toFixed(1)} est. WAR` : ""}
                    </>
                  )}
                </div>
                <div className="kpi-sub">
                  {playerMode === "pitcher" ? (
                    <>
                      {selected.innings != null
                        ? `${selected.innings} IP · ${selected.whip ?? "—"} WHIP · ${selected.k9 ?? "—"} K/9`
                        : t.kpi.missingPrevSeason}
                      {selected.career_war != null ? ` · Career ${selected.career_war.toFixed(1)} WAR` : ""}
                      {selected.cost_per_war != null ? ` · ${t.table.costPerWarLabel}: ${fmtPredM(selected.cost_per_war)}` : ""}
                    </>
                  ) : (
                    <>
                      {selected.avg != null ? `${selected.avg.toFixed(3)} AVG` : "—"}
                      {selected.rbi != null ? ` · ${selected.rbi} RBI` : ""}
                      {selected.sb != null ? ` · ${selected.sb} SB` : ""}
                      {selected.oaa != null ? ` · OAA ${selected.oaa > 0 ? "+" : ""}${selected.oaa}` : ""}
                      {selected.frv != null ? ` · FRV ${selected.frv > 0 ? "+" : ""}${selected.frv}` : ""}
                      {selected.career_war != null ? ` · Career ${selected.career_war.toFixed(1)} est. WAR` : ""}
                      {selected.cost_per_war != null ? ` · ${t.table.costPerWarLabel}: ${fmtPredM(selected.cost_per_war)}` : ""}
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="btn-row">
              <button className="btn" onClick={() => loadPlayerIntoCalculator(selected)}>
                {t.drawer.runWhatIf}
              </button>
              <button className="btn-ghost" onClick={() => setShowGlossary(true)}>
                {t.statsGuideBtn}
              </button>
            </div>

            <div className="ext-links">
              <span className="subtitle" style={{ fontSize: "0.78rem" }}>
                {t.extLinksLabel}
              </span>
              <a
                className="ext-link"
                href={
                  selected.bbref_url ||
                  `https://www.baseball-reference.com/search/search.fcgi?search=${encodeURIComponent(selected.name)}`
                }
                target="_blank"
                rel="noreferrer"
              >
                {t.brefLabel}
              </a>
              {(selected.savant_url || (playerMode === "position" && /^\d+$/.test(String(selected.player_id)))) && (
                <a
                  className="ext-link"
                  href={
                    selected.savant_url ||
                    `https://baseballsavant.mlb.com/savant-player/${selected.player_id}`
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  {t.savantLabel}
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {showGlossary && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={t.glossary.title}
          onClick={() => setShowGlossary(false)}
        >
          <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 style={{ fontSize: "1.25rem", marginBottom: "0.2rem" }}>
                  {t.glossary.title}
                </h2>
                <p className="subtitle">{t.glossary.subtitle}</p>
              </div>
              <button
                type="button"
                className="modal-close"
                aria-label={t.drawer.close}
                onClick={() => setShowGlossary(false)}
              >
                ×
              </button>
            </div>

            {t.glossary.groups.map((grp) => (
              <div className="glossary-group" key={grp.heading}>
                <h3>{grp.heading}</h3>
                {grp.items.map(([term, desc]) => (
                  <div className="glossary-item" key={term}>
                    <strong>{term}</strong>
                    <p>{desc}</p>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      <footer>
        {t.footer} ·{" "}
        <button className="link-btn" onClick={() => setTab("feedback")}>
          {t.footerFeedback}
        </button>
      </footer>
    </div>
  );
}

"""Automated MLB pitcher stats fetcher using the free MLB Stats API.

Fetches season pitching totals from https://statsapi.mlb.com/api/v1/stats
and writes a normalized JSON snapshot to backend/data/latest_stats.json.
Designed to run daily via GitHub Actions.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import requests

OUT_PATH = Path(__file__).resolve().parent.parent / "backend" / "data" / "latest_stats.json"
STATS_URL = "https://statsapi.mlb.com/api/v1/stats"


def fetch_pitching_leaders(season: int, limit: int = 200) -> List[Dict[str, Any]]:
    params = {
        "stats": "season",
        "group": "pitching",
        "season": season,
        "playerPool": "ALL",
        "limit": limit,
        "sortStat": "inningsPitched",
        "order": "desc",
    }
    resp = requests.get(STATS_URL, params=params, timeout=30)
    resp.raise_for_status()
    data = resp.json()
    splits = (data.get("stats") or [{}])[0].get("splits") or []

    rows: List[Dict[str, Any]] = []
    for item in splits:
        stat = item.get("stat") or {}
        player = item.get("player") or {}
        team = item.get("team") or {}
        games = int(stat.get("gamesPlayed", 0) or 0)
        starts = int(stat.get("gamesStarted", 0) or 0)
        role = "Starter" if games > 0 and (starts / games) >= 0.5 else "Reliever"

        rows.append(
            {
                "player_id": str(player.get("id", "")),
                "name": player.get("fullName", ""),
                "team": team.get("name", ""),
                "season": season,
                "role": role,
                "prev_G": games,
                "prev_GS": starts,
                "prev_W": int(stat.get("wins", 0) or 0),
                "prev_L": int(stat.get("losses", 0) or 0),
                "prev_SV": int(stat.get("saves", 0) or 0),
                "prev_IPouts": int(stat.get("outs", 0) or 0),
                "prev_H": int(stat.get("hits", 0) or 0),
                "prev_R": int(stat.get("runs", 0) or 0),
                "prev_ER": int(stat.get("earnedRuns", 0) or 0),
                "prev_HR": int(stat.get("homeRuns", 0) or 0),
                "prev_BB": int(stat.get("baseOnBalls", 0) or 0),
                "prev_IBB": int(stat.get("intentionalWalks", 0) or 0),
                "prev_SO": int(stat.get("strikeOuts", 0) or 0),
                "prev_HBP": int(stat.get("hitByPitch", 0) or 0),
                "prev_BK": int(stat.get("balks", 0) or 0),
                "prev_WP": int(stat.get("wildPitches", 0) or 0),
                "prev_GF": int(stat.get("gamesFinished", 0) or 0),
                "prev_CG": int(stat.get("completeGames", 0) or 0),
                "prev_SHO": int(stat.get("shutouts", 0) or 0),
                "era": float(stat.get("era", 0.0) or 0.0),
                "innings": stat.get("inningsPitched", "0.0"),
            }
        )
    return rows


def main() -> None:
    season = int(sys.argv[1]) if len(sys.argv) > 1 else datetime.now(timezone.utc).year
    rows = fetch_pitching_leaders(season=season)
    payload = {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "season": season,
        "count": len(rows),
        "pitchers": rows,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with OUT_PATH.open("w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
    print(f"Saved {len(rows)} pitcher records for {season} to {OUT_PATH}")


if __name__ == "__main__":
    main()

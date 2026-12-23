"""FastAPI backend for VALORANT Tactical Intelligence Suite."""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Iterator, Literal

import duckdb
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from analytics.operator_profiler import (
    get_operator_summary,
    get_player_operator_timeline,
)
from analytics.utility_intel import (
    MAX_HEATMAP_LIMIT,
    get_utility_heatmap,
    get_utility_summary,
)

logger = logging.getLogger("backend")

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB_RELATIVE = Path("data/valorant_intel.duckdb")
DIST_DIR = REPO_ROOT / "frontend" / "dist"
DUCKDB_CONFIG = {
    "memory_limit": "192MB",
    "threads": "1",
}


def resolve_db_path() -> Path:
    """Resolve DB_PATH relative to the application repository root."""
    raw = os.environ.get("DB_PATH")
    candidate = Path(raw) if raw else DEFAULT_DB_RELATIVE
    if not candidate.is_absolute():
        candidate = REPO_ROOT / candidate
    return candidate.resolve()


def get_readonly_conn() -> Iterator[duckdb.DuckDBPyConnection]:
    """FastAPI dependency yielding a short-lived read-only DuckDB connection."""
    db_path = resolve_db_path()
    if not db_path.is_file():
        raise HTTPException(
            status_code=503,
            detail="Analytics database is unavailable.",
        )
    conn: duckdb.DuckDBPyConnection | None = None
    try:
        conn = duckdb.connect(
            str(db_path),
            read_only=True,
            config=DUCKDB_CONFIG,
        )
    except Exception as exc:
        logger.exception("Database connection error: %s", exc)
        raise HTTPException(
            status_code=503,
            detail="Analytics database could not be opened.",
        ) from exc
    try:
        yield conn
    finally:
        conn.close()


# --- Pydantic Response Models ---


class HealthResponse(BaseModel):
    status: str
    database_available: bool


class QualityResponse(BaseModel):
    database_available: bool
    integrity_status: Literal["healthy", "issues_detected"]
    total_series: int
    matches: int
    rounds: int
    player_round_states: int
    kills: int
    ability_casts: int
    orphan_rounds: int
    orphan_kills: int
    orphan_ability_casts: int


class MatchItem(BaseModel):
    series_id: str | None
    game_id: str
    team_a_id: str | None
    team_a_name: str | None
    team_b_id: str | None
    team_b_name: str | None
    started_at: str | None
    round_count: int


class MatchesResponse(BaseModel):
    total_matches: int
    matches: list[MatchItem]


class RoundRef(BaseModel):
    game_id: str
    round_number: int


class OperatorPlayerSummary(BaseModel):
    player_id: str
    player_name: str | None
    team_id: str | None
    rounds_observed: int
    held_operator_post_buy: int
    op_hold_rate: float
    inferred_op_acquisitions: int
    retained_op_end: int
    op_retention_rate: float
    operator_kills: int
    operator_first_kills: int
    avg_loadout_on_op_kill: float | None
    evidence_event_ids: list[str]
    evidence_rounds: list[RoundRef]
    evidence_count: int


class OperatorTeamSummary(BaseModel):
    team_id: str
    team_name: str | None
    rounds_observed: int
    held_operator_post_buy: int
    op_hold_rate: float
    inferred_op_acquisitions: int
    retained_op_end: int
    op_retention_rate: float
    operator_kills: int
    operator_first_kills: int
    avg_loadout_on_op_kill: float | None
    evidence_event_ids: list[str]
    evidence_rounds: list[RoundRef]
    evidence_count: int


class OperatorSummaryResponse(BaseModel):
    filters: dict[str, str | None]
    players: list[OperatorPlayerSummary]
    teams: list[OperatorTeamSummary]


class OperatorKillEntry(BaseModel):
    event_id: str
    game_id: str | None
    round_number: int | None
    killer_x: float | None
    killer_y: float | None
    victim_id: str | None
    victim_name: str | None
    first_kill: bool | None


class PlayerOperatorRoundEntry(BaseModel):
    game_id: str
    round_number: int
    player_id: str
    player_name: str | None
    team_id: str | None
    side: str | None
    pre_money: int | None
    post_money: int | None
    post_loadout_value: int | None
    held_operator_start: bool | None
    held_operator_post_buy: bool | None
    held_operator_end: bool | None
    inferred_op_acquisition: bool | None
    holder_state_changed: bool | None
    operator_kills: list[OperatorKillEntry]


class PlayerOperatorTimelineResponse(BaseModel):
    player_id: str
    game_id: str | None
    total_rounds: int
    rounds: list[PlayerOperatorRoundEntry]


class UtilitySummaryItem(BaseModel):
    ability: str | None
    slot: str | None
    player_id: str | None
    usage_count: int
    avg_charges_consumed: float | None
    quality_counts: dict[str, int]
    evidence_count: int
    grid_event_ids: list[str]


class UtilitySummaryResponse(BaseModel):
    filters: dict[str, str | None]
    total_casts: int
    items: list[UtilitySummaryItem]


class UtilityCastPoint(BaseModel):
    grid_event_id: str
    game_id: str | None
    player_id: str | None
    ability: str | None
    slot: str | None
    pos_x: float
    pos_y: float
    pos_z: float | None
    view_x: float | None
    view_y: float | None
    view_z: float | None
    quality: str | None


class UtilityCluster(BaseModel):
    centroid_x: float
    centroid_y: float
    cast_count: int
    mean_view_x: float | None
    mean_view_y: float | None
    mean_view_z: float | None
    grid_event_ids: list[str]


class UtilityHeatmapResponse(BaseModel):
    filters: dict[str, str | int | None]
    point_count: int
    cluster_count: int
    points: list[UtilityCastPoint]
    clusters: list[UtilityCluster]


# --- FastAPI Application ---

app = FastAPI(
    title="VALORANT Tactical Intelligence Suite API",
    version="0.2.0",
    description="Deterministic, evidence-backed Operator and Utility analytics API.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["GET"],
    allow_headers=["*"],
)


@app.get("/api/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Report application status and read-only DuckDB availability."""
    db_path = resolve_db_path()
    available = False
    if db_path.is_file():
        conn: duckdb.DuckDBPyConnection | None = None
        try:
            conn = duckdb.connect(
                str(db_path),
                read_only=True,
                config=DUCKDB_CONFIG,
            )
            conn.execute("SELECT 1").fetchone()
            available = True
        except Exception:
            available = False
        finally:
            if conn is not None:
                conn.close()
    return HealthResponse(
        status="ok" if available else "degraded",
        database_available=available,
    )


def _get_quality_metrics(conn: duckdb.DuckDBPyConnection) -> QualityResponse:
    """Return table counts and referential-integrity metrics from DuckDB."""
    row = conn.execute(
        """
        SELECT
            (SELECT COUNT(DISTINCT series_id) FROM matches) AS total_series,
            (SELECT COUNT(*) FROM matches) AS matches,
            (SELECT COUNT(*) FROM rounds) AS rounds,
            (SELECT COUNT(*) FROM player_round_states) AS player_round_states,
            (SELECT COUNT(*) FROM kills) AS kills,
            (SELECT COUNT(*) FROM ability_casts) AS ability_casts,
            (
                SELECT COUNT(*)
                FROM rounds r
                WHERE NOT EXISTS (
                    SELECT 1 FROM matches m WHERE m.game_id = r.game_id
                )
            ) AS orphan_rounds,
            (
                SELECT COUNT(*)
                FROM kills k
                WHERE NOT EXISTS (
                    SELECT 1 FROM matches m WHERE m.game_id = k.game_id
                )
            ) AS orphan_kills,
            (
                SELECT COUNT(*)
                FROM ability_casts a
                WHERE NOT EXISTS (
                    SELECT 1 FROM matches m WHERE m.game_id = a.game_id
                )
            ) AS orphan_ability_casts
        """
    ).fetchone()
    orphan_counts = tuple(int(value) for value in row[6:9])
    return QualityResponse(
        database_available=True,
        integrity_status="healthy" if not any(orphan_counts) else "issues_detected",
        total_series=int(row[0]),
        matches=int(row[1]),
        rounds=int(row[2]),
        player_round_states=int(row[3]),
        kills=int(row[4]),
        ability_casts=int(row[5]),
        orphan_rounds=orphan_counts[0],
        orphan_kills=orphan_counts[1],
        orphan_ability_casts=orphan_counts[2],
    )


@app.get("/api/quality", response_model=QualityResponse)
def database_quality(
    conn: duckdb.DuckDBPyConnection = Depends(get_readonly_conn),
) -> QualityResponse:
    """Report database row counts and referential-integrity status."""
    return _get_quality_metrics(conn)


@app.get("/api/matches", response_model=MatchesResponse)
def list_matches(
    conn: duckdb.DuckDBPyConnection = Depends(get_readonly_conn),
) -> MatchesResponse:
    """Return available games, series, teams, and round counts."""
    rows = conn.execute(
        """
        SELECT
            m.series_id,
            m.game_id,
            m.team_a_id,
            m.team_a_name,
            m.team_b_id,
            m.team_b_name,
            CAST(m.started_at AS VARCHAR) AS started_at,
            COUNT(r.round_number) AS round_count
        FROM matches m
        LEFT JOIN rounds r ON m.game_id = r.game_id
        GROUP BY
            m.series_id,
            m.game_id,
            m.team_a_id,
            m.team_a_name,
            m.team_b_id,
            m.team_b_name,
            m.started_at
        ORDER BY m.started_at NULLS LAST, m.game_id
        """
    ).fetchall()
    matches = [
        MatchItem(
            series_id=r[0],
            game_id=r[1],
            team_a_id=r[2],
            team_a_name=r[3],
            team_b_id=r[4],
            team_b_name=r[5],
            started_at=r[6],
            round_count=int(r[7]),
        )
        for r in rows
    ]
    return MatchesResponse(total_matches=len(matches), matches=matches)


@app.get("/api/operators/summary", response_model=OperatorSummaryResponse)
def operator_summary(
    team_id: str | None = Query(default=None, min_length=1),
    side: Literal["attacker", "defender"] | None = Query(default=None),
    conn: duckdb.DuckDBPyConnection = Depends(get_readonly_conn),
) -> OperatorSummaryResponse:
    """Return per-player and per-team Operator statistics with evidence IDs."""
    result = get_operator_summary(conn, team_id=team_id, side=side)
    return OperatorSummaryResponse(**result)


@app.get("/api/operators/{player_id}/timeline", response_model=PlayerOperatorTimelineResponse)
def player_operator_timeline(
    player_id: str,
    game_id: str | None = Query(default=None, min_length=1),
    conn: duckdb.DuckDBPyConnection = Depends(get_readonly_conn),
) -> PlayerOperatorTimelineResponse:
    """Return round-by-round Operator snapshot timeline and confirmed Operator kills."""
    result = get_player_operator_timeline(conn, player_id=player_id, game_id=game_id)
    return PlayerOperatorTimelineResponse(**result)


@app.get("/api/utility/summary", response_model=UtilitySummaryResponse)
def utility_summary(
    player_id: str | None = Query(default=None, min_length=1),
    ability: str | None = Query(default=None, min_length=1),
    conn: duckdb.DuckDBPyConnection = Depends(get_readonly_conn),
) -> UtilitySummaryResponse:
    """Return quality-filtered ability usage statistics with evidence IDs."""
    result = get_utility_summary(conn, player_id=player_id, ability=ability)
    return UtilitySummaryResponse(**result)


@app.get("/api/utility/heatmap", response_model=UtilityHeatmapResponse)
def utility_heatmap(
    player_id: str | None = Query(default=None, min_length=1),
    ability: str | None = Query(default=None, min_length=1),
    limit: int = Query(default=500, ge=1, le=MAX_HEATMAP_LIMIT),
    conn: duckdb.DuckDBPyConnection = Depends(get_readonly_conn),
) -> UtilityHeatmapResponse:
    """Return spatial cast points and observed recurring cast clusters."""
    result = get_utility_heatmap(conn, player_id=player_id, ability=ability, limit=limit)
    return UtilityHeatmapResponse(**result)


def _configure_frontend(application: FastAPI, dist_dir: Path) -> None:
    """Serve the built frontend when its production assets are available."""
    frontend_dir = dist_dir.resolve()
    index_path = frontend_dir / "index.html"
    assets_dir = frontend_dir / "assets"
    if not index_path.is_file() or not assets_dir.is_dir():
        return

    application.mount("/assets", StaticFiles(directory=assets_dir), name="frontend-assets")

    @application.get("/{frontend_path:path}", include_in_schema=False)
    async def serve_frontend(frontend_path: str) -> FileResponse:
        if frontend_path == "api" or frontend_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not Found")

        requested_path = (frontend_dir / frontend_path).resolve()
        if not requested_path.is_relative_to(frontend_dir):
            raise HTTPException(status_code=404, detail="Not Found")
        if requested_path.is_file():
            return FileResponse(requested_path)
        if Path(frontend_path).suffix:
            raise HTTPException(status_code=404, detail="Not Found")
        return FileResponse(index_path)


_configure_frontend(app, DIST_DIR)

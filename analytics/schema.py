"""DuckDB schema definitions for VALORANT Tactical Intelligence Suite."""

from __future__ import annotations

from pathlib import Path
import duckdb


SCHEMA_DDL: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS matches (
        series_id VARCHAR,
        game_id VARCHAR PRIMARY KEY,
        team_a_id VARCHAR,
        team_a_name VARCHAR,
        team_b_id VARCHAR,
        team_b_name VARCHAR,
        started_at TIMESTAMPTZ
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS rounds (
        game_id VARCHAR,
        round_number INTEGER,
        winner_team_id VARCHAR,
        attacker_team_id VARCHAR,
        defender_team_id VARCHAR,
        bomb_planted BOOLEAN,
        started_at TIMESTAMPTZ,
        PRIMARY KEY (game_id, round_number)
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS player_round_states (
        game_id VARCHAR,
        round_number INTEGER,
        player_id VARCHAR,
        player_name VARCHAR,
        team_id VARCHAR,
        side VARCHAR,
        character_id VARCHAR,
        pre_money INTEGER,
        post_money INTEGER,
        post_loadout_value INTEGER,
        post_net_worth INTEGER,
        current_armor INTEGER,
        held_operator_start BOOLEAN,
        held_operator_post_buy BOOLEAN,
        held_operator_end BOOLEAN,
        inferred_op_acquisition BOOLEAN,
        PRIMARY KEY (game_id, round_number, player_id)
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS kills (
        event_id VARCHAR PRIMARY KEY,
        series_id VARCHAR,
        game_id VARCHAR,
        round_number INTEGER,
        occurred_at TIMESTAMPTZ,
        killer_id VARCHAR,
        killer_name VARCHAR,
        killer_team_id VARCHAR,
        killer_side VARCHAR,
        killer_x DOUBLE,
        killer_y DOUBLE,
        killer_loadout INTEGER,
        victim_id VARCHAR,
        victim_name VARCHAR,
        victim_team_id VARCHAR,
        victim_x DOUBLE,
        victim_y DOUBLE,
        victim_loadout INTEGER,
        weapon VARCHAR,
        is_ability_or_other BOOLEAN,
        first_kill BOOLEAN
    );
    """,
    """
    CREATE TABLE IF NOT EXISTS ability_casts (
        grid_event_id VARCHAR PRIMARY KEY,
        series_id VARCHAR,
        game_id VARCHAR,
        occurred_at TIMESTAMPTZ,
        player_id VARCHAR,
        ability VARCHAR,
        slot VARCHAR,
        charges_consumed INTEGER,
        pos_x DOUBLE,
        pos_y DOUBLE,
        pos_z DOUBLE,
        view_x DOUBLE,
        view_y DOUBLE,
        view_z DOUBLE,
        vel_x DOUBLE,
        vel_y DOUBLE,
        vel_z DOUBLE,
        quality VARCHAR
    );
    """,
)


def connect_db(db_path: Path | str) -> duckdb.DuckDBPyConnection:
    """Open a DuckDB connection, creating parent directories for file-backed DBs."""
    db_str = str(db_path)
    if db_str != ":memory:":
        Path(db_str).parent.mkdir(parents=True, exist_ok=True)
    return duckdb.connect(db_str)


def init_schema(conn: duckdb.DuckDBPyConnection) -> None:
    """Create all Phase 1 tables if they do not already exist."""
    for ddl in SCHEMA_DDL:
        conn.execute(ddl)

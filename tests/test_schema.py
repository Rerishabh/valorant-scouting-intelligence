"""Unit tests for DuckDB schema initialization."""

from __future__ import annotations

from pathlib import Path

from analytics.schema import connect_db, init_schema


def test_init_schema_creates_all_tables() -> None:
    conn = connect_db(":memory:")
    try:
        init_schema(conn)
        tables = {
            row[0]
            for row in conn.execute(
                "SELECT table_name FROM information_schema.tables WHERE table_schema = 'main'"
            ).fetchall()
        }
        assert tables == {
            "matches",
            "rounds",
            "player_round_states",
            "kills",
            "ability_casts",
        }
    finally:
        conn.close()


def test_init_schema_is_idempotent(tmp_path: Path) -> None:
    db_path = tmp_path / "nested" / "test.duckdb"
    conn = connect_db(db_path)
    try:
        init_schema(conn)
        init_schema(conn)
        assert db_path.exists()
        cols = [
            row[0]
            for row in conn.execute("DESCRIBE player_round_states").fetchall()
        ]
        assert "inferred_op_acquisition" in cols
        assert "held_operator_post_buy" in cols
    finally:
        conn.close()

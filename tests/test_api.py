"""Unit and FastAPI integration tests for Phase 2 analytics and endpoints."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from analytics.schema import connect_db, init_schema
from analytics.utility_intel import get_utility_heatmap
import backend.main as backend_main
from backend.main import app


@pytest.fixture()
def seeded_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Create a temporary DuckDB populated with synthetic Operator and Utility records."""
    db_path = tmp_path / "phase2_test.duckdb"
    conn = connect_db(db_path)
    try:
        init_schema(conn)

        conn.execute(
            """
            INSERT INTO matches VALUES
            ('s1', 'g1', 't1', 'Alpha', 't2', 'Beta', '2025-01-16T22:00:00Z'),
            ('s1', 'g2', 't1', 'Alpha', 't2', 'Beta', '2025-01-16T23:00:00Z')
            """
        )

        conn.execute(
            """
            INSERT INTO rounds VALUES
            ('g1', 1, 't1', 't2', 't1', FALSE, '2025-01-16T22:01:00Z'),
            ('g1', 2, 't1', 't2', 't1', TRUE,  '2025-01-16T22:03:00Z'),
            ('g1', 3, 't2', 't2', 't1', FALSE, '2025-01-16T22:05:00Z'),
            ('g2', 1, 't2', 't1', 't2', FALSE, '2025-01-16T23:01:00Z')
            """
        )

        # p1 (Alpha, defender in g1, attacker in g2):
        # g1 r1: pre=False, post=True (acq=True), end=True (retained, holder_state_changed=False)
        # g1 r2: pre=True,  post=True (acq=False), end=False (lost, holder_state_changed=True)
        # g1 r3: pre=False, post=NULL, end=NULL (NULL must not be counted as False in hold_rate!)
        # g2 r1: pre=False, post=False (acq=False), end=False (holder_state_changed=False)
        # p2 (Beta, attacker in g1):
        # g1 r1: pre=False, post=False, end=False
        conn.execute(
            """
            INSERT INTO player_round_states VALUES
            ('g1', 1, 'p1', 'OpStar', 't1', 'defender', 'chamber', 5500, 800, 5700, 6500, 50, FALSE, TRUE,  TRUE,  TRUE),
            ('g1', 2, 'p1', 'OpStar', 't1', 'defender', 'chamber', 4000, 3800, 5700, 9500, 50, TRUE,  TRUE,  FALSE, FALSE),
            ('g1', 3, 'p1', 'OpStar', 't1', 'defender', 'chamber', 2000, NULL, NULL, NULL, NULL, FALSE, NULL,  NULL,  NULL),
            ('g2', 1, 'p1', 'OpStar', 't1', 'attacker', 'chamber', 800,  0,   800,  800,  0,  FALSE, FALSE, FALSE, FALSE),
            ('g1', 1, 'p2', 'Rifler', 't2', 'attacker', 'jett',    4500, 600, 3900, 4500, 50, FALSE, FALSE, FALSE, FALSE)
            """
        )

        # Kills:
        # k1: p1 operator first kill (loadout 5700)
        # k2: p1 operator kill (loadout 5900, not first_kill)
        # k3: p1 NULL weapon attribution (must NOT count as operator kill)
        # k4: p2 vandal kill (must NOT count as operator kill)
        conn.execute(
            """
            INSERT INTO kills VALUES
            ('k1', 's1', 'g1', 1, '2025-01-16T22:01:30Z', 'p1', 'OpStar', 't1', 'defender', 100.0, 200.0, 5700, 'p2', 'Rifler', 't2', 300.0, 400.0, 3900, 'operator', FALSE, TRUE),
            ('k2', 's1', 'g1', 2, '2025-01-16T22:03:30Z', 'p1', 'OpStar', 't1', 'defender', 150.0, 250.0, 5900, 'p2', 'Rifler', 't2', 350.0, 450.0, 3900, 'operator', FALSE, FALSE),
            ('k3', 's1', 'g1', 2, '2025-01-16T22:03:45Z', 'p1', 'OpStar', 't1', 'defender', 160.0, 260.0, 5900, 'p2', 'Rifler', 't2', 360.0, 460.0, 3900, NULL,       NULL,  FALSE),
            ('k4', 's1', 'g1', 3, '2025-01-16T22:05:30Z', 'p2', 'Rifler', 't2', 'attacker', 500.0, 600.0, 3900, 'p1', 'OpStar', 't1', 100.0, 200.0, 2900, 'vandal',   FALSE, TRUE)
            """
        )

        # Ability casts:
        # c1, c2: close together (~100 units apart) -> same cluster, quality='ok'
        # c3: far away (5000, 5000) -> second cluster, quality='ok', NULL charges_consumed
        # c4: quality='gap_exceeded' -> excluded by default quality='ok' filter
        conn.execute(
            """
            INSERT INTO ability_casts VALUES
            ('c1', 's1', 'g1', '2025-01-16T22:01:10Z', 'p1', 'trademark', 'GRENADE',   1,    100.0, 100.0, 10.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 'ok'),
            ('c2', 's1', 'g1', '2025-01-16T22:03:10Z', 'p1', 'trademark', 'GRENADE',   2,    180.0, 160.0, 10.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 'ok'),
            ('c3', 's1', 'g1', '2025-01-16T22:05:10Z', 'p1', 'trademark', 'GRENADE',   NULL, 5000.0, 5000.0, 10.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 'ok'),
            ('c4', 's1', 'g1', '2025-01-16T22:05:20Z', 'p1', 'trademark', 'GRENADE',   1,    100.0, 100.0, 10.0, 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 'gap_exceeded')
            """
        )
    finally:
        conn.close()

    monkeypatch.setenv("DB_PATH", str(db_path))
    return db_path


def test_health_and_missing_db(seeded_db: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    client = TestClient(app)
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "database_available": True}

    monkeypatch.setenv("DB_PATH", str(tmp_path / "missing.duckdb"))
    resp_missing = client.get("/api/health")
    assert resp_missing.status_code == 200
    assert resp_missing.json() == {"status": "degraded", "database_available": False}

    resp_503 = client.get("/api/matches")
    assert resp_503.status_code == 503


def test_readonly_connections_use_resource_limits(
    seeded_db: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    original_connect = backend_main.duckdb.connect
    connection_calls: list[tuple[tuple[object, ...], dict[str, object]]] = []

    def recording_connect(*args: object, **kwargs: object):
        connection_calls.append((args, kwargs.copy()))
        return original_connect(*args, **kwargs)

    monkeypatch.setattr(backend_main.duckdb, "connect", recording_connect)
    client = TestClient(app)

    assert client.get("/api/health").status_code == 200
    assert client.get("/api/matches").status_code == 200
    assert len(connection_calls) == 2
    for args, kwargs in connection_calls:
        assert args == (str(seeded_db),)
        assert kwargs == {
            "read_only": True,
            "config": {"memory_limit": "192MB", "threads": "1"},
        }


def test_matches_endpoint(seeded_db: Path) -> None:
    client = TestClient(app)
    resp = client.get("/api/matches")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_matches"] == 2
    assert [m["game_id"] for m in data["matches"]] == ["g1", "g2"]
    assert data["matches"][0]["round_count"] == 3
    assert data["matches"][1]["round_count"] == 1


def test_quality_endpoint_counts_and_healthy_status(seeded_db: Path) -> None:
    client = TestClient(app)
    resp = client.get("/api/quality")
    assert resp.status_code == 200
    assert resp.json() == {
        "database_available": True,
        "integrity_status": "healthy",
        "total_series": 1,
        "matches": 2,
        "rounds": 4,
        "player_round_states": 5,
        "kills": 4,
        "ability_casts": 4,
        "orphan_rounds": 0,
        "orphan_kills": 0,
        "orphan_ability_casts": 0,
    }


def test_quality_endpoint_detects_orphan_records(seeded_db: Path) -> None:
    conn = connect_db(seeded_db)
    try:
        conn.execute(
            "UPDATE rounds SET game_id = ? WHERE game_id = ? AND round_number = ?",
            ["orphan-round-game", "g1", 1],
        )
        conn.execute(
            "UPDATE kills SET game_id = ? WHERE event_id = ?",
            ["orphan-kill-game", "k4"],
        )
        conn.execute(
            "UPDATE ability_casts SET game_id = NULL WHERE grid_event_id = ?",
            ["c4"],
        )
    finally:
        conn.close()

    resp = TestClient(app).get("/api/quality")
    assert resp.status_code == 200
    data = resp.json()
    assert data["integrity_status"] == "issues_detected"
    assert data["orphan_rounds"] == 1
    assert data["orphan_kills"] == 1
    assert data["orphan_ability_casts"] == 1


def test_quality_endpoint_empty_database(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_path = tmp_path / "empty.duckdb"
    conn = connect_db(db_path)
    try:
        init_schema(conn)
    finally:
        conn.close()
    monkeypatch.setenv("DB_PATH", str(db_path))

    resp = TestClient(app).get("/api/quality")
    assert resp.status_code == 200
    data = resp.json()
    assert data["database_available"] is True
    assert data["integrity_status"] == "healthy"
    assert data["total_series"] == 0
    assert data["matches"] == 0
    assert data["rounds"] == 0
    assert data["player_round_states"] == 0
    assert data["kills"] == 0
    assert data["ability_casts"] == 0
    assert data["orphan_rounds"] == 0
    assert data["orphan_kills"] == 0
    assert data["orphan_ability_casts"] == 0


def test_quality_endpoint_missing_database(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("DB_PATH", str(tmp_path / "missing.duckdb"))

    resp = TestClient(app).get("/api/quality")
    assert resp.status_code == 503
    assert resp.json() == {"detail": "Analytics database is unavailable."}


def test_operator_summary_and_filters(seeded_db: Path) -> None:
    client = TestClient(app)
    resp = client.get("/api/operators/summary")
    assert resp.status_code == 200
    data = resp.json()

    p1 = next(p for p in data["players"] if p["player_id"] == "p1")
    # p1 has 4 rounds_observed, but g1 r3 has NULL held_operator_post_buy -> denominator is 3, held=2
    assert p1["rounds_observed"] == 4
    assert p1["held_operator_post_buy"] == 2
    assert p1["op_hold_rate"] == pytest.approx(2 / 3, rel=1e-3)
    assert p1["inferred_op_acquisitions"] == 1
    assert p1["retained_op_end"] == 1
    assert p1["op_retention_rate"] == pytest.approx(0.5, rel=1e-3)
    # k3 has weapon=NULL -> must NOT be counted as an operator kill
    assert p1["operator_kills"] == 2
    assert p1["operator_first_kills"] == 1
    assert p1["avg_loadout_on_op_kill"] == 5800.0
    assert set(p1["evidence_event_ids"]) == {"k1", "k2"}
    assert p1["evidence_count"] == 4  # 2 kills + 2 Op-involved rounds

    # Filter by side=defender & team_id=t1
    resp_def = client.get("/api/operators/summary", params={"team_id": "t1", "side": "defender"})
    assert resp_def.status_code == 200
    p1_def = resp_def.json()["players"][0]
    assert p1_def["rounds_observed"] == 3
    assert p1_def["held_operator_post_buy"] == 2
    assert p1_def["op_hold_rate"] == 1.0  # 2 non-NULL defender rounds, both held Op

    # Invalid side rejected with 422
    assert client.get("/api/operators/summary", params={"side": "invalid"}).status_code == 422

    # Non-matching filter returns empty lists gracefully
    resp_empty = client.get("/api/operators/summary", params={"team_id": "nonexistent"})
    assert resp_empty.status_code == 200
    assert resp_empty.json()["players"] == []
    assert resp_empty.json()["teams"] == []


def test_player_operator_timeline(seeded_db: Path) -> None:
    client = TestClient(app)
    resp = client.get("/api/operators/p1/timeline", params={"game_id": "g1"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["player_id"] == "p1"
    assert data["game_id"] == "g1"
    assert data["total_rounds"] == 3

    r1, r2, r3 = data["rounds"]
    assert r1["inferred_op_acquisition"] is True
    assert r1["holder_state_changed"] is False
    assert [k["event_id"] for k in r1["operator_kills"]] == ["k1"]
    assert r1["operator_kills"][0]["first_kill"] is True

    assert r2["inferred_op_acquisition"] is False
    assert r2["holder_state_changed"] is True
    # Only k2 (weapon='operator'), not k3 (weapon=NULL)
    assert [k["event_id"] for k in r2["operator_kills"]] == ["k2"]

    assert r3["holder_state_changed"] is None
    assert r3["operator_kills"] == []


def test_utility_summary_and_heatmap(seeded_db: Path) -> None:
    client = TestClient(app)

    # Summary: excludes c4 (quality='gap_exceeded'), averages charges over c1=1 and c2=2 (c3 is NULL)
    resp_sum = client.get("/api/utility/summary", params={"player_id": "p1", "ability": "trademark"})
    assert resp_sum.status_code == 200
    sdata = resp_sum.json()
    assert sdata["total_casts"] == 3
    item = sdata["items"][0]
    assert item["usage_count"] == 3
    assert item["avg_charges_consumed"] == 1.5
    assert item["quality_counts"] == {"ok": 3}
    assert item["evidence_count"] == 3
    assert set(item["grid_event_ids"]) == {"c1", "c2", "c3"}

    # Heatmap: 3 points, 2 clusters ({c1, c2} and {c3})
    resp_hm = client.get("/api/utility/heatmap", params={"player_id": "p1"})
    assert resp_hm.status_code == 200
    hdata = resp_hm.json()
    assert hdata["point_count"] == 3
    assert hdata["cluster_count"] == 2
    top_cluster = hdata["clusters"][0]
    assert top_cluster["cast_count"] == 2
    assert set(top_cluster["grid_event_ids"]) == {"c1", "c2"}
    assert top_cluster["centroid_x"] == pytest.approx(140.0, abs=1e-2)
    assert top_cluster["centroid_y"] == pytest.approx(130.0, abs=1e-2)
    # Mean of (1,0,0) and (0,1,0) normalized -> (1/sqrt(2), 1/sqrt(2), 0)
    assert top_cluster["mean_view_x"] == pytest.approx(0.707107, abs=1e-4)
    assert top_cluster["mean_view_y"] == pytest.approx(0.707107, abs=1e-4)

    # Limit enforcement: limit=1 returns 1 point, limit=9999 returns 422
    resp_lim = client.get("/api/utility/heatmap", params={"limit": 1})
    assert resp_lim.status_code == 200
    assert resp_lim.json()["point_count"] == 1
    assert resp_lim.json()["cluster_count"] == 1
    assert client.get("/api/utility/heatmap", params={"limit": 9999}).status_code == 422

    # Empty result handling
    resp_empty = client.get("/api/utility/heatmap", params={"player_id": "nobody"})
    assert resp_empty.status_code == 200
    assert resp_empty.json()["point_count"] == 0
    assert resp_empty.json()["cluster_count"] == 0
    assert resp_empty.json()["points"] == []
    assert resp_empty.json()["clusters"] == []


def test_utility_heatmap_insufficient_points_direct(tmp_path: Path) -> None:
    conn = connect_db(":memory:")
    try:
        init_schema(conn)
        empty = get_utility_heatmap(conn)
        assert empty["point_count"] == 0
        assert empty["clusters"] == []
    finally:
        conn.close()

"""Unit tests for streaming GRID ingestion using synthetic fixtures."""

from __future__ import annotations

import json
from pathlib import Path

import zstandard as zstd

from analytics.ingest_grid import (
    extract_series_id,
    normalize_record,
    player_has_operator,
    run_ingestion,
)
from analytics.schema import connect_db


def _write_jsonl_zst(path: Path, records: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    cctx = zstd.ZstdCompressor()
    payload = "\n".join(json.dumps(r) for r in records) + "\n"
    with path.open("wb") as fh:
        fh.write(cctx.compress(payload.encode("utf-8")))


def _make_game_state(
    game_id: str,
    round_num: int,
    p1_items: list[dict],
    p1_money: int,
    p1_loadout: int,
    p1_net: int,
    p2_items: list[dict] | None = None,
    winner_team_id: str | None = None,
) -> dict:
    return {
        "id": game_id,
        "started": True,
        "finished": False,
        "startedAt": "2025-01-16T22:00:00Z",
        "segments": [{"id": f"round-{round_num}", "sequenceNumber": round_num, "type": "round"}],
        "teams": [
            {
                "id": "team-a",
                "name": "Team Alpha",
                "side": "defender",
                "won": winner_team_id == "team-a",
                "players": [
                    {
                        "id": "p1",
                        "name": "OpPlayer",
                        "character": {"id": "chamber"},
                        "money": p1_money,
                        "loadoutValue": p1_loadout,
                        "netWorth": p1_net,
                        "currentArmor": 50,
                        "inventory": {"items": p1_items},
                    }
                ],
            },
            {
                "id": "team-b",
                "name": "Team Beta",
                "side": "attacker",
                "won": winner_team_id == "team-b",
                "players": [
                    {
                        "id": "p2",
                        "name": "Rifler",
                        "character": {"id": "jett"},
                        "money": 1000,
                        "loadoutValue": 3900,
                        "netWorth": 4900,
                        "currentArmor": 50,
                        "inventory": {"items": p2_items or [{"id": "vandal", "quantity": 1}]},
                    }
                ],
            },
        ],
    }


def test_extract_series_id() -> None:
    assert extract_series_id(Path("events_2748743_grid.jsonl.zst")) == "2748743"
    assert extract_series_id(Path("2748743.jsonl.zst")) == "2748743"
    assert extract_series_id(Path("no_digits.jsonl.zst")) is None


def test_normalize_record_wrapped_and_flattened() -> None:
    wrapped_events = {
        "id": "env-1",
        "occurredAt": "2025-01-16T22:00:00Z",
        "seriesId": "100",
        "events": [{"id": "ev-1", "type": "player-killed-player"}],
    }
    res1 = list(normalize_record(wrapped_events))
    assert len(res1) == 1
    assert res1[0][0]["seriesId"] == "100"
    assert res1[0][1]["id"] == "ev-1"

    wrapped_pair = {
        "envelope": {"id": "env-2", "occurredAt": "2025-01-16T22:01:00Z", "seriesId": "100"},
        "event": {"id": "ev-2", "type": "game-started-round"},
    }
    res2 = list(normalize_record(wrapped_pair))
    assert len(res2) == 1
    assert res2[0][1]["id"] == "ev-2"

    flattened = {"id": "ev-3", "type": "team-won-round", "occurredAt": "2025-01-16T22:02:00Z"}
    res3 = list(normalize_record(flattened))
    assert len(res3) == 1
    assert res3[0][1]["type"] == "team-won-round"


def test_player_has_operator() -> None:
    assert player_has_operator({"inventory": {"items": [{"id": "operator", "quantity": 1}]}}) is True
    assert player_has_operator({"inventory": {"items": [{"name": "Operator"}]}}) is True
    assert player_has_operator({"inventory": {"items": [{"id": "vandal", "quantity": 1}]}}) is False
    assert player_has_operator({}) is False


def test_full_ingestion_kills_inventory_duplicates_and_abilities(tmp_path: Path) -> None:
    grid_root = tmp_path / "grid"
    series_id = "999001"
    game_id = "game-uuid-1"

    feed_events = [
        # Round 1 start: p1 has classic, 5500 money
        {
            "id": "env-1",
            "occurredAt": "2025-01-16T22:01:00Z",
            "seriesId": series_id,
            "events": [
                {
                    "id": "ev-gsr",
                    "type": "game-started-round",
                    "actor": {"type": "game", "id": game_id},
                    "target": {"type": "round", "id": "round-1", "state": {"sequenceNumber": 1}},
                    "seriesState": {
                        "games": [_make_game_state(game_id, 1, [{"id": "classic", "quantity": 1}], 5500, 800, 6300)]
                    },
                }
            ],
        },
        # Freezetime end: p1 now holds operator -> inferred_op_acquisition = True
        {
            "id": "env-2",
            "occurredAt": "2025-01-16T22:01:30Z",
            "seriesId": series_id,
            "events": [
                {
                    "id": "ev-ref",
                    "type": "round-ended-freezetime",
                    "actor": {"type": "round", "id": "round-1"},
                    "target": {"type": "freezetime", "id": "freezetime-1", "state": {"sequenceNumber": 1}},
                    "seriesState": {
                        "games": [_make_game_state(game_id, 1, [{"id": "operator", "quantity": 1}], 800, 5700, 6500)]
                    },
                }
            ],
        },
        # Operator kill (plus duplicate of same event_id to test deduplication)
        {
            "id": "env-3",
            "occurredAt": "2025-01-16T22:01:45Z",
            "seriesId": series_id,
            "events": [
                {
                    "id": "kill-op-1",
                    "type": "player-killed-player",
                    "actor": {
                        "type": "player",
                        "id": "p1",
                        "stateDelta": {"round": {"weaponKills": {"operator": 1}, "firstKill": True}},
                        "state": {
                            "name": "OpPlayer",
                            "teamId": "team-a",
                            "side": "defender",
                            "game": {"position": {"x": 100.5, "y": -200.25}, "loadoutValue": 5700},
                        },
                    },
                    "target": {
                        "type": "player",
                        "id": "p2",
                        "state": {
                            "name": "Rifler",
                            "teamId": "team-b",
                            "game": {"position": {"x": 300.0, "y": 400.0}, "loadoutValue": 3900},
                        },
                    },
                },
                {
                    "id": "kill-op-1",
                    "type": "player-killed-player",
                    "actor": {
                        "type": "player",
                        "id": "p1",
                        "stateDelta": {"round": {"weaponKills": {"operator": 1}, "firstKill": True}},
                        "state": {
                            "name": "OpPlayer",
                            "teamId": "team-a",
                            "side": "defender",
                            "game": {"position": {"x": 100.5, "y": -200.25}, "loadoutValue": 5700},
                        },
                    },
                    "target": {
                        "type": "player",
                        "id": "p2",
                        "state": {
                            "name": "Rifler",
                            "teamId": "team-b",
                            "game": {"position": {"x": 300.0, "y": 400.0}, "loadoutValue": 3900},
                        },
                    },
                },
            ],
        },
        # Flattened kill record with empty weaponKills and missing positions
        {
            "id": "kill-empty-wk",
            "type": "player-killed-player",
            "occurredAt": "2025-01-16T22:01:55Z",
            "actor": {
                "type": "player",
                "id": "p1",
                "stateDelta": {"round": {"weaponKills": {}}},
                "state": {"name": "OpPlayer", "teamId": "team-a", "side": "defender", "game": {}},
            },
            "target": {
                "type": "player",
                "id": "p2",
                "state": {"name": "Rifler", "teamId": "team-b", "game": {}},
            },
        },
        # Flattened kill record with empty weaponKills, verified ability damage source, and missing positions
        {
            "id": "kill-ability-src",
            "type": "player-killed-player",
            "occurredAt": "2025-01-16T22:01:56Z",
            "actor": {
                "type": "player",
                "id": "p1",
                "stateDelta": {
                    "round": {
                        "weaponKills": {},
                        "damageDealtSources": [{"source": {"name": "tour-de-force"}}],
                    }
                },
                "state": {"name": "OpPlayer", "teamId": "team-a", "side": "defender", "game": {}},
            },
            "target": {
                "type": "player",
                "id": "p2",
                "state": {"name": "Rifler", "teamId": "team-b", "game": {}},
            },
        },
        # Round end: p1 retains operator
        {
            "id": "env-4",
            "occurredAt": "2025-01-16T22:02:05Z",
            "seriesId": series_id,
            "events": [
                {
                    "id": "ev-ger",
                    "type": "game-ended-round",
                    "actor": {"type": "game", "id": game_id},
                    "target": {
                        "type": "round",
                        "id": "round-1",
                        "state": {
                            "sequenceNumber": 1,
                            "teams": [{"id": "team-a", "won": True}, {"id": "team-b", "won": False}],
                        },
                    },
                    "seriesState": {
                        "games": [
                            _make_game_state(
                                game_id,
                                1,
                                [{"id": "operator", "quantity": 1}],
                                800,
                                5700,
                                6500,
                                winner_team_id="team-a",
                            )
                        ]
                    },
                }
            ],
        },
    ]

    supplements = [
        {
            "series_id": series_id,
            "game_id": game_id,
            "grid_event_id": "ab-1",
            "occurred_at": "2025-01-16T22:01:35Z",
            "player_id": "p1",
            "ability": "rendezvous",
            "slot": "ABILITY_1",
            "charges_consumed": 1,
            "interpolated": {
                "position": {"x": 10.0, "y": 20.0, "z": 30.0},
                "view": {"x": 0.5, "y": 0.5, "z": 0.0},
                "velocity": {"x": 0.0, "y": 0.0, "z": 0.0},
            },
            "quality": "ok",
        },
        # Missing interpolated frame
        {
            "series_id": series_id,
            "game_id": game_id,
            "grid_event_id": "ab-2",
            "occurred_at": "2025-01-16T22:01:40Z",
            "player_id": "p2",
            "ability": "tailwind",
            "slot": "ABILITY_2",
            "charges_consumed": 1,
            "interpolated": None,
            "quality": "missing_frames",
        },
        # Supplement missing grid_event_id (should increment skipped_missing_grid_event_id)
        {
            "series_id": series_id,
            "game_id": game_id,
            "grid_event_id": None,
            "in_grid": False,
            "player_id": "p2",
            "ability": "tailwind",
            "quality": "gap_exceeded",
        },
    ]

    _write_jsonl_zst(grid_root / "val" / f"events_{series_id}_grid.jsonl.zst", feed_events)
    _write_jsonl_zst(grid_root / "val-ability-supplements" / f"{series_id}.jsonl.zst", supplements)

    db_path = tmp_path / "out.duckdb"
    stats = run_ingestion(grid_root, db_path, limit=1)
    assert stats.errors == 0
    assert stats.series_processed == 1
    assert stats.skipped_missing_grid_event_id == 1
    assert stats.skipped_missing_event_type == 0
    assert stats.skipped_incomplete_supplement == 0
    assert stats.skipped_parse_errors == 0

    # Re-run ingestion to verify idempotency / duplicate prevention
    stats2 = run_ingestion(grid_root, db_path, limit=1)
    assert stats2.errors == 0

    conn = connect_db(db_path)
    try:
        assert conn.execute("SELECT COUNT(*) FROM matches").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM rounds").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM player_round_states").fetchone()[0] == 2
        assert conn.execute("SELECT COUNT(*) FROM kills").fetchone()[0] == 3
        assert conn.execute("SELECT COUNT(*) FROM ability_casts").fetchone()[0] == 2

        op_state = conn.execute(
            """
            SELECT held_operator_start, held_operator_post_buy, held_operator_end,
                   inferred_op_acquisition, pre_money, post_money, post_loadout_value
            FROM player_round_states
            WHERE player_id = 'p1' AND round_number = 1
            """
        ).fetchone()
        assert op_state == (False, True, True, True, 5500, 800, 5700)

        op_kill = conn.execute(
            "SELECT weapon, is_ability_or_other, first_kill, killer_x FROM kills WHERE event_id = 'kill-op-1'"
        ).fetchone()
        assert op_kill == ("operator", False, True, 100.5)

        empty_kill = conn.execute(
            "SELECT weapon, is_ability_or_other, killer_x FROM kills WHERE event_id = 'kill-empty-wk'"
        ).fetchone()
        assert empty_kill == (None, None, None)

        ability_kill = conn.execute(
            "SELECT weapon, is_ability_or_other FROM kills WHERE event_id = 'kill-ability-src'"
        ).fetchone()
        assert ability_kill == (None, True)

        ab_missing = conn.execute(
            "SELECT pos_x, view_x, vel_x, quality FROM ability_casts WHERE grid_event_id = 'ab-2'"
        ).fetchone()
        assert ab_missing == (None, None, None, "missing_frames")
    finally:
        conn.close()

"""Streaming Zstandard ingestion pipeline for GRID VALORANT feeds and ability supplements."""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field
import io
import json
import logging
from pathlib import Path
import re
import sys
from typing import Any, Iterator

import duckdb
import zstandard as zstd

if __package__ is None or __package__ == "":
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from analytics.schema import connect_db, init_schema

logger = logging.getLogger("ingest_grid")

_SERIES_ID_PATTERNS = (
    re.compile(r"events_(\d+)_grid"),
    re.compile(r"^(\d+)$"),
    re.compile(r"(\d+)"),
)


def safe_get(obj: Any, *keys: Any, default: Any = None) -> Any:
    """Safely traverse nested dicts/lists without raising KeyError/TypeError."""
    cur = obj
    for key in keys:
        if isinstance(cur, dict):
            cur = cur.get(key)
        elif isinstance(cur, list) and isinstance(key, int) and -len(cur) <= key < len(cur):
            cur = cur[key]
        else:
            return default
        if cur is None:
            return default
    return cur


def extract_series_id(path: Path) -> str | None:
    """Extract numeric series ID from a feed or supplement filename."""
    name = path.name
    for pattern in _SERIES_ID_PATTERNS:
        match = pattern.search(name)
        if match:
            return match.group(1)
    return None


def stream_jsonl_zst(
    path: Path,
    stats: "IngestionStats | None" = None,
) -> Iterator[tuple[int, dict[str, Any]]]:
    """Stream-decompress a .jsonl.zst file line-by-line without loading it into memory."""
    dctx = zstd.ZstdDecompressor()
    with path.open("rb") as fh:
        with dctx.stream_reader(fh) as reader:
            text_stream = io.TextIOWrapper(reader, encoding="utf-8", errors="replace")
            for line_no, raw_line in enumerate(text_stream, start=1):
                line = raw_line.strip()
                if not line:
                    continue
                try:
                    record = json.loads(line)
                except json.JSONDecodeError as exc:
                    logger.warning("Skipping malformed JSON at %s:%d (%s)", path.name, line_no, exc)
                    if stats is not None:
                        stats.skipped_parse_errors += 1
                    continue
                if not isinstance(record, dict):
                    logger.warning("Skipping non-object JSON at %s:%d", path.name, line_no)
                    if stats is not None:
                        stats.skipped_parse_errors += 1
                    continue
                yield line_no, record


def normalize_record(
    record: dict[str, Any],
    stats: "IngestionStats | None" = None,
) -> Iterator[tuple[dict[str, Any], dict[str, Any]]]:
    """Normalize wrapped (events[] or envelope+event) and flattened GRID records.

    Yields (envelope_meta, event_dict) pairs.
    """
    if isinstance(record.get("events"), list):
        envelope = {
            "id": record.get("id"),
            "occurredAt": record.get("occurredAt"),
            "seriesId": record.get("seriesId"),
            "sequenceNumber": record.get("sequenceNumber"),
        }
        for ev in record["events"]:
            if isinstance(ev, dict):
                yield envelope, ev
            elif stats is not None:
                stats.skipped_parse_errors += 1
        return

    if isinstance(record.get("envelope"), dict) and isinstance(record.get("event"), dict):
        yield record["envelope"], record["event"]
        return

    if "type" in record:
        envelope = {
            "id": record.get("envelopeId") or record.get("id"),
            "occurredAt": record.get("occurredAt"),
            "seriesId": record.get("seriesId"),
            "sequenceNumber": record.get("sequenceNumber"),
        }
        yield envelope, record
        return

    logger.warning("Unsupported record structure with keys: %s", sorted(record.keys()))
    if stats is not None:
        stats.skipped_parse_errors += 1


def player_has_operator(player: dict[str, Any]) -> bool:
    """Return True if the player's inventory snapshot contains an Operator."""
    items = safe_get(player, "inventory", "items")
    if not isinstance(items, list):
        return False
    for item in items:
        if not isinstance(item, dict):
            continue
        item_id = str(item.get("id") or "").lower()
        item_name = str(item.get("name") or "").lower()
        if item_id == "operator" or item_name == "operator":
            qty = item.get("quantity")
            if qty is None or qty > 0:
                return True
    return False


def _find_active_game(event: dict[str, Any], fallback_game_id: str | None) -> dict[str, Any] | None:
    """Locate the active game dict inside seriesState.games."""
    games = safe_get(event, "seriesState", "games")
    if not isinstance(games, list) or not games:
        return None

    # Prefer explicit game actor or seriesStateDelta game id when available.
    target_game_id = None
    if safe_get(event, "actor", "type") == "game":
        target_game_id = safe_get(event, "actor", "id")
    if not target_game_id:
        delta_games = safe_get(event, "seriesStateDelta", "games")
        if isinstance(delta_games, list) and delta_games:
            target_game_id = safe_get(delta_games, 0, "id")
    if not target_game_id:
        target_game_id = fallback_game_id

    if target_game_id:
        for game in games:
            if isinstance(game, dict) and game.get("id") == target_game_id:
                return game

    # Fallback: first started & unfinished game, else last game.
    for game in games:
        if isinstance(game, dict) and game.get("started") and not game.get("finished"):
            return game
    return games[-1] if isinstance(games[-1], dict) else None


def _extract_round_number(event: dict[str, Any], game: dict[str, Any] | None, fallback: int | None) -> int | None:
    """Extract integer round number from event target or game segments."""
    if safe_get(event, "target", "type") == "round":
        seq = safe_get(event, "target", "state", "sequenceNumber")
        if isinstance(seq, int):
            return seq
        target_id = str(safe_get(event, "target", "id") or "")
        m = re.search(r"(\d+)", target_id)
        if m:
            return int(m.group(1))

    if safe_get(event, "actor", "type") == "round":
        seq = safe_get(event, "actor", "state", "sequenceNumber")
        if isinstance(seq, int):
            return seq
        actor_id = str(safe_get(event, "actor", "id") or "")
        m = re.search(r"(\d+)", actor_id)
        if m:
            return int(m.group(1))

    if game is not None:
        segments = game.get("segments")
        if isinstance(segments, list) and segments:
            last_seg = segments[-1]
            if isinstance(last_seg, dict) and isinstance(last_seg.get("sequenceNumber"), int):
                return last_seg["sequenceNumber"]

    return fallback


@dataclass
class IngestionStats:
    """Counters for ingestion reporting with separate skip-reason tracking."""

    series_processed: int = 0
    matches_upserted: int = 0
    rounds_upserted: int = 0
    player_round_states_upserted: int = 0
    kills_upserted: int = 0
    ability_casts_upserted: int = 0
    skipped_missing_grid_event_id: int = 0
    skipped_missing_event_type: int = 0
    skipped_incomplete_supplement: int = 0
    skipped_parse_errors: int = 0
    errors: int = 0


@dataclass
class _SeriesBuffer:
    """Per-series in-memory accumulator flushed per series inside a transaction."""

    matches: dict[str, dict[str, Any]] = field(default_factory=dict)
    rounds: dict[tuple[str, int], dict[str, Any]] = field(default_factory=dict)
    player_states: dict[tuple[str, int, str], dict[str, Any]] = field(default_factory=dict)
    kills: dict[str, dict[str, Any]] = field(default_factory=dict)


def _update_match_from_game(
    buf: _SeriesBuffer,
    series_id: str,
    game: dict[str, Any],
    occurred_at: str | None,
) -> str | None:
    game_id = game.get("id")
    if not game_id:
        return None
    teams = game.get("teams") if isinstance(game.get("teams"), list) else []
    team_a = teams[0] if len(teams) > 0 and isinstance(teams[0], dict) else {}
    team_b = teams[1] if len(teams) > 1 and isinstance(teams[1], dict) else {}

    existing = buf.matches.get(game_id, {})
    buf.matches[game_id] = {
        "series_id": series_id,
        "game_id": game_id,
        "team_a_id": team_a.get("id") or existing.get("team_a_id"),
        "team_a_name": team_a.get("name") or existing.get("team_a_name"),
        "team_b_id": team_b.get("id") or existing.get("team_b_id"),
        "team_b_name": team_b.get("name") or existing.get("team_b_name"),
        "started_at": game.get("startedAt") or existing.get("started_at") or occurred_at,
    }
    return game_id


def _ensure_round(
    buf: _SeriesBuffer,
    game_id: str,
    round_number: int,
    game: dict[str, Any] | None = None,
    occurred_at: str | None = None,
) -> dict[str, Any]:
    key = (game_id, round_number)
    rnd = buf.rounds.setdefault(
        key,
        {
            "game_id": game_id,
            "round_number": round_number,
            "winner_team_id": None,
            "attacker_team_id": None,
            "defender_team_id": None,
            "bomb_planted": False,
            "started_at": occurred_at,
        },
    )
    if rnd["started_at"] is None and occurred_at is not None:
        rnd["started_at"] = occurred_at
    if game is not None and isinstance(game.get("teams"), list):
        for tm in game["teams"]:
            if not isinstance(tm, dict):
                continue
            side = tm.get("side")
            if side == "attacker" and tm.get("id"):
                rnd["attacker_team_id"] = tm["id"]
            elif side == "defender" and tm.get("id"):
                rnd["defender_team_id"] = tm["id"]
    return rnd


def _snapshot_players(
    buf: _SeriesBuffer,
    game: dict[str, Any],
    game_id: str,
    round_number: int,
    phase: str,
) -> None:
    """Capture pre_buy, post_buy, or end_of_round player state into buffer."""
    teams = game.get("teams")
    if not isinstance(teams, list):
        return
    for tm in teams:
        if not isinstance(tm, dict):
            continue
        team_id = tm.get("id")
        side = tm.get("side")
        players = tm.get("players")
        if not isinstance(players, list):
            continue
        for player in players:
            if not isinstance(player, dict):
                continue
            player_id = player.get("id")
            if not player_id:
                continue
            key = (game_id, round_number, str(player_id))
            rec = buf.player_states.setdefault(
                key,
                {
                    "game_id": game_id,
                    "round_number": round_number,
                    "player_id": str(player_id),
                    "player_name": player.get("name"),
                    "team_id": team_id,
                    "side": side,
                    "character_id": safe_get(player, "character", "id"),
                    "pre_money": None,
                    "post_money": None,
                    "post_loadout_value": None,
                    "post_net_worth": None,
                    "current_armor": None,
                    "held_operator_start": None,
                    "held_operator_post_buy": None,
                    "held_operator_end": None,
                    "inferred_op_acquisition": None,
                },
            )
            if player.get("name"):
                rec["player_name"] = player["name"]
            if team_id:
                rec["team_id"] = team_id
            if side:
                rec["side"] = side
            char_id = safe_get(player, "character", "id")
            if char_id:
                rec["character_id"] = char_id

            has_op = player_has_operator(player)
            if phase == "start":
                rec["pre_money"] = player.get("money")
                rec["held_operator_start"] = has_op
            elif phase == "post_buy":
                rec["post_money"] = player.get("money")
                rec["post_loadout_value"] = player.get("loadoutValue")
                rec["post_net_worth"] = player.get("netWorth")
                rec["current_armor"] = player.get("currentArmor")
                rec["held_operator_post_buy"] = has_op
                # Observed snapshot change between pre-buy and post-buy inventories;
                # does not prove personal purchase (e.g., teammate drop during freezetime).
                if rec["held_operator_start"] is not None:
                    rec["inferred_op_acquisition"] = (not rec["held_operator_start"]) and has_op
                else:
                    rec["inferred_op_acquisition"] = None
            elif phase == "end":
                # Observed holder-state at round end; differences vs post-buy reflect
                # an observed holder-state change, not a timed or attributed transfer.
                rec["held_operator_end"] = has_op


_STANDARD_WEAPONS: frozenset[str] = frozenset(
    {
        "classic",
        "shorty",
        "frenzy",
        "ghost",
        "sheriff",
        "stinger",
        "spectre",
        "bucky",
        "judge",
        "bulldog",
        "guardian",
        "phantom",
        "vandal",
        "marshal",
        "outlaw",
        "operator",
        "ares",
        "odin",
        "melee",
    }
)


def _extract_kill(
    buf: _SeriesBuffer,
    envelope: dict[str, Any],
    event: dict[str, Any],
    series_id: str,
    game_id: str | None,
    round_number: int | None,
) -> None:
    event_id = event.get("id")
    if not event_id:
        return

    actor = event.get("actor") if isinstance(event.get("actor"), dict) else {}
    target = event.get("target") if isinstance(event.get("target"), dict) else {}

    weapon_kills = safe_get(actor, "stateDelta", "round", "weaponKills")
    weapon: str | None = None
    is_ability_or_other: bool | None = None
    if isinstance(weapon_kills, dict) and len(weapon_kills) > 0:
        weapon = str(next(iter(weapon_kills.keys())))
        is_ability_or_other = False
    else:
        # Empty weaponKills means weapon attribution is unavailable from this kill event.
        # Only set is_ability_or_other = True when a verified damageDealtSources entry
        # on the kill event supports a non-weapon source; otherwise leave as NULL.
        damage_sources = safe_get(actor, "stateDelta", "round", "damageDealtSources")
        if isinstance(damage_sources, list) and damage_sources:
            source_names = [
                str(safe_get(src, "source", "name") or "").lower()
                for src in damage_sources
                if isinstance(src, dict) and safe_get(src, "source", "name")
            ]
            if source_names and all(name not in _STANDARD_WEAPONS for name in source_names):
                is_ability_or_other = True
            elif source_names and any(name in _STANDARD_WEAPONS for name in source_names):
                is_ability_or_other = False

    first_kill_val = safe_get(actor, "stateDelta", "round", "firstKill")
    if first_kill_val is None:
        first_kill_val = safe_get(actor, "state", "round", "firstKill")

    buf.kills[str(event_id)] = {
        "event_id": str(event_id),
        "series_id": series_id,
        "game_id": game_id,
        "round_number": round_number,
        "occurred_at": envelope.get("occurredAt"),
        "killer_id": actor.get("id"),
        "killer_name": safe_get(actor, "state", "name"),
        "killer_team_id": safe_get(actor, "state", "teamId"),
        "killer_side": safe_get(actor, "state", "side"),
        "killer_x": safe_get(actor, "state", "game", "position", "x"),
        "killer_y": safe_get(actor, "state", "game", "position", "y"),
        "killer_loadout": safe_get(actor, "state", "game", "loadoutValue"),
        "victim_id": target.get("id"),
        "victim_name": safe_get(target, "state", "name"),
        "victim_team_id": safe_get(target, "state", "teamId"),
        "victim_x": safe_get(target, "state", "game", "position", "x"),
        "victim_y": safe_get(target, "state", "game", "position", "y"),
        "victim_loadout": safe_get(target, "state", "game", "loadoutValue"),
        "weapon": weapon,
        "is_ability_or_other": is_ability_or_other,
        "first_kill": bool(first_kill_val) if first_kill_val is not None else False,
    }


def _flush_series_buffer(
    conn: duckdb.DuckDBPyConnection,
    buf: _SeriesBuffer,
    stats: IngestionStats,
) -> None:
    if buf.matches:
        conn.executemany(
            """
            INSERT OR REPLACE INTO matches (
                series_id, game_id, team_a_id, team_a_name, team_b_id, team_b_name, started_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    m["series_id"],
                    m["game_id"],
                    m["team_a_id"],
                    m["team_a_name"],
                    m["team_b_id"],
                    m["team_b_name"],
                    m["started_at"],
                )
                for m in buf.matches.values()
            ],
        )
        stats.matches_upserted += len(buf.matches)

    if buf.rounds:
        conn.executemany(
            """
            INSERT OR REPLACE INTO rounds (
                game_id, round_number, winner_team_id, attacker_team_id,
                defender_team_id, bomb_planted, started_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    r["game_id"],
                    r["round_number"],
                    r["winner_team_id"],
                    r["attacker_team_id"],
                    r["defender_team_id"],
                    r["bomb_planted"],
                    r["started_at"],
                )
                for r in buf.rounds.values()
            ],
        )
        stats.rounds_upserted += len(buf.rounds)

    if buf.player_states:
        conn.executemany(
            """
            INSERT OR REPLACE INTO player_round_states (
                game_id, round_number, player_id, player_name, team_id, side, character_id,
                pre_money, post_money, post_loadout_value, post_net_worth, current_armor,
                held_operator_start, held_operator_post_buy, held_operator_end,
                inferred_op_acquisition
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    p["game_id"],
                    p["round_number"],
                    p["player_id"],
                    p["player_name"],
                    p["team_id"],
                    p["side"],
                    p["character_id"],
                    p["pre_money"],
                    p["post_money"],
                    p["post_loadout_value"],
                    p["post_net_worth"],
                    p["current_armor"],
                    p["held_operator_start"],
                    p["held_operator_post_buy"],
                    p["held_operator_end"],
                    p["inferred_op_acquisition"],
                )
                for p in buf.player_states.values()
            ],
        )
        stats.player_round_states_upserted += len(buf.player_states)

    if buf.kills:
        conn.executemany(
            """
            INSERT OR REPLACE INTO kills (
                event_id, series_id, game_id, round_number, occurred_at,
                killer_id, killer_name, killer_team_id, killer_side,
                killer_x, killer_y, killer_loadout,
                victim_id, victim_name, victim_team_id,
                victim_x, victim_y, victim_loadout,
                weapon, is_ability_or_other, first_kill
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    k["event_id"],
                    k["series_id"],
                    k["game_id"],
                    k["round_number"],
                    k["occurred_at"],
                    k["killer_id"],
                    k["killer_name"],
                    k["killer_team_id"],
                    k["killer_side"],
                    k["killer_x"],
                    k["killer_y"],
                    k["killer_loadout"],
                    k["victim_id"],
                    k["victim_name"],
                    k["victim_team_id"],
                    k["victim_x"],
                    k["victim_y"],
                    k["victim_loadout"],
                    k["weapon"],
                    k["is_ability_or_other"],
                    k["first_kill"],
                )
                for k in buf.kills.values()
            ],
        )
        stats.kills_upserted += len(buf.kills)


def ingest_event_feed(
    conn: duckdb.DuckDBPyConnection,
    feed_path: Path,
    series_id: str,
    stats: IngestionStats,
) -> None:
    """Stream-parse a single VAL event feed file and upsert into DuckDB."""
    buf = _SeriesBuffer()
    current_game_id: str | None = None
    current_round_number: int | None = None

    for _line_no, record in stream_jsonl_zst(feed_path, stats=stats):
        for envelope, event in normalize_record(record, stats=stats):
            ev_type = event.get("type")
            if not ev_type:
                stats.skipped_missing_event_type += 1
                continue

            occurred_at = envelope.get("occurredAt") or event.get("occurredAt")
            game = _find_active_game(event, current_game_id)
            if game is not None:
                gid = _update_match_from_game(buf, series_id, game, occurred_at)
                if gid:
                    current_game_id = gid

            round_num = _extract_round_number(event, game, current_round_number)
            if round_num is not None:
                current_round_number = round_num

            if ev_type == "series-started-game":
                target_gid = safe_get(event, "target", "id")
                if target_gid:
                    current_game_id = str(target_gid)
                    current_round_number = None

            elif ev_type == "game-started-round":
                gid = str(safe_get(event, "actor", "id") or current_game_id or "")
                if gid and round_num is not None:
                    current_game_id = gid
                    started_at = safe_get(event, "target", "state", "startedAt") or occurred_at
                    _ensure_round(buf, gid, round_num, game, started_at)
                    if game is not None:
                        _snapshot_players(buf, game, gid, round_num, "start")

            elif ev_type == "round-ended-freezetime":
                if current_game_id and round_num is not None and game is not None:
                    _ensure_round(buf, current_game_id, round_num, game, occurred_at)
                    _snapshot_players(buf, game, current_game_id, round_num, "post_buy")

            elif ev_type == "player-completed-plantBomb":
                if current_game_id and round_num is not None:
                    rnd = _ensure_round(buf, current_game_id, round_num, game, occurred_at)
                    rnd["bomb_planted"] = True

            elif ev_type == "team-won-round":
                if current_game_id and round_num is not None:
                    rnd = _ensure_round(buf, current_game_id, round_num, game, occurred_at)
                    winner_id = safe_get(event, "actor", "id")
                    if winner_id:
                        rnd["winner_team_id"] = str(winner_id)

            elif ev_type == "game-ended-round":
                gid = str(safe_get(event, "actor", "id") or current_game_id or "")
                if gid and round_num is not None:
                    rnd = _ensure_round(buf, gid, round_num, game, occurred_at)
                    target_teams = safe_get(event, "target", "state", "teams")
                    if isinstance(target_teams, list):
                        for tm in target_teams:
                            if isinstance(tm, dict) and tm.get("won") is True and tm.get("id"):
                                rnd["winner_team_id"] = str(tm["id"])
                                break
                    if game is not None:
                        _snapshot_players(buf, game, gid, round_num, "end")

            elif ev_type == "player-killed-player":
                _extract_kill(buf, envelope, event, series_id, current_game_id, current_round_number)

    conn.execute("BEGIN TRANSACTION")
    try:
        _flush_series_buffer(conn, buf, stats)
        conn.execute("COMMIT")
    except Exception:
        conn.execute("ROLLBACK")
        raise


def ingest_ability_supplement(
    conn: duckdb.DuckDBPyConnection,
    supplement_path: Path,
    series_id: str,
    stats: IngestionStats,
    batch_size: int = 500,
) -> None:
    """Stream-parse a series ability supplement file and upsert into ability_casts."""
    batch: list[tuple[Any, ...]] = []

    def _flush() -> None:
        if not batch:
            return
        conn.executemany(
            """
            INSERT OR REPLACE INTO ability_casts (
                grid_event_id, series_id, game_id, occurred_at, player_id,
                ability, slot, charges_consumed,
                pos_x, pos_y, pos_z, view_x, view_y, view_z, vel_x, vel_y, vel_z,
                quality
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            batch,
        )
        stats.ability_casts_upserted += len(batch)
        batch.clear()

    conn.execute("BEGIN TRANSACTION")
    try:
        for _line_no, rec in stream_jsonl_zst(supplement_path, stats=stats):
            grid_event_id = rec.get("grid_event_id")
            if not grid_event_id:
                stats.skipped_missing_grid_event_id += 1
                continue
            if not rec.get("ability") or rec.get("player_id") is None:
                stats.skipped_incomplete_supplement += 1
                continue
            interp = rec.get("interpolated") if isinstance(rec.get("interpolated"), dict) else {}
            pos = interp.get("position") if isinstance(interp.get("position"), dict) else {}
            view = interp.get("view") if isinstance(interp.get("view"), dict) else {}
            vel = interp.get("velocity") if isinstance(interp.get("velocity"), dict) else {}

            batch.append(
                (
                    str(grid_event_id),
                    str(rec.get("series_id") or series_id),
                    rec.get("game_id"),
                    rec.get("occurred_at"),
                    str(rec["player_id"]) if rec.get("player_id") is not None else None,
                    rec.get("ability"),
                    rec.get("slot"),
                    rec.get("charges_consumed"),
                    pos.get("x"),
                    pos.get("y"),
                    pos.get("z"),
                    view.get("x"),
                    view.get("y"),
                    view.get("z"),
                    vel.get("x"),
                    vel.get("y"),
                    vel.get("z"),
                    rec.get("quality"),
                )
            )
            if len(batch) >= batch_size:
                _flush()
        _flush()
        conn.execute("COMMIT")
    except Exception:
        conn.execute("ROLLBACK")
        raise


def run_ingestion(
    grid_root: Path,
    db_path: Path | str,
    limit: int | None = None,
) -> IngestionStats:
    """Discover VAL feeds and matching ability supplements, and ingest up to `limit` series."""
    val_dir = grid_root / "val"
    supp_dir = grid_root / "val-ability-supplements"
    if not val_dir.is_dir():
        raise FileNotFoundError(f"VAL feed directory not found: {val_dir}")

    feed_files = sorted(val_dir.glob("*.jsonl.zst"))
    if limit is not None:
        feed_files = feed_files[:limit]

    supp_map: dict[str, Path] = {}
    if supp_dir.is_dir():
        for sp in sorted(supp_dir.glob("*.jsonl.zst")):
            sid = extract_series_id(sp)
            if sid:
                supp_map[sid] = sp

    stats = IngestionStats()
    conn = connect_db(db_path)
    try:
        init_schema(conn)
        for idx, feed_path in enumerate(feed_files, start=1):
            series_id = extract_series_id(feed_path)
            if not series_id:
                logger.warning("Could not extract series_id from %s; skipping", feed_path.name)
                stats.skipped_parse_errors += 1
                continue

            logger.info("[%d/%d] Ingesting series %s (%s)", idx, len(feed_files), series_id, feed_path.name)
            try:
                ingest_event_feed(conn, feed_path, series_id, stats)
                supp_path = supp_map.get(series_id)
                if supp_path is not None:
                    ingest_ability_supplement(conn, supp_path, series_id, stats)
                else:
                    logger.info("No ability supplement found for series %s", series_id)
                stats.series_processed += 1
            except Exception as exc:
                logger.exception("Failed ingesting series %s: %s", series_id, exc)
                stats.errors += 1
    finally:
        conn.close()

    return stats


def main() -> None:
    parser = argparse.ArgumentParser(description="Ingest GRID VALORANT feeds into DuckDB.")
    parser.add_argument(
        "--grid-root",
        type=Path,
        default=Path("../stl-hackathon-2026-grid-starter"),
        help="Path to read-only GRID dataset repository.",
    )
    parser.add_argument(
        "--db",
        type=Path,
        default=Path("data/valorant_intel.duckdb"),
        help="Output DuckDB database path.",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Optional maximum number of series feeds to process.",
    )
    args = parser.parse_args()

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    )
    stats = run_ingestion(args.grid_root, args.db, args.limit)
    logger.info(
        "Done. series=%d matches=%d rounds=%d player_round_states=%d kills=%d ability_casts=%d "
        "skipped_missing_grid_event_id=%d skipped_missing_event_type=%d "
        "skipped_incomplete_supplement=%d skipped_parse_errors=%d errors=%d",
        stats.series_processed,
        stats.matches_upserted,
        stats.rounds_upserted,
        stats.player_round_states_upserted,
        stats.kills_upserted,
        stats.ability_casts_upserted,
        stats.skipped_missing_grid_event_id,
        stats.skipped_missing_event_type,
        stats.skipped_incomplete_supplement,
        stats.skipped_parse_errors,
        stats.errors,
    )


if __name__ == "__main__":
    main()

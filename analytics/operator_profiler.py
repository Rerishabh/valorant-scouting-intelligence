"""Deterministic Operator analytics grounded in DuckDB round snapshots and kill events."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

import duckdb

EVIDENCE_SAMPLE_CAP = 50


def _safe_rate(numerator: int, denominator: int) -> float:
    """Compute a ratio rounded to 4 decimals, returning 0.0 when denominator is 0."""
    if denominator <= 0:
        return 0.0
    return round(numerator / denominator, 4)


def _fetch_team_names(conn: duckdb.DuckDBPyConnection) -> dict[str, str]:
    """Build a team_id -> team_name lookup from matches."""
    rows = conn.execute(
        """
        SELECT team_a_id, team_a_name, team_b_id, team_b_name
        FROM matches
        """
    ).fetchall()
    names: dict[str, str] = {}
    for team_a_id, team_a_name, team_b_id, team_b_name in rows:
        if team_a_id and team_a_name:
            names[str(team_a_id)] = str(team_a_name)
        if team_b_id and team_b_name:
            names[str(team_b_id)] = str(team_b_name)
    return names


def get_operator_summary(
    conn: duckdb.DuckDBPyConnection,
    team_id: str | None = None,
    side: str | None = None,
    evidence_limit: int = EVIDENCE_SAMPLE_CAP,
) -> dict[str, Any]:
    """Return deterministic per-player and per-team Operator statistics.

    Denominators:
    - op_hold_rate: held_operator_post_buy / count of non-NULL held_operator_post_buy observations.
    - op_retention_rate: retained_op_end / count of rounds with held_operator_post_buy = TRUE and non-NULL held_operator_end.
    - Only confirmed Operator kills (weapon = 'operator') are counted.
    """
    cap = max(1, min(evidence_limit, 200))
    state_clauses: list[str] = []
    state_params: list[Any] = []
    if team_id is not None:
        state_clauses.append("team_id = ?")
        state_params.append(team_id)
    if side is not None:
        state_clauses.append("side = ?")
        state_params.append(side)
    state_where = f"WHERE {' AND '.join(state_clauses)}" if state_clauses else ""

    state_rows = conn.execute(
        f"""
        SELECT
            game_id,
            round_number,
            player_id,
            player_name,
            team_id,
            held_operator_post_buy,
            held_operator_end,
            inferred_op_acquisition
        FROM player_round_states
        {state_where}
        ORDER BY game_id, round_number, player_id
        """,
        state_params,
    ).fetchall()

    kill_clauses: list[str] = ["weapon = 'operator'"]
    kill_params: list[Any] = []
    if team_id is not None:
        kill_clauses.append("killer_team_id = ?")
        kill_params.append(team_id)
    if side is not None:
        kill_clauses.append("killer_side = ?")
        kill_params.append(side)
    kill_where = f"WHERE {' AND '.join(kill_clauses)}"

    kill_rows = conn.execute(
        f"""
        SELECT
            event_id,
            game_id,
            round_number,
            killer_id,
            killer_name,
            killer_team_id,
            killer_loadout,
            first_kill
        FROM kills
        {kill_where}
        ORDER BY occurred_at NULLS LAST, event_id
        """,
        kill_params,
    ).fetchall()

    team_names = _fetch_team_names(conn)

    def _new_bucket() -> dict[str, Any]:
        return {
            "rounds_observed": 0,
            "distinct_rounds": set(),
            "hold_denominator": 0,
            "held_operator_post_buy": 0,
            "inferred_op_acquisitions": 0,
            "retention_denominator": 0,
            "retained_op_end": 0,
            "operator_kills": 0,
            "operator_first_kills": 0,
            "loadout_sum": 0,
            "loadout_count": 0,
            "evidence_event_ids": [],
            "evidence_rounds": [],
            "seen_round_keys": set(),
        }

    player_buckets: dict[str, dict[str, Any]] = {}
    team_buckets: dict[str, dict[str, Any]] = {}

    for (
        game_id,
        round_number,
        player_id,
        player_name,
        p_team_id,
        held_post,
        held_end,
        inferred_acq,
    ) in state_rows:
        pid = str(player_id)
        pb = player_buckets.setdefault(
            pid,
            {**_new_bucket(), "player_id": pid, "player_name": player_name, "team_id": p_team_id},
        )
        if player_name:
            pb["player_name"] = player_name
        if p_team_id:
            pb["team_id"] = p_team_id

        tid = str(p_team_id) if p_team_id is not None else "unknown"
        tb = team_buckets.setdefault(
            tid,
            {**_new_bucket(), "team_id": tid, "team_name": team_names.get(tid)},
        )

        for bucket, is_team in ((pb, False), (tb, True)):
            if is_team:
                bucket["distinct_rounds"].add((game_id, round_number))
            else:
                bucket["rounds_observed"] += 1

            # Do not count NULL as False.
            if held_post is not None:
                bucket["hold_denominator"] += 1
                if held_post is True:
                    bucket["held_operator_post_buy"] += 1
                    if held_end is not None:
                        bucket["retention_denominator"] += 1
                        if held_end is True:
                            bucket["retained_op_end"] += 1

            if inferred_acq is True:
                bucket["inferred_op_acquisitions"] += 1

            if held_post is True or held_end is True or inferred_acq is True:
                rkey = (game_id, round_number)
                if rkey not in bucket["seen_round_keys"]:
                    bucket["seen_round_keys"].add(rkey)
                    bucket["evidence_rounds"].append({"game_id": game_id, "round_number": round_number})

    for (
        event_id,
        game_id,
        round_number,
        killer_id,
        killer_name,
        killer_team_id,
        killer_loadout,
        first_kill,
    ) in kill_rows:
        if killer_id is not None:
            pid = str(killer_id)
            pb = player_buckets.setdefault(
                pid,
                {**_new_bucket(), "player_id": pid, "player_name": killer_name, "team_id": killer_team_id},
            )
            pb["operator_kills"] += 1
            if first_kill is True:
                pb["operator_first_kills"] += 1
            if killer_loadout is not None:
                pb["loadout_sum"] += int(killer_loadout)
                pb["loadout_count"] += 1
            pb["evidence_event_ids"].append(str(event_id))

        if killer_team_id is not None:
            tid = str(killer_team_id)
            tb = team_buckets.setdefault(
                tid,
                {**_new_bucket(), "team_id": tid, "team_name": team_names.get(tid)},
            )
            tb["operator_kills"] += 1
            if first_kill is True:
                tb["operator_first_kills"] += 1
            if killer_loadout is not None:
                tb["loadout_sum"] += int(killer_loadout)
                tb["loadout_count"] += 1
            tb["evidence_event_ids"].append(str(event_id))

    def _finalize(bucket: dict[str, Any], is_team: bool) -> dict[str, Any]:
        rounds_obs = len(bucket["distinct_rounds"]) if is_team else bucket["rounds_observed"]
        ev_ids = bucket["evidence_event_ids"]
        ev_rounds = bucket["evidence_rounds"]
        avg_loadout = (
            round(bucket["loadout_sum"] / bucket["loadout_count"], 2)
            if bucket["loadout_count"] > 0
            else None
        )
        base = {
            "rounds_observed": rounds_obs,
            "held_operator_post_buy": bucket["held_operator_post_buy"],
            "op_hold_rate": _safe_rate(bucket["held_operator_post_buy"], bucket["hold_denominator"]),
            "inferred_op_acquisitions": bucket["inferred_op_acquisitions"],
            "retained_op_end": bucket["retained_op_end"],
            "op_retention_rate": _safe_rate(bucket["retained_op_end"], bucket["retention_denominator"]),
            "operator_kills": bucket["operator_kills"],
            "operator_first_kills": bucket["operator_first_kills"],
            "avg_loadout_on_op_kill": avg_loadout,
            "evidence_event_ids": ev_ids[:cap],
            "evidence_rounds": ev_rounds[:cap],
            "evidence_count": len(ev_ids) + len(ev_rounds),
        }
        if is_team:
            return {"team_id": bucket["team_id"], "team_name": bucket.get("team_name"), **base}
        return {
            "player_id": bucket["player_id"],
            "player_name": bucket.get("player_name"),
            "team_id": bucket.get("team_id"),
            **base,
        }

    players_out = sorted(
        (_finalize(b, False) for b in player_buckets.values()),
        key=lambda x: (-x["operator_kills"], -x["held_operator_post_buy"], x["player_id"]),
    )
    teams_out = sorted(
        (_finalize(b, True) for b in team_buckets.values()),
        key=lambda x: (-x["operator_kills"], -x["held_operator_post_buy"], x["team_id"]),
    )

    return {
        "filters": {"team_id": team_id, "side": side},
        "players": players_out,
        "teams": teams_out,
    }


def get_player_operator_timeline(
    conn: duckdb.DuckDBPyConnection,
    player_id: str,
    game_id: str | None = None,
) -> dict[str, Any]:
    """Return round-by-round Operator snapshot timeline and confirmed Operator kills for a player."""
    state_clauses = ["player_id = ?"]
    state_params: list[Any] = [player_id]
    if game_id is not None:
        state_clauses.append("game_id = ?")
        state_params.append(game_id)

    state_rows = conn.execute(
        f"""
        SELECT
            game_id,
            round_number,
            player_id,
            player_name,
            team_id,
            side,
            pre_money,
            post_money,
            post_loadout_value,
            held_operator_start,
            held_operator_post_buy,
            held_operator_end,
            inferred_op_acquisition
        FROM player_round_states
        WHERE {' AND '.join(state_clauses)}
        ORDER BY game_id, round_number
        """,
        state_params,
    ).fetchall()

    kill_clauses = ["killer_id = ?", "weapon = 'operator'"]
    kill_params: list[Any] = [player_id]
    if game_id is not None:
        kill_clauses.append("game_id = ?")
        kill_params.append(game_id)

    kill_rows = conn.execute(
        f"""
        SELECT
            event_id,
            game_id,
            round_number,
            killer_x,
            killer_y,
            victim_id,
            victim_name,
            first_kill
        FROM kills
        WHERE {' AND '.join(kill_clauses)}
        ORDER BY game_id, round_number, occurred_at NULLS LAST, event_id
        """,
        kill_params,
    ).fetchall()

    kills_by_round: dict[tuple[str, int | None], list[dict[str, Any]]] = defaultdict(list)
    for ev_id, k_gid, k_rnd, kx, ky, vid, vname, fk in kill_rows:
        kills_by_round[(k_gid, k_rnd)].append(
            {
                "event_id": str(ev_id),
                "game_id": k_gid,
                "round_number": k_rnd,
                "killer_x": kx,
                "killer_y": ky,
                "victim_id": vid,
                "victim_name": vname,
                "first_kill": fk,
            }
        )

    rounds_out: list[dict[str, Any]] = []
    for (
        r_gid,
        r_num,
        pid,
        pname,
        tid,
        side,
        pre_m,
        post_m,
        post_loadout,
        held_start,
        held_post,
        held_end,
        inferred_acq,
    ) in state_rows:
        # Difference between post-buy and end-of-round snapshots is an observed holder-state change,
        # not proof of mid-round pickup/drop timing or transfer recipient.
        if held_post is not None and held_end is not None:
            holder_state_changed: bool | None = held_post != held_end
        else:
            holder_state_changed = None

        rounds_out.append(
            {
                "game_id": r_gid,
                "round_number": r_num,
                "player_id": str(pid),
                "player_name": pname,
                "team_id": tid,
                "side": side,
                "pre_money": pre_m,
                "post_money": post_m,
                "post_loadout_value": post_loadout,
                "held_operator_start": held_start,
                "held_operator_post_buy": held_post,
                "held_operator_end": held_end,
                "inferred_op_acquisition": inferred_acq,
                "holder_state_changed": holder_state_changed,
                "operator_kills": kills_by_round.get((r_gid, r_num), []),
            }
        )

    return {
        "player_id": player_id,
        "game_id": game_id,
        "total_rounds": len(rounds_out),
        "rounds": rounds_out,
    }

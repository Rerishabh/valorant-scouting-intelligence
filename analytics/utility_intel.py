"""Deterministic Utility Intelligence analytics and spatial clustering."""

from __future__ import annotations

from collections import Counter, defaultdict
from typing import Any

import duckdb
import numpy as np
from shapely.geometry import MultiPoint

EVIDENCE_SAMPLE_CAP = 50
MAX_HEATMAP_LIMIT = 2000
DEFAULT_CLUSTER_RADIUS = 450.0


def get_utility_summary(
    conn: duckdb.DuckDBPyConnection,
    player_id: str | None = None,
    ability: str | None = None,
    quality: str | None = "ok",
    evidence_limit: int = EVIDENCE_SAMPLE_CAP,
) -> dict[str, Any]:
    """Return ability usage statistics grouped by ability, slot, and player_id.

    Filters to quality = 'ok' by default and handles NULL charges_consumed safely.
    """
    cap = max(1, min(evidence_limit, 200))
    clauses: list[str] = []
    params: list[Any] = []
    if quality is not None:
        clauses.append("quality = ?")
        params.append(quality)
    if player_id is not None:
        clauses.append("player_id = ?")
        params.append(player_id)
    if ability is not None:
        clauses.append("ability = ?")
        params.append(ability)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = conn.execute(
        f"""
        SELECT
            grid_event_id,
            player_id,
            ability,
            slot,
            charges_consumed,
            quality
        FROM ability_casts
        {where_sql}
        ORDER BY occurred_at NULLS LAST, grid_event_id
        """,
        params,
    ).fetchall()

    groups: dict[tuple[str | None, str | None, str | None], dict[str, Any]] = {}
    for grid_event_id, pid, ab, slot, charges, qual in rows:
        key = (ab, slot, pid)
        grp = groups.setdefault(
            key,
            {
                "ability": ab,
                "slot": slot,
                "player_id": pid,
                "usage_count": 0,
                "charges_sum": 0.0,
                "charges_count": 0,
                "quality_counts": Counter(),
                "grid_event_ids": [],
            },
        )
        grp["usage_count"] += 1
        if charges is not None:
            grp["charges_sum"] += float(charges)
            grp["charges_count"] += 1
        q_label = str(qual) if qual is not None else "unknown"
        grp["quality_counts"][q_label] += 1
        grp["grid_event_ids"].append(str(grid_event_id))

    items = []
    for grp in groups.values():
        avg_charges = (
            round(grp["charges_sum"] / grp["charges_count"], 4)
            if grp["charges_count"] > 0
            else None
        )
        ev_ids = grp["grid_event_ids"]
        items.append(
            {
                "ability": grp["ability"],
                "slot": grp["slot"],
                "player_id": grp["player_id"],
                "usage_count": grp["usage_count"],
                "avg_charges_consumed": avg_charges,
                "quality_counts": dict(grp["quality_counts"]),
                "evidence_count": len(ev_ids),
                "grid_event_ids": ev_ids[:cap],
            }
        )

    items.sort(key=lambda x: (-x["usage_count"], str(x["ability"]), str(x["player_id"])))
    return {
        "filters": {"player_id": player_id, "ability": ability, "quality": quality},
        "total_casts": len(rows),
        "items": items,
    }


def _cluster_cast_points(
    points: list[dict[str, Any]],
    radius: float = DEFAULT_CLUSTER_RADIUS,
) -> list[dict[str, Any]]:
    """Cluster observed cast locations using 2D Euclidean radius and Shapely centroids.

    Clusters represent recurring observed cast locations, not inferred tactical intent.
    """
    if not points:
        return []

    coords = np.array([[p["pos_x"], p["pos_y"]] for p in points], dtype=float)
    assigned = np.zeros(len(points), dtype=bool)
    clusters: list[dict[str, Any]] = []

    for idx in range(len(points)):
        if assigned[idx]:
            continue
        # Deterministic greedy radius assignment around the seed point.
        dists = np.linalg.norm(coords - coords[idx], axis=1)
        member_indices = np.where((~assigned) & (dists <= radius))[0]
        assigned[member_indices] = True

        member_pts = [points[int(i)] for i in member_indices]
        geom = MultiPoint([(p["pos_x"], p["pos_y"]) for p in member_pts])
        centroid = geom.centroid

        view_vecs = [
            [p["view_x"], p["view_y"], p["view_z"]]
            for p in member_pts
            if p["view_x"] is not None and p["view_y"] is not None and p["view_z"] is not None
        ]
        if view_vecs:
            mean_vec = np.mean(np.array(view_vecs, dtype=float), axis=0)
            norm = float(np.linalg.norm(mean_vec))
            if norm > 1e-9:
                unit_vec = mean_vec / norm
                mvx, mvy, mvz = (
                    round(float(unit_vec[0]), 6),
                    round(float(unit_vec[1]), 6),
                    round(float(unit_vec[2]), 6),
                )
            else:
                mvx = mvy = mvz = None
        else:
            mvx = mvy = mvz = None

        clusters.append(
            {
                "centroid_x": round(float(centroid.x), 3),
                "centroid_y": round(float(centroid.y), 3),
                "cast_count": len(member_pts),
                "mean_view_x": mvx,
                "mean_view_y": mvy,
                "mean_view_z": mvz,
                "grid_event_ids": [p["grid_event_id"] for p in member_pts],
            }
        )

    clusters.sort(key=lambda c: (-c["cast_count"], c["centroid_x"], c["centroid_y"]))
    return clusters


def get_utility_heatmap(
    conn: duckdb.DuckDBPyConnection,
    player_id: str | None = None,
    ability: str | None = None,
    limit: int = 500,
    quality: str | None = "ok",
    cluster_radius: float = DEFAULT_CLUSTER_RADIUS,
) -> dict[str, Any]:
    """Return individual spatial cast points and observed spatial clusters."""
    effective_limit = max(1, min(int(limit), MAX_HEATMAP_LIMIT))
    clauses = ["pos_x IS NOT NULL", "pos_y IS NOT NULL"]
    params: list[Any] = []
    if quality is not None:
        clauses.append("quality = ?")
        params.append(quality)
    if player_id is not None:
        clauses.append("player_id = ?")
        params.append(player_id)
    if ability is not None:
        clauses.append("ability = ?")
        params.append(ability)

    where_sql = f"WHERE {' AND '.join(clauses)}"
    rows = conn.execute(
        f"""
        SELECT
            grid_event_id,
            game_id,
            player_id,
            ability,
            slot,
            pos_x,
            pos_y,
            pos_z,
            view_x,
            view_y,
            view_z,
            quality
        FROM ability_casts
        {where_sql}
        ORDER BY occurred_at NULLS LAST, grid_event_id
        LIMIT ?
        """,
        [*params, effective_limit],
    ).fetchall()

    points = [
        {
            "grid_event_id": str(gid),
            "game_id": game_id,
            "player_id": pid,
            "ability": ab,
            "slot": slot,
            "pos_x": float(px),
            "pos_y": float(py),
            "pos_z": float(pz) if pz is not None else None,
            "view_x": float(vx) if vx is not None else None,
            "view_y": float(vy) if vy is not None else None,
            "view_z": float(vz) if vz is not None else None,
            "quality": qual,
        }
        for gid, game_id, pid, ab, slot, px, py, pz, vx, vy, vz, qual in rows
    ]

    clusters = _cluster_cast_points(points, radius=cluster_radius)
    return {
        "filters": {
            "player_id": player_id,
            "ability": ability,
            "quality": quality,
            "limit": effective_limit,
        },
        "point_count": len(points),
        "cluster_count": len(clusters),
        "points": points,
        "clusters": clusters,
    }

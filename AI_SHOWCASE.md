# AI Showcase & Engineering Report — VALORANT Tactical Intelligence Suite

**Event:** Cloud9 x JetBrains: Sky's The Limit Hackathon 2026
**Repository:** `valorant-tactical-intelligence`

---

## 1. Core Engineering Philosophy

The VALORANT Tactical Intelligence Suite prioritizes deterministic, verifiable esports analytics over unsupported LLM-generated conclusions. Every metric, rate, and spatial cluster is computed directly from ingested GRID event feeds and ability supplements using deterministic SQL and Python pipelines.

> Key analytical findings are supported by traceable GRID match records. The interface exposes relevant `game_id`, `round_number`, `event_id`, and `grid_event_id` references wherever applicable, allowing users to inspect the underlying evidence.

---

## 2. JetBrains IDE & AI Workflow

- **IDE and interpreter:** PyCharm was installed and used as the Python development IDE with Python 3.12.10.
- **Junie-assisted work:** Inspected `backend/main.py`, `analytics/schema.py`, `analytics/ingest_grid.py`, `analytics/operator_profiler.py`, `analytics/utility_intel.py`, `tests/test_api.py`, and `tests/conftest.py`; assisted with the quality endpoint implementation and test verification.
- **Run configuration:** A local PyCharm configuration named `VALORANT Backend Debug` exists in the workspace. Its execution was not verified; no live debugger session or debugger screenshots are claimed.

---

## 3. Additional AI-Assisted Development Workflow

Development followed a structured **Antigravity Agent** workflow with explicit schema reconnaissance, data-quality auditing, automated testing, and build verification at each phase.

### Dataset Reconnaissance
- Stream-decompressed `.jsonl.zst` feeds line-by-line using Python `zstandard` (`ZstdDecompressor().stream_reader`) and `io.TextIOWrapper` without loading entire compressed feeds into memory.
- Inspected actual GRID event envelopes (`events[]`, `envelope` + `event`, and flattened structures) before designing the DuckDB schema.
- Verified exact JSON paths across `events_2748743_grid.jsonl.zst` and `val-ability-supplements/2748743.jsonl.zst`:
  - `actor.stateDelta.round.weaponKills` for per-kill weapon attribution.
  - `seriesState.games[].teams[].players[].inventory.items[]` on full-state round boundary events (`game-started-round`, `round-ended-freezetime`, `game-ended-round`) for Operator inventory snapshots.
  - Ability supplement records (`grid_event_id`, `series_id`, `game_id`, `player_id`, `ability`, `slot`, `charges_consumed`, `interpolated.{position,view,velocity}`, `quality`).

### Data-Quality Auditing
A dedicated Phase 1 data-quality audit enforced strict evidence-backed semantics:
- **Honest `NULL` kill attribution:** When `actor.stateDelta.round.weaponKills` is empty, `weapon` is stored as `NULL` and `is_ability_or_other` is stored as `NULL` unless a verified `damageDealtSources` field on the kill event supports a non-weapon source.
- **Snapshot-based Operator acquisition:** `inferred_op_acquisition` records an observed change between pre-buy (`game-started-round`) and post-buy (`round-ended-freezetime`) inventory snapshots, not proof of personal purchase.
- **Holder-state change semantics:** Differences between `held_operator_post_buy` and `held_operator_end` are labeled as observed holder-state changes (`holder_state_changed`), not proof of timed mid-round transfers or transfer recipients.
- **Separated skip accounting:** Supplement records without a GRID event ID are excluded from `ability_casts` and counted separately as `skipped_missing_grid_event_id`, distinct from missing event types, incomplete supplements, and parse errors. Skipped records are not automatically ingestion errors.

### Backend & Testing
- **DuckDB analytics:** Implemented `analytics/schema.py`, `analytics/ingest_grid.py`, `analytics/operator_profiler.py`, and `analytics/utility_intel.py` with idempotent upserts (`INSERT OR REPLACE`) and deterministic aggregations.
- **FastAPI backend:** Implemented `backend/main.py` with read-only DuckDB connections (`read_only=True`), Pydantic response models, query validation, CORS for local Vite development, and 7 endpoints (`/api/health`, `/api/quality`, `/api/matches`, `/api/operators/summary`, `/api/operators/{player_id}/timeline`, `/api/utility/summary`, `/api/utility/heatmap`).
- **Database quality and integrity:** `GET /api/quality` uses `_get_quality_metrics` in `backend/main.py` and returns a `QualityResponse` from a read-only DuckDB connection. It reports distinct series and table counts for matches, rounds, player-round states, kills, and ability casts, plus counts of rounds, kills, and ability casts without a matching match. The integrity status is `healthy` when all three orphan counts are zero and `issues_detected` otherwise. A missing database returns HTTP 503.
- **Existing model inspection:** `UtilityHeatmapResponse` was inspected after the reported accidental edit and confirmed intact; no fix was needed.
- **Automated tests:** Synthetic DuckDB fixtures and FastAPI `TestClient` tests use temporary databases where applicable. The original full suite had 12 passing tests; after adding quality endpoint coverage, the full suite had 16 passing tests. A later targeted `pytest tests/test_api.py -v` run passed 10 API tests.

### Frontend & UX
- Built with **React, TypeScript, Vite, and Tailwind CSS** in a dark esports-analytics theme (`frontend/`).
- **Operator Profiler:** Filterable by `team_id` and `side`, with an interactive round-by-round timeline drawer displaying economy, snapshot flags, and clickable `event_id` kill badges.
- **Utility Intelligence & Spatial Map:** Filterable by `player_id`, `ability`, and `limit`, with an interactive 2D SVG scatter map, directional aim vectors, zoom (`1.0x`–`4.0x`) and pointer-drag pan controls, compact proportional cluster centroids, responsive `Ability Usage Summary` table padding, and a cluster evidence inspector.
- **Evidence-Backed Scouting Brief:** Deterministic player scouting card displaying exact `game_id`, `round_number`, `event_id`, and `grid_event_id` citations via accessible click-to-copy `EvidenceBadge` components.

---

## 4. Verified Data Boundaries & Limitations

1. **No direct purchase events:** Operator acquisitions are inferred between `game-started-round` and `round-ended-freezetime` inventory snapshots; personal purchase vs. teammate buy-and-drop cannot be distinguished.
2. **Spike-only pickup/drop events:** In the inspected feed, `player-pickedUp-item` and `player-dropped-item` only report Spike events. Mid-round weapon transfers are not inferred from these events.
3. **Unlinked ability supplements:** Records counted under `skipped_missing_grid_event_id` are excluded from `ability_casts`. The aggregate counter does not establish those records' `in_grid` or `quality` values.
4. **Spatial cluster interpretation:** Spatial clusters represent recurring observed coordinate-space locations, not verified tactical intent.
5. **Team `op_hold_rate` denominator:** Team-level `op_hold_rate` uses non-`NULL` player-round observations (`held_operator_post_buy IS NOT NULL`) as its denominator rather than distinct team rounds, and should be labeled accordingly.
6. **Bounded clustering slice:** Spatial clustering in `/api/utility/heatmap` operates on the `limit`-bounded query slice (`default=500`, `max=2000`), not necessarily the complete dataset.

---

## 5. Verification Status

| Check | Status |
|---|---|
| Original backend & analytics full suite | **12 passed** (baseline) |
| Expanded backend & analytics full suite (`pytest -v`) | **16 passed** (12 existing tests and 4 quality tests) |
| Targeted API suite (`pytest tests/test_api.py -v`) | **10 passed** after the accidental-edit inspection |
| Whitespace check (`git diff --check`) | Previously reported no whitespace errors; repository files were untracked, so this did not check their contents |
| Frontend TypeScript & Vite production build (`npm run build`) | **Successful** (`tsc -b && vite build`, 0 errors) |
| 50-series production database audit | **Verified** counts and size below; distinct from the recorded ingestion-run counters |
| 50-series ingestion run | Recorded run counters and runtime listed below; skips are separate from errors |
| Quality endpoint smoke test | Read-only production database test returned HTTP 200 and `integrity_status: healthy` with the counts below |

---

## 6. Dataset Validation Figures

### 3-Series Verified Baseline

| Metric | Verified value |
|---|---:|
| Series | 3 |
| Matches | 7 |
| Rounds | 128 |
| Player-round states | 1,280 |
| Kills | 866 |
| Confirmed weapon kills | 826 |
| Unattributed kills | 40 |
| Ability casts | 4,288 |
| Unlinked supplement records skipped | 398 |
| Ingestion errors | 0 |

### 50-Series Production Database Audit

The production database was independently audited. A separate read-only endpoint smoke test returned the same series, table, and orphan counts with `integrity_status: healthy`. Database size is an audit figure, not an endpoint response field.

| Metric | Verified value |
|---|---:|
| Distinct series | 50 |
| Matches | 126 |
| Rounds | 2,512 |
| Player-round states | 25,146 |
| Kills | 17,361 |
| Ability casts | 87,601 |
| Database size | 28.76 MB |
| Orphan rounds | 0 |
| Orphan kills | 0 |
| Orphan ability casts | 0 |

### Recorded 50-Series Ingestion Run

These are recorded ingestion-run results, separate from the independent database integrity audit above. A skipped-record count is not an ingestion-error count, and the aggregate `skipped_missing_grid_event_id` does not establish `in_grid` or `quality` values for every skipped record.

| Run metric | Recorded value |
|---|---:|
| Series processed | 50 |
| `skipped_missing_grid_event_id` | 7,443 |
| `skipped_missing_event_type` | 0 |
| `skipped_incomplete_supplement` | 0 |
| `skipped_parse_errors` | 0 |
| Other ingestion errors | 0 |
| Runtime | 1h 55m 53s |

---

## 7. Repository Data Isolation

- `.gitignore` excludes `data/`, `*.duckdb`, `*.duckdb.wal`, `*.zst`, and `*.jsonl` (as well as `frontend/node_modules/` and `frontend/dist/`).
- Read-only verification via `git ls-files | Select-String '\.(zst|jsonl|duckdb)$'` returned **no output** (0 tracked `.zst`, `.jsonl`, or `.duckdb` files in the application repository).
- The external GRID dataset repository (`stl-hackathon-2026-grid-starter`) remains separate and unmodified.

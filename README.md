# VALORANT Tactical Intelligence Suite

Cloud9 x JetBrains: Sky's The Limit Hackathon 2026 project.

## Product Overview

- **Utility Intelligence**: Ability usage, spatial placement, positioning, and directional vectors from GRID ability supplements.
- **Operator Intelligence**: Operator holders at round boundaries, inferred Operator acquisitions, Operator kills, economy, and retention.
- **Evidence-Backed Scouting**: Grounded in deterministic match and round statistics.

## Project Structure

- `analytics/schema.py` — DuckDB schema definitions (`matches`, `rounds`, `player_round_states`, `kills`, `ability_casts`).
- `analytics/ingest_grid.py` — Streaming Zstandard ingestion for GRID VAL event feeds and ability supplements.
- `backend/` — Read-only FastAPI service for health, database quality, match, operator, and utility analytics.
- `tests/` — Unit tests using synthetic fixtures.
- `docs/` — Architecture and data notes.

## Read-Only API

The FastAPI backend exposes seven read-only endpoints:

- `GET /api/health`
- `GET /api/quality`
- `GET /api/matches`
- `GET /api/operators/summary`
- `GET /api/operators/{player_id}/timeline`
- `GET /api/utility/summary`
- `GET /api/utility/heatmap`

## Verified 50-Series Dataset Audit

The audited production dataset contains 126 matches, 2,512 rounds, 25,146 player-round states, 17,361 kills, and 87,601 ability casts. The audit found 0 orphan records across rounds, kills, and ability casts; the database size was 28.76 MB.

## Previously Verified Build and Tests

The expanded backend test suite previously passed with 16 tests, and the frontend production build (`tsc -b && vite build`) previously passed. These checks were not rerun as part of this documentation update.

## Usage

```bash
pip install -r requirements.txt
python analytics/ingest_grid.py --limit 3
pytest
```

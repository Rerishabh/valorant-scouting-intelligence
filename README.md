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

The earlier expanded backend suite passed with 16 tests. During the public-release workflow update, the full backend suite passed with 22 tests and the frontend production build (`tsc -b && vite build`) passed.

## Manual Container Deployment (Not Executed)

The manually triggered workflow builds `ghcr.io/rerishabh/valorant-tactical-intel:latest` for `linux/amd64`. It downloads `valorant_intel.duckdb` without authentication from the `db-v1` GitHub Release on `Rerishabh/valorant-scouting-intelligence` and verifies SHA-256 `402C2BF31E3FEF1DEA79A0A92F714897E26344A380F958576460CA90DB007CDB` before building. Pushing application code does not trigger this workflow.

1. Before publishing the database as a public release asset, confirm written GRID authorization and any redistribution/hosting terms. Attach the production `valorant_intel.duckdb` file to a release tagged `db-v1` on the existing public repository `Rerishabh/valorant-scouting-intelligence`; do not add it to Git history.
2. In the application repository, open **Actions → Build and publish private GHCR image → Run workflow**, select `main`, and start the workflow. It fetches the public release asset anonymously and verifies the expected SHA-256 before attempting to build or push.
3. The workflow does **not** check GHCR package visibility. If the package already exists, confirm it is **Private** in **GitHub → Packages → `valorant-tactical-intel` → Package settings** before running the workflow; after the first push, verify the setting there again. A private registry image does not make the deployed web service private.
4. In Render, create a **Web Service → Existing Image** for `ghcr.io/rerishabh/valorant-tactical-intel:latest` and select the Free instance only if the account is eligible. If the GHCR package is private, configure a fresh GitHub **classic PAT** as Render's registry credential, with `read:packages` and access to the package; use the GitHub account name as the registry username. Confirm Render can pull the image, and protect the resulting public service separately if access restriction is required.

The workflow and deployment have not been run from this documentation. Render Free has resource and usage limits and is not guaranteed to be cost-free in every circumstance.

## Usage

```bash
pip install -r requirements.txt
python analytics/ingest_grid.py --limit 3
pytest
```

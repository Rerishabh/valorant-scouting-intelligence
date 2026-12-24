[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=flat&logo=react&logoColor=111827)](https://react.dev/) [![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat&logo=typescript&logoColor=white)](https://www.typescriptlang.org/) [![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat&logo=vite&logoColor=white)](https://vite.dev/) [![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?style=flat&logo=python&logoColor=white)](https://www.python.org/) [![FastAPI](https://img.shields.io/badge/FastAPI-API-009688?style=flat&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/) [![DuckDB](https://img.shields.io/badge/DuckDB-Analytics-FFF000?style=flat&logo=duckdb&logoColor=111827)](https://duckdb.org/) [![Docker](https://img.shields.io/badge/Docker-Container-2496ED?style=flat&logo=docker&logoColor=white)](https://www.docker.com/) [![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-CI-2088FF?style=flat&logo=githubactions&logoColor=white)](https://github.com/features/actions) [![GHCR](https://img.shields.io/badge/GHCR-Container_Registry-555555?style=flat&logo=github&logoColor=white)](https://github.com/features/packages) [![Render](https://img.shields.io/badge/Render-Hosting-46E3B7?style=flat&logo=render&logoColor=111827)](https://render.com/)

# VALORANT Tactical Intelligence Suite


[![Watch the demo video](https://img.youtube.com/vi/43_9MFVF7Jc/maxresdefault.jpg)](https://youtu.be/43_9MFVF7Jc)


**Cloud9 x JetBrains: Sky's The Limit Hackathon 2026**

An evidence-backed VALORANT scouting and analytics platform that turns GRID match events and ability supplements into traceable Operator, utility, and round-level views. The goal is to help tactical analysts explore what the available records show—not to predict outcomes or claim a competitive advantage.

**[Open the live application](https://valorant-tactical-intel-latest.onrender.com)**

## Contents

- [Live application and deployment](#live-application-and-deployment)
- [What the product does](#what-the-product-does)
- [Verified 50-Series Dataset Audit](#verified-50-series-dataset-audit)
- [Data methodology and limitations](#data-methodology-and-limitations)
- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [HTTP API](#http-api)
- [Repository structure](#repository-structure)
- [Local development](#local-development)
- [Testing and quality assurance](#testing-and-quality-assurance)
- [Build and deployment workflow](#build-and-deployment-workflow)
- [AI showcase and development workflow](#ai-showcase-and-development-workflow)
- [License and acknowledgements](#license-and-acknowledgements)

## Live Application and Deployment

| Item | Details |
|---|---|
| Live application | [valorant-tactical-intel-latest.onrender.com](https://valorant-tactical-intel-latest.onrender.com) |
| Hosting platform | Render Web Service using an existing container image |
| Container image | `ghcr.io/rerishabh/valorant-tactical-intel:latest` |
| Container architecture | `linux/amd64` |
| Database snapshot | GitHub Release tag [`db-v1`](https://github.com/Rerishabh/valorant-scouting-intelligence/releases/tag/db-v1), asset `valorant_intel.duckdb` |

The deployed container serves the built React application and FastAPI API from the same origin. The production database is read-only at API runtime and is packaged into the container image; raw GRID feed files are not needed by the running service.

Render Free services spin down after inactivity. The first request after a sleep can incur a cold start; observed wake-ups for this deployment have taken approximately **50+ seconds**. See [Render's Free instance documentation](https://render.com/docs/free) for current plan behavior and eligibility. No deployment region is stated here because the configured region has not been independently verified.

## What the Product Does

The suite offers three connected views for reviewing match telemetry:

### Operator Profiler

- Summarizes player and team Operator holding, retention, inferred acquisitions, confirmed Operator kills, first kills, and loadout values associated with confirmed Operator kills.
- Filters the summary by team and attacker/defender side; player search is handled in the frontend.
- Shows a player timeline with pre-/post-buy/end-of-round inventory observations, economy values, and linked Operator kill events.
- Makes relevant `event_id`, `game_id`, and round references available for evidence inspection.

Inventory fields describe the Operator observed at round-boundary snapshots. An inferred acquisition indicates a difference between the pre-buy and post-buy snapshots; it is **not proof that the player personally purchased the weapon**. A teammate may have bought and dropped it during freezetime. Likewise, a change between post-buy and end-of-round snapshots is an observed holder-state change, not proof of transfer timing or recipient.

Only kills whose recorded weapon is confirmed as `operator` contribute to confirmed Operator kill counts. Missing weapon attribution remains unknown rather than being treated as an ability kill. `Avg Loadout on Op Kill` is based on the loadout value associated with those confirmed Operator kill records.

Rate denominators follow the observed snapshots: a player's hold rate uses non-`NULL` post-buy inventory observations, while retention uses rounds with a post-buy Operator hold and a known end-of-round state. Team hold rate uses non-`NULL` player-round observations, not distinct team rounds.

### Utility Intelligence

- Summarizes ability usage by ability, slot, and player, including cast counts, charge information, quality counts, and GRID event evidence IDs.
- Filters by player and ability, and visualizes quality-`ok` casts from GRID ability supplements.
- Plots recorded 2D coordinates with available view-direction vectors and groups recurring coordinate-space locations into clusters.
- Provides cast-limit, zoom, pointer-drag pan, reset, cluster selection, and an evidence inspector with copyable `grid_event_id` values.

The visualization is a **2D coordinate-space plot, not a calibrated VALORANT game-map overlay**. A cluster indicates recurring recorded coordinates within the data slice; it does not establish a site execute, defensive anchor, tactical intent, or recommended ability placement.

### Scouting Brief

The brief combines the selected player's existing Operator summary, round timeline, and utility summary into one view. It surfaces confirmed Operator kills and first kills, hold and retention rates, inferred acquisitions, loadout information, confirmed kill rounds, the top ability and a recurring coordinate cluster when available. It includes evidence references such as `event_id`, `game_id`, `round_number`, and `grid_event_id`; cited IDs can be expanded and copied.

These are deterministic summaries of available records, not generated predictions or unsupported tactical conclusions. Missing values remain unavailable rather than being presented as measured zeroes.

### Evidence and Data Quality

Evidence badges expose identifiers from the underlying GRID records and support one-click copying. The `GET /api/quality` endpoint reports table counts and checks whether rounds, kills, and ability casts reference an existing match. It reports `healthy` only when the database is available and all three orphan counts are zero.

## Verified 50-Series Dataset Audit

The deployed `GET /api/quality` endpoint was queried on **2026-12-23**. It returned the following live values:

| Metric | Verified value |
|---|---:|
| Distinct series | 50 |
| Matches | 126 |
| Rounds | 2,512 |
| Player-round states | 25,146 |
| Kills | 17,361 |
| Ability casts | 87,601 |
| Orphan rounds | 0 |
| Orphan kills | 0 |
| Orphan ability casts | 0 |
| Database availability | `true` |
| Integrity status | `healthy` |
| Database file size | 28.76 MB |

The database size is an independent file-audit figure; it is **not** a field returned by `/api/quality`. The quality endpoint reports counts and integrity status, not ingestion counters or runtime.

## Data Methodology and Limitations

- GRID VAL event feeds and corresponding ability supplements are ingested into normalized DuckDB tables: `matches`, `rounds`, `player_round_states`, `kills`, and `ability_casts`.
- The ingestion process streams `.jsonl.zst` input line by line using Zstandard decompression; raw source data does not need to be committed to this application repository.
- Schema normalization and analytics are deterministic SQL/Python operations. The API opens short-lived DuckDB connections in read-only mode; the production app does not run ingestion at startup.
- API connections configure DuckDB with a 192 MB memory limit and one thread. These are resource guardrails, not a guarantee that total process memory stays within Render Free's 512 MB limit; Python, native libraries, query results, and serialization also use memory.
- Operator holding is derived from observed round-boundary inventory snapshots. The feeds do not establish direct purchase events, nor do the inspected item events establish mid-round weapon transfer timing or recipients.
- When a kill has no supported weapon attribution, the weapon remains `NULL`. It is not automatically classified as ability damage; non-weapon attribution is only recorded when supported by the source event.
- Ability supplement records missing a GRID event ID are skipped from `ability_casts` under the ingestion rules. Their aggregate skip counter does not establish other per-record quality properties.
- Heatmap clustering is calculated from the fetched, `limit`-bounded, quality-`ok` query results—not necessarily the complete dataset. The API defaults to 500 points and accepts a maximum of 2,000.
- Coordinate clusters show recurring data-space positions only. They are not calibrated map features or evidence of tactical intent.
- The production DuckDB file is ignored by Git and is distributed separately as a release asset. Public availability of an asset does not, by itself, establish permission to redistribute GRID data; verify the applicable GRID terms before publishing or hosting data.

## Architecture

### Data and application flow

```mermaid
flowchart LR
    feeds[GRID VAL event feeds] --> ingest[Streaming ingestion]
    supplements[GRID ability supplements] --> ingest
    ingest --> normalize[Validation and normalization]
    normalize --> db[(DuckDB analytical tables)]
    db -->|read-only queries| api[FastAPI API]
    api --> web[React and TypeScript frontend]
    web --> op[Operator Profiler]
    web --> utility[Utility Intelligence]
    web --> brief[Scouting Brief]
```

### Image build and hosting flow

```mermaid
flowchart LR
    release[GitHub Release db-v1 database asset] --> actions[Manual GitHub Actions workflow]
    actions --> checksum[SHA-256 verification]
    checksum --> build[Docker Buildx linux/amd64]
    build --> registry[GitHub Container Registry]
    registry --> render[Render Existing Image service]
    render --> live[Live application]
```

The workflow builds and publishes the image; it does not deploy to Render. A new image may require a separate Render redeploy to pick up the updated tag.

## Technology Stack

| Category | Technologies used |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, Lucide React |
| Backend | Python 3.12, FastAPI, Pydantic, Uvicorn |
| Analytics and data processing | Python, DuckDB SQL, NumPy, Shapely, Zstandard; Pandas is listed in the project requirements |
| Database | DuckDB (`matches`, `rounds`, `player_round_states`, `kills`, `ability_casts`) |
| Data sources | GRID VAL event feeds and GRID ability supplements |
| Testing | pytest, FastAPI `TestClient`, HTTPX, temporary DuckDB fixtures |
| Deployment | Multi-stage Docker build, GitHub Actions, Docker Buildx, GitHub Container Registry, Render |
| Development tools | PyCharm and JetBrains Junie; see [`AI_SHOWCASE.md`](AI_SHOWCASE.md) for the recorded workflow |

## HTTP API

The API is read-only and currently exposes these seven `GET` endpoints. In production, the frontend and API share the live application origin. The frontend defaults to relative `/api/...` paths; Vite proxies `/api` to `http://127.0.0.1:8000` during local development.

| Endpoint | Query parameters | Purpose and response |
|---|---|---|
| `GET /api/health` | None | Returns `status` (`ok` or `degraded`) and `database_available`. Database unavailability is represented in the JSON body with HTTP 200. |
| `GET /api/quality` | None | Returns `database_available`, `integrity_status`, distinct `total_series`, `matches`, `rounds`, `player_round_states`, `kills`, and `ability_casts` counts, plus `orphan_rounds`, `orphan_kills`, and `orphan_ability_casts`. |
| `GET /api/matches` | None | Returns `total_matches` and match records containing series/game IDs, team IDs/names, start time, and round count. |
| `GET /api/operators/summary` | Optional `team_id`; optional `side=attacker\|defender` | Returns applied filters plus per-player and per-team holding, acquisition, retention, Operator kill, first-kill, loadout, and evidence summaries. `side` accepts only `attacker` or `defender`; empty supplied filters are rejected. |
| `GET /api/operators/{player_id}/timeline` | Optional `game_id` | Returns the player's observed round-by-round Operator state and economy, with confirmed Operator kill events. A non-empty `game_id` narrows the timeline to that game. |
| `GET /api/utility/summary` | Optional `player_id`, `ability` | Returns `total_casts` and grouped ability/slot/player usage, charge and quality counts, and GRID event evidence IDs. Results use `quality="ok"` by default. |
| `GET /api/utility/heatmap` | Optional `player_id`, `ability`, `limit` (default 500; range 1–2,000) | Returns filters, `point_count`, `cluster_count`, cast coordinate/view-vector points, and cluster centroids/counts/evidence IDs. The query uses quality-`ok` casts; clusters are computed only over the limit-bounded result slice. |

All database-backed endpoints return **HTTP 503** when the database is missing or cannot be opened. `/api/health` instead returns HTTP 200 with `status: "degraded"` and `database_available: false`. Validation errors for invalid query parameters are handled by FastAPI.

Example live requests:

```powershell
$base = 'https://valorant-tactical-intel-latest.onrender.com'
Invoke-RestMethod "$base/api/health"
Invoke-RestMethod "$base/api/quality"
Invoke-RestMethod "$base/api/matches"
Invoke-RestMethod "$base/api/operators/summary?side=defender"
Invoke-RestMethod "$base/api/utility/heatmap?limit=200"
```

For a player timeline, replace both placeholders with IDs from `/api/matches` or the relevant response:

```text
https://valorant-tactical-intel-latest.onrender.com/api/operators/{player_id}/timeline?game_id={game_id}
```

## Repository Structure

```text
valorant-tactical-intelligence/
├── .github/
│   └── workflows/
│       └── ghcr-deploy.yml          # Manual database-verified GHCR image workflow
├── analytics/
│   ├── __init__.py
│   ├── ingest_grid.py               # Streaming GRID feeds and ability supplement ingestion
│   ├── operator_profiler.py         # Snapshot-based Operator metrics and timelines
│   ├── schema.py                    # DuckDB tables and writable ingestion helpers
│   └── utility_intel.py             # Ability summaries and coordinate-space clustering
├── backend/
│   ├── __init__.py
│   └── main.py                      # FastAPI routes, read-only DB access, static frontend serving
├── docs/
│   └── README.md                    # Kill attribution and inventory-snapshot semantics
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── EvidenceBadge.tsx    # Copyable evidence ID chip
│   │   │   ├── OperatorProfilerView.tsx
│   │   │   ├── ScoutingBriefView.tsx
│   │   │   └── UtilityMapView.tsx
│   │   ├── api.ts                   # Typed API client; relative production API base
│   │   ├── App.tsx                  # Header, navigation, and three views
│   │   ├── index.css                # Global tactical theme
│   │   ├── main.tsx                 # React entry point
│   │   ├── types.ts                 # Frontend API response types
│   │   └── vite-env.d.ts
│   ├── index.html
│   ├── package-lock.json
│   ├── package.json                 # Frontend scripts and dependencies
│   ├── tsconfig.json
│   └── vite.config.ts               # Vite config and local API proxy
├── tests/
│   ├── conftest.py                  # Shared temporary database fixtures
│   ├── test_api.py                  # FastAPI, analytics API, quality and DB access tests
│   ├── test_deployment.py           # Static serving and container command checks
│   ├── test_ingestion.py            # Streaming ingestion and data semantics tests
│   └── test_schema.py               # DuckDB schema tests
├── .dockerignore                   # Excludes raw feeds, backups, environment files, and build clutter
├── .gitignore                      # Excludes local DBs, env files, caches, and logs
├── AI_SHOWCASE.md                  # Engineering, JetBrains workflow, and evidence report
├── Dockerfile                      # Frontend-build and Python runtime stages
├── LICENSE                         # MIT License for project software/documentation
├── README.md
└── requirements.txt                # Python dependencies
```

`data/valorant_intel.duckdb` is a local/release artifact, not a tracked source file; `data/` is Git-ignored. The Docker build intentionally includes the production snapshot after the workflow has downloaded and verified it. Generated directories such as `node_modules/`, `dist/`, Python caches, and virtual environments are omitted from this tree.

## Local Development

### Prerequisites

- Python 3.12 and pip.
- Node.js 20 and npm for the frontend (the Docker build stage uses `node:20-slim`).
- A local DuckDB database, obtained from the release or created by running ingestion against an accessible GRID source directory.

The source feed directory is not downloaded by the ingestion script. A clean clone does not contain either the production DuckDB file or GRID feeds.

### Obtain and verify the database snapshot

After confirming that your use complies with applicable GRID data terms, download the `db-v1` release asset and verify its SHA-256 before running the backend. From the repository root in PowerShell:

```powershell
New-Item -ItemType Directory -Force -Path '.\data' | Out-Null
Invoke-WebRequest `
  -Uri 'https://github.com/Rerishabh/valorant-scouting-intelligence/releases/download/db-v1/valorant_intel.duckdb' `
  -OutFile '.\data\valorant_intel.duckdb'

$expected = '402C2BF31E3FEF1DEA79A0A92F714897E26344A380F958576460CA90DB007CDB'
$actual = (Get-FileHash -LiteralPath '.\data\valorant_intel.duckdb' -Algorithm SHA256).Hash
if ($actual -ne $expected) {
    throw "Database SHA-256 mismatch: $actual"
}
"Database SHA-256 verified: $actual"
```

The database remains ignored by Git. Do not add it to Git history.

### Create the Python environment

From the repository root in PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

If PowerShell prevents activation, use the Python executable inside `.venv\Scripts\` directly rather than changing the machine-wide execution policy.

### Start the backend and frontend

In a PowerShell terminal at the repository root, point the API at the verified snapshot and start FastAPI:

```powershell
$env:DB_PATH = (Resolve-Path '.\data\valorant_intel.duckdb').Path
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

In a second terminal at the repository root, install the locked frontend dependencies and launch Vite:

```powershell
Set-Location '.\frontend'
npm ci
npm run dev
```

Open the local Vite URL printed in the terminal (normally `http://localhost:5173`). The Vite configuration proxies `/api` requests to the local backend at `http://127.0.0.1:8000`. `frontend/src/api.ts` uses relative `/api` paths by default; `VITE_API_BASE_URL` is an optional explicit override. In production, FastAPI serves the built frontend and API from the same origin.

### Optional: ingest accessible GRID source files

To create a separate local database from source feeds, provide the directory containing `val/` and, when available, `val-ability-supplements/`. The command does not download the source data. From the repository root, for the sibling starter directory shown in the workspace layout:

```powershell
python analytics\ingest_grid.py `
  --grid-root ..\stl-hackathon-2026-grid-starter `
  --db data\local.duckdb `
  --limit 3
```

Use `--grid-root <path>` to select a different source directory, `--db <path>` to choose an output database, and optionally `--limit <number>` to cap the number of sorted feed files processed. The default grid root is `..\stl-hackathon-2026-grid-starter`, the default output is `data\valorant_intel.duckdb`, and no limit is applied unless specified. Ingestion creates/updates its selected database; use a separate path such as `data\local.duckdb` rather than pointing ingestion at the production snapshot.

## Testing and Quality Assurance

The Python suite uses **pytest**, FastAPI `TestClient`, and temporary DuckDB fixtures. Tests cover schema creation, streaming ingestion and data semantics, API filters and responses, read-only/resource-limited connection behavior, database quality counts and orphan detection, and static frontend/deployment safeguards. Test fixtures do not depend on the production 50-series database.

Run the full backend and analytics suite from the repository root:

```powershell
pytest -v
```

Build the frontend from its directory; this runs TypeScript project compilation followed by the Vite production build:

```powershell
Set-Location '.\frontend'
npm run build
```

Latest local verification for this documentation update: `pytest -v` passed **22 tests** in 8.46 seconds. `npm run build` passed TypeScript compilation and the Vite production build (1,595 modules transformed; 6.08 seconds). No coverage percentage is claimed.

## Build and Deployment Workflow

The current workflow is [`.github/workflows/ghcr-deploy.yml`](.github/workflows/ghcr-deploy.yml), named **Build and publish private GHCR image**. It is manually dispatched from `main`; pushing application code does not trigger it. Its configured sequence is:

1. Download `valorant_intel.duckdb` without authentication from the public [`db-v1` release asset](https://github.com/Rerishabh/valorant-scouting-intelligence/releases/tag/db-v1).
2. Verify the file against SHA-256 `402C2BF31E3FEF1DEA79A0A92F714897E26344A380F958576460CA90DB007CDB`; a missing, empty, oversized, or mismatched asset stops the workflow before image construction.
3. Stage the verified database temporarily in the build context, then use Docker Buildx to build and push `ghcr.io/rerishabh/valorant-tactical-intel:latest` for `linux/amd64`, authenticating the push with the workflow's `GITHUB_TOKEN`.
4. Attempt to remove temporary database files and Buildx cache in an always-run cleanup step.

The downloaded database is not committed to application Git history. However, the workflow **does not verify GHCR package visibility**. Check the package's settings in GitHub Packages before pushing and confirm the intended visibility after the first push. A private GHCR package only controls image pulls; it does not make a Render web service private. The public release asset and database-bearing image also require separate, appropriate authorization for GRID data redistribution and hosting.

To build a new image, commit and push reviewed workflow/source changes as appropriate, then use **GitHub → Actions → Build and publish private GHCR image → Run workflow** and select `main`. This is a manual operation, not performed by this README. After a successful push, redeploy or otherwise refresh the Render Existing Image service if necessary to pick up the new `latest` image.

For Render, use **Web Service → Existing Image** with `ghcr.io/rerishabh/valorant-tactical-intel:latest`. If the package is private, configure a fresh GitHub classic PAT with `read:packages` and package access as the Render registry credential; never put the token in this repository or image. Check current [Render image deployment instructions](https://render.com/docs/deploying-an-image) and account eligibility for Free services. Render may incur charges under its current plan, usage, or associated-service terms; Free hosting is not guaranteed to be cost-free.

The workflow and deployment are separate: the workflow publishes a container image, while Render hosts the service. No deployment region is documented here because it was not verified.

## AI Showcase and Development Workflow

[`AI_SHOWCASE.md`](AI_SHOWCASE.md) records the project's engineering principles, data boundaries, validation results, and development tooling. PyCharm was used as the Python development IDE, and JetBrains Junie assisted with source inspection, implementation, and test verification. The showcase explicitly does **not** claim a live PyCharm debugger session or debugger screenshots. It also documents an Antigravity Agent workflow; consult that report for the recorded activities and details.

## License and Acknowledgements

The repository's [`LICENSE`](LICENSE) is the **MIT License**, copyright 2026 VALORANT Tactical Intelligence Suite Contributors. It applies to the project software and documentation; it does not grant rights to third-party GRID feeds, ability supplements, or other game-related data. Confirm source-data licensing and redistribution permissions separately.

Acknowledgements: the Cloud9 x JetBrains: Sky's The Limit Hackathon 2026; GRID for the match event and ability supplement data used by the project; and the maintainers of the open-source tools listed above. Product and game names are used for identification. This independent project is not endorsed by, sponsored by, or affiliated with Riot Games, VALORANT, Cloud9, or JetBrains.

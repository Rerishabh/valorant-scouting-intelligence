# Documentation

Phase 1 implements the deterministic DuckDB schema (`analytics/schema.py`) and streaming GRID ingestion pipeline (`analytics/ingest_grid.py`).

## Data Semantics & Limitations

### Kill Attribution (`kills`)
- `weapon` is populated from `actor.stateDelta.round.weaponKills` when non-empty, with `is_ability_or_other = FALSE`.
- When `weaponKills` is empty (`{}`), `weapon` is stored as `NULL`.
- `is_ability_or_other` is set to `TRUE` only when a verified `damageDealtSources` field on the kill event supports a non-weapon source; when attribution is unavailable, `is_ability_or_other` is stored as `NULL`.

### Operator Transitions (`player_round_states`)
- `held_operator_start`, `held_operator_post_buy`, and `held_operator_end` record Operator presence in `inventory.items` at `game-started-round`, `round-ended-freezetime`, and `game-ended-round` respectively.
- `inferred_op_acquisition` indicates an observed change between pre-buy and post-buy snapshots (`held_operator_start = FALSE` and `held_operator_post_buy = TRUE`). It is **not** proof of personal purchase (e.g., a teammate may have bought and dropped the Operator during freezetime).
- Any difference between `held_operator_post_buy` and `held_operator_end` reflects an **observed holder-state change** between round snapshots. The dataset does not provide mid-round weapon pickup/drop events, so exact transfer timing or recipients cannot be inferred.

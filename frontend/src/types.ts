export interface HealthResponse {
  status: string;
  database_available: boolean;
}

export interface MatchItem {
  series_id: string | null;
  game_id: string;
  team_a_id: string | null;
  team_a_name: string | null;
  team_b_id: string | null;
  team_b_name: string | null;
  started_at: string | null;
  round_count: number;
}

export interface MatchesResponse {
  total_matches: number;
  matches: MatchItem[];
}

export interface RoundRef {
  game_id: string;
  round_number: number;
}

export interface OperatorPlayerSummary {
  player_id: string;
  player_name: string | null;
  team_id: string | null;
  rounds_observed: number;
  held_operator_post_buy: number;
  op_hold_rate: number;
  inferred_op_acquisitions: number;
  retained_op_end: number;
  op_retention_rate: number;
  operator_kills: number;
  operator_first_kills: number;
  avg_loadout_on_op_kill: number | null;
  evidence_event_ids: string[];
  evidence_rounds: RoundRef[];
  evidence_count: number;
}

export interface OperatorTeamSummary {
  team_id: string;
  team_name: string | null;
  rounds_observed: number;
  held_operator_post_buy: number;
  op_hold_rate: number;
  inferred_op_acquisitions: number;
  retained_op_end: number;
  op_retention_rate: number;
  operator_kills: number;
  operator_first_kills: number;
  avg_loadout_on_op_kill: number | null;
  evidence_event_ids: string[];
  evidence_rounds: RoundRef[];
  evidence_count: number;
}

export interface OperatorSummaryResponse {
  filters: { team_id: string | null; side: string | null };
  players: OperatorPlayerSummary[];
  teams: OperatorTeamSummary[];
}

export interface OperatorKillEntry {
  event_id: string;
  game_id: string | null;
  round_number: number | null;
  killer_x: number | null;
  killer_y: number | null;
  victim_id: string | null;
  victim_name: string | null;
  first_kill: boolean | null;
}

export interface PlayerOperatorRoundEntry {
  game_id: string;
  round_number: number;
  player_id: string;
  player_name: string | null;
  team_id: string | null;
  side: string | null;
  pre_money: number | null;
  post_money: number | null;
  post_loadout_value: number | null;
  held_operator_start: boolean | null;
  held_operator_post_buy: boolean | null;
  held_operator_end: boolean | null;
  inferred_op_acquisition: boolean | null;
  holder_state_changed: boolean | null;
  operator_kills: OperatorKillEntry[];
}

export interface PlayerOperatorTimelineResponse {
  player_id: string;
  game_id: string | null;
  total_rounds: number;
  rounds: PlayerOperatorRoundEntry[];
}

export interface UtilitySummaryItem {
  ability: string | null;
  slot: string | null;
  player_id: string | null;
  usage_count: number;
  avg_charges_consumed: number | null;
  quality_counts: Record<string, number>;
  evidence_count: number;
  grid_event_ids: string[];
}

export interface UtilitySummaryResponse {
  filters: { player_id: string | null; ability: string | null; quality: string | null };
  total_casts: number;
  items: UtilitySummaryItem[];
}

export interface UtilityCastPoint {
  grid_event_id: string;
  game_id: string | null;
  player_id: string | null;
  ability: string | null;
  slot: string | null;
  pos_x: number;
  pos_y: number;
  pos_z: number | null;
  view_x: number | null;
  view_y: number | null;
  view_z: number | null;
  quality: string | null;
}

export interface UtilityCluster {
  centroid_x: number;
  centroid_y: number;
  cast_count: number;
  mean_view_x: number | null;
  mean_view_y: number | null;
  mean_view_z: number | null;
  grid_event_ids: string[];
}

export interface UtilityHeatmapResponse {
  filters: { player_id: string | null; ability: string | null; quality: string | null; limit: number };
  point_count: number;
  cluster_count: number;
  points: UtilityCastPoint[];
  clusters: UtilityCluster[];
}

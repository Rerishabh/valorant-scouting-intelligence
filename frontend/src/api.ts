import type {
  HealthResponse,
  MatchesResponse,
  OperatorSummaryResponse,
  PlayerOperatorTimelineResponse,
  UtilityHeatmapResponse,
  UtilitySummaryResponse,
} from './types';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

async function fetchJson<T>(path: string, params?: Record<string, string | number | undefined>): Promise<T> {
  const url = new URL(`${API_BASE_URL}${path}`, window.location.origin);
  if (params) {
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== '') {
        url.searchParams.set(key, String(val));
      }
    });
  }
  const res = await fetch(url.toString());
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API ${res.status}: ${text || res.statusText}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getHealth: () => fetchJson<HealthResponse>('/api/health'),
  getMatches: () => fetchJson<MatchesResponse>('/api/matches'),
  getOperatorSummary: (teamId?: string, side?: string) =>
    fetchJson<OperatorSummaryResponse>('/api/operators/summary', {
      team_id: teamId,
      side,
    }),
  getPlayerOperatorTimeline: (playerId: string, gameId?: string) =>
    fetchJson<PlayerOperatorTimelineResponse>(`/api/operators/${encodeURIComponent(playerId)}/timeline`, {
      game_id: gameId,
    }),
  getUtilitySummary: (playerId?: string, ability?: string) =>
    fetchJson<UtilitySummaryResponse>('/api/utility/summary', {
      player_id: playerId,
      ability,
    }),
  getUtilityHeatmap: (playerId?: string, ability?: string, limit = 500) =>
    fetchJson<UtilityHeatmapResponse>('/api/utility/heatmap', {
      player_id: playerId,
      ability,
      limit,
    }),
};

import { useEffect, useState } from 'react';
import { api } from '../api';
import { EvidenceBadge } from './EvidenceBadge';
import type {
  OperatorPlayerSummary,
  OperatorSummaryResponse,
  PlayerOperatorTimelineResponse,
  UtilityHeatmapResponse,
  UtilitySummaryResponse,
} from '../types';

function finiteMetric(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function formatCount(value: number | null | undefined): string {
  const metric = finiteMetric(value);
  return metric === null ? '—' : metric.toLocaleString();
}

function formatRate(value: number | null | undefined): string {
  const metric = finiteMetric(value);
  return metric === null ? '—' : `${(metric * 100).toFixed(1)}%`;
}

function playerInitials(name: string | null, playerId: string): string {
  const words = (name?.trim() || playerId).split(/\s+/).filter(Boolean);
  return words.length > 1
    ? `${words[0][0]}${words[1][0]}`.toUpperCase()
    : (words[0]?.slice(0, 2) ?? '—').toUpperCase();
}

export function ScoutingBriefView() {
  const [opSummary, setOpSummary] = useState<OperatorSummaryResponse | null>(null);
  const [utilSummary, setUtilSummary] = useState<UtilitySummaryResponse | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [timeline, setTimeline] = useState<PlayerOperatorTimelineResponse | null>(null);
  const [heatmap, setHeatmap] = useState<UtilityHeatmapResponse | null>(null);
  const [timelinePlayerId, setTimelinePlayerId] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [timelineLoading, setTimelineLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.getOperatorSummary(), api.getUtilitySummary()])
      .then(([opRes, utRes]) => {
        if (!active) return;
        setOpSummary(opRes);
        setUtilSummary(utRes);
        if (opRes.players.length > 0) {
          setSelectedPlayerId(opRes.players[0].player_id);
        }
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load scouting data');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setTimeline(null);
    setHeatmap(null);
    setTimelinePlayerId(null);
    setError(null);
    if (!selectedPlayerId) {
      setTimelineLoading(false);
      return;
    }
    let active = true;
    setTimelineLoading(true);
    Promise.all([
      api.getPlayerOperatorTimeline(selectedPlayerId),
      api.getUtilityHeatmap(selectedPlayerId, undefined, 200),
    ])
      .then(([tl, hm]) => {
        if (!active) return;
        setTimeline(tl);
        setHeatmap(hm);
        setTimelinePlayerId(selectedPlayerId);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load player detail data');
      })
      .finally(() => {
        if (active) setTimelineLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPlayerId]);

  const player: OperatorPlayerSummary | undefined = opSummary?.players.find(
    (p) => p.player_id === selectedPlayerId
  );
  const playerUtilItems = (utilSummary?.items ?? []).filter((i) => i.player_id === selectedPlayerId);
  const topUtil = playerUtilItems[0];
  const hasCurrentTimeline = timelinePlayerId === selectedPlayerId;
  const topCluster = hasCurrentTimeline ? heatmap?.clusters[0] : undefined;
  const opKillRounds = hasCurrentTimeline ? (timeline?.rounds ?? []).filter((r) => r.operator_kills.length > 0) : [];
  const citedEvidence = [
    ...(player?.evidence_event_ids ?? []).map((value) => ({ label: 'event_id', value })),
    ...(player?.evidence_rounds ?? []).map((round) => ({
      label: `R${round.round_number} game_id`,
      value: round.game_id,
    })),
    ...opKillRounds.flatMap((round) => round.operator_kills.map((kill) => ({
      label: 'event_id',
      value: kill.event_id,
    }))),
    ...(topUtil?.grid_event_ids ?? []).map((value) => ({ label: 'grid_event_id', value })),
    ...(topCluster?.grid_event_ids ?? []).map((value) => ({ label: 'grid_event_id', value })),
  ].filter((evidence, index, evidenceList) =>
    evidenceList.findIndex((item) => item.label === evidence.label && item.value === evidence.value) === index
  );

  return (
    <div className="space-y-5">
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Generating deterministic scouting brief...
        </div>
      ) : !player ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          {error && <p className="mb-2 text-sm text-rose-700">{error}</p>}
          No player data available to generate a scouting brief.
        </div>
      ) : (
        <>
          {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
          <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <header className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden="true"
                  className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-[#334155] bg-[#1C232E] font-mono text-lg font-bold tracking-wide text-[#F1F5F9]"
                >
                  {playerInitials(player.player_name, player.player_id)}
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
                    {player.player_name ?? player.player_id}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Team {player.team_id ?? 'N/A'} <span aria-hidden="true">·</span> Player ID <span className="tabular-nums">{player.player_id}</span>
                  </p>
                </div>
              </div>
              <label className="w-full sm:w-auto">
                <span className="sr-only">Select player for scouting brief</span>
                <select
                  value={selectedPlayerId}
                  onChange={(e) => setSelectedPlayerId(e.target.value)}
                  aria-label="Select player for scouting brief"
                  className="w-full max-w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-600/20 sm:max-w-72"
                >
                  {(opSummary?.players ?? []).map((p) => (
                    <option key={p.player_id} value={p.player_id}>
                      {p.player_name ?? p.player_id} (#{p.player_id}) — {formatCount(p.operator_kills)} Op Kills
                    </option>
                  ))}
                </select>
              </label>
            </header>

            <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Player performance metrics">
              <div className="rounded-lg border border-slate-200 bg-[#FFFDF9] p-4">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Confirmed Op Kills</p>
                <p className="mt-3 text-3xl font-extrabold tracking-tight tabular-nums text-[#FF4655]">{formatCount(player.operator_kills)}</p>
                <p className="mt-2 text-sm text-slate-500">First Kills <span className="font-semibold tabular-nums text-slate-800">{formatCount(player.operator_first_kills)}</span></p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-[#FFFDF9] p-4">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Operator Hold Rate</p>
                <p className="mt-3 text-3xl font-extrabold tracking-tight tabular-nums text-slate-900">{formatRate(player.op_hold_rate)}</p>
                <p className="mt-2 text-sm text-slate-500">Held / Rounds <span className="font-semibold tabular-nums text-slate-800">{formatCount(player.held_operator_post_buy)} / {formatCount(player.rounds_observed)}</span></p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-[#FFFDF9] p-4">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">End-of-Round Retention</p>
                <p className="mt-3 text-3xl font-extrabold tracking-tight tabular-nums text-emerald-700">{formatRate(player.op_retention_rate)}</p>
                <p className="mt-2 text-sm text-slate-500">Retained <span className="font-semibold tabular-nums text-slate-800">{formatCount(player.retained_op_end)}</span></p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-[#FFFDF9] p-4">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Avg Loadout on Op Kill</p>
                <p className="mt-3 text-3xl font-extrabold tracking-tight tabular-nums text-slate-900">
                  {finiteMetric(player.avg_loadout_on_op_kill) === null ? '—' : `$${Math.round(finiteMetric(player.avg_loadout_on_op_kill)!)}`}
                </p>
                <p className="mt-2 text-sm text-slate-500">Inferred Acquisitions <span className="font-semibold tabular-nums text-slate-800">{formatCount(player.inferred_op_acquisitions)}</span></p>
              </div>
            </section>

            <section className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-label="Player detail analysis">
              <article className="rounded-lg border border-slate-200 bg-[#FFFDF9] p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.12em] text-rose-700">Round evidence</p>
                    <h3 className="text-base font-extrabold tracking-tight text-slate-900">Confirmed Op Kill Rounds</h3>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold tabular-nums text-slate-700">{formatCount(hasCurrentTimeline ? opKillRounds.length : null)} rounds</span>
                </div>
                {timelineLoading && !hasCurrentTimeline ? (
                  <p className="rounded-md bg-slate-50 p-4 text-sm text-slate-500">Loading round evidence…</p>
                ) : opKillRounds.length === 0 ? (
                  <p className="rounded-md bg-slate-50 p-4 text-sm text-slate-500">No confirmed Operator kills recorded for this player.</p>
                ) : (
                  <ul className="max-h-80 space-y-2 overflow-y-auto">
                    {opKillRounds.map((round) => (
                      <li key={`${round.game_id}-${round.round_number}`} className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white p-3 text-sm">
                        <span className="rounded bg-slate-100 px-2 py-1 font-mono font-semibold tabular-nums text-slate-700">R{formatCount(round.round_number)}</span>
                        <span className="rounded-full border border-slate-200 px-2 py-1 font-semibold uppercase tracking-wide text-slate-600">{round.side ?? 'Side N/A'}</span>
                        <span className="font-semibold tabular-nums text-slate-800">{formatCount(round.operator_kills.length)} confirmed kills</span>
                        <span className="ml-auto tabular-nums text-slate-500">Post-buy loadout {finiteMetric(round.post_loadout_value) === null ? '—' : `$${formatCount(round.post_loadout_value)}`}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>

              <article className="rounded-lg border border-slate-200 bg-[#FFFDF9] p-4">
                <div className="mb-3">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-sky-700">Quality-verified casts</p>
                  <h3 className="text-base font-extrabold tracking-tight text-slate-900">Utility Patterns</h3>
                </div>
                {timelineLoading && !hasCurrentTimeline ? (
                  <p className="rounded-md bg-slate-50 p-4 text-sm text-slate-500">Loading utility summary…</p>
                ) : !topUtil ? (
                  <p className="rounded-md bg-slate-50 p-4 text-sm text-slate-500">No quality-verified utility casts found for this player.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="rounded-md border border-slate-200 bg-white p-3">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Top Ability</p>
                      <p className="mt-1 truncate font-bold text-slate-900">{topUtil.ability ?? '—'}</p>
                      <p className="text-xs text-slate-500">{topUtil.slot ?? 'Slot unavailable'}</p>
                    </div>
                    <div className="rounded-md border border-slate-200 bg-white p-3">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Casts · Avg Charges</p>
                      <p className="mt-1 font-bold tabular-nums text-slate-900">{formatCount(topUtil.usage_count)} <span className="font-normal text-slate-500">·</span> {finiteMetric(topUtil.avg_charges_consumed)?.toFixed(2) ?? '—'}</p>
                    </div>
                    <div className="rounded-md border border-slate-200 bg-white p-3 sm:col-span-2">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Top Recurring Coordinate Cluster</p>
                      {topCluster ? (
                        <p className="mt-1 font-semibold tabular-nums text-slate-900">
                          ({formatCount(topCluster.centroid_x)}, {formatCount(topCluster.centroid_y)}) <span className="font-normal text-slate-500">·</span> {formatCount(topCluster.cast_count)} casts
                        </p>
                      ) : (
                        <p className="mt-1 text-sm text-slate-500">No coordinate cluster available.</p>
                      )}
                      <p className="mt-2 text-xs leading-relaxed text-slate-500">Coordinate-space cast locations only; not a calibrated map, site execute, defensive anchor, or placement recommendation.</p>
                    </div>
                  </div>
                )}
              </article>
            </section>

            <details className="rounded-lg border border-slate-200 bg-slate-50">
              <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-slate-700 marker:content-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600">
                View cited IDs ({citedEvidence.length})
              </summary>
              <div className="flex max-h-64 flex-wrap gap-2 overflow-auto border-t border-slate-200 bg-white p-4">
                {citedEvidence.map((evidence) => (
                  <EvidenceBadge
                    key={`${evidence.label}-${evidence.value}`}
                    label={evidence.label}
                    value={evidence.value}
                    truncateAt={0}
                  />
                ))}
              </div>
            </details>

            <p className="text-xs leading-relaxed text-slate-500">
              Acquisitions are inferred from pre-buy and post-buy inventory snapshots, not confirmed purchases.
            </p>
          </div>
        </>
      )}
    </div>
  );
}

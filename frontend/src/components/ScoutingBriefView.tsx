import { useEffect, useState } from 'react';
import { FileCheck2, ShieldAlert } from 'lucide-react';
import { api } from '../api';
import { EvidenceBadge } from './EvidenceBadge';
import type {
  OperatorPlayerSummary,
  OperatorSummaryResponse,
  PlayerOperatorTimelineResponse,
  UtilityHeatmapResponse,
  UtilitySummaryResponse,
} from '../types';

export function ScoutingBriefView() {
  const [opSummary, setOpSummary] = useState<OperatorSummaryResponse | null>(null);
  const [utilSummary, setUtilSummary] = useState<UtilitySummaryResponse | null>(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('');
  const [timeline, setTimeline] = useState<PlayerOperatorTimelineResponse | null>(null);
  const [heatmap, setHeatmap] = useState<UtilityHeatmapResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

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
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedPlayerId) return;
    let active = true;
    Promise.all([
      api.getPlayerOperatorTimeline(selectedPlayerId),
      api.getUtilityHeatmap(selectedPlayerId, undefined, 200),
    ]).then(([tl, hm]) => {
      if (!active) return;
      setTimeline(tl);
      setHeatmap(hm);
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
  const topCluster = heatmap?.clusters[0];
  const opKillRounds = (timeline?.rounds ?? []).filter((r) => r.operator_kills.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-[#0f1624] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <FileCheck2 className="h-5 w-5 text-emerald-400" />
            Evidence-Backed Scouting Brief
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Deterministic scouting report grounded directly in DuckDB metrics and cited record IDs. Zero LLM fabrication.
          </p>
        </div>

        <select
          value={selectedPlayerId}
          onChange={(e) => setSelectedPlayerId(e.target.value)}
          className="rounded-lg border border-slate-700 bg-[#090d16] px-3 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
        >
          {(opSummary?.players ?? []).map((p) => (
            <option key={p.player_id} value={p.player_id}>
              {p.player_name ?? p.player_id} (#{p.player_id}) — {p.operator_kills} Op Kills
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-8 text-center text-xs text-slate-400">
          Generating deterministic scouting brief...
        </div>
      ) : !player ? (
        <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-8 text-center text-xs text-slate-400">
          No player data available to generate a scouting brief.
        </div>
      ) : (
        <div className="space-y-4 rounded-xl border border-slate-800 bg-[#0f1624] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
            <div>
              <div className="text-xs uppercase tracking-wider text-sky-400">Deterministic Scouting Card</div>
              <h3 className="text-xl font-bold text-white">
                {player.player_name ?? player.player_id}{' '}
                <span className="text-sm font-normal text-slate-400">
                  (Player #{player.player_id} · Team {player.team_id ?? 'N/A'})
                </span>
              </h3>
            </div>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
              100% Evidence-Cited
            </span>
          </div>

          {/* Claim 1: Operator Usage & Kills */}
          <div className="rounded-lg border border-slate-800 bg-[#090d16] p-4 space-y-2">
            <div className="text-sm font-semibold text-white">1. Operator Profile & Opening Impact</div>
            <p className="text-xs leading-relaxed text-slate-300">
              Observed across <strong>{player.rounds_observed}</strong> rounds: held an Operator post-buy in{' '}
              <strong>{player.held_operator_post_buy}</strong> rounds (
              <strong>{(player.op_hold_rate * 100).toFixed(1)}%</strong> hold rate), with{' '}
              <strong>{player.inferred_op_acquisitions}</strong> inferred pre-buy to post-buy acquisitions and{' '}
              <strong>{(player.op_retention_rate * 100).toFixed(1)}%</strong> end-of-round retention (
              {player.retained_op_end} retained). Recorded <strong>{player.operator_kills}</strong> confirmed Operator
              kills (<strong>{player.operator_first_kills}</strong> first kills) at an average killer loadout of{' '}
              <strong>
                {player.avg_loadout_on_op_kill !== null
                  ? `$${Math.round(player.avg_loadout_on_op_kill)}`
                  : 'N/A'}
              </strong>
              .
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {player.evidence_event_ids.slice(0, 6).map((eid) => (
                <EvidenceBadge key={eid} label="event_id" value={eid} variant="sky" truncateAt={12} />
              ))}
              {player.evidence_rounds.slice(0, 4).map((r) => (
                <EvidenceBadge
                  key={`${r.game_id}-${r.round_number}`}
                  label={`r${r.round_number}`}
                  value={r.game_id}
                  variant="slate"
                  truncateAt={8}
                />
              ))}
            </div>
          </div>

          {/* Claim 2: Round-Level Operator Kill Evidence */}
          <div className="rounded-lg border border-slate-800 bg-[#090d16] p-4 space-y-2">
            <div className="text-sm font-semibold text-white">2. Confirmed Operator Kill Rounds</div>
            {opKillRounds.length === 0 ? (
              <p className="text-xs text-slate-400">No confirmed Operator kills recorded for this player.</p>
            ) : (
              <ul className="space-y-1.5 text-xs text-slate-300">
                {opKillRounds.slice(0, 5).map((r) => (
                  <li key={`${r.game_id}-${r.round_number}`} className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] text-sky-300">
                      [{r.game_id.slice(0, 8)} · R{r.round_number} · {r.side ?? '?'}]
                    </span>
                    <span>
                      {r.operator_kills.length} Op kill(s), post-buy loadout ${r.post_loadout_value ?? 'N/A'}
                    </span>
                    {r.operator_kills.map((k) => (
                      <EvidenceBadge
                        key={k.event_id}
                        label="event_id"
                        value={k.event_id}
                        variant="sky"
                        truncateAt={10}
                      />
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Claim 3: Utility Placement Evidence */}
          <div className="rounded-lg border border-slate-800 bg-[#090d16] p-4 space-y-2">
            <div className="text-sm font-semibold text-white">3. Utility Tendencies (Quality = &apos;ok&apos;)</div>
            {!topUtil ? (
              <p className="text-xs text-slate-400">No quality-verified utility casts found for this player.</p>
            ) : (
              <>
                <p className="text-xs leading-relaxed text-slate-300">
                  Most-used ability: <strong>{topUtil.ability}</strong> ({topUtil.slot}) with{' '}
                  <strong>{topUtil.usage_count}</strong> verified casts (avg{' '}
                  <strong>{topUtil.avg_charges_consumed?.toFixed(2) ?? 'N/A'}</strong> charges).
                  {topCluster && (
                    <>
                      {' '}
                      Top observed spatial cluster at{' '}
                      <code>
                        ({topCluster.centroid_x}, {topCluster.centroid_y})
                      </code>{' '}
                      contains <strong>{topCluster.cast_count}</strong> casts.
                    </>
                  )}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {topUtil.grid_event_ids.slice(0, 6).map((gid) => (
                    <EvidenceBadge
                      key={gid}
                      label="grid_event_id"
                      value={gid}
                      variant="amber"
                      truncateAt={12}
                    />
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <ShieldAlert className="h-3.5 w-3.5 text-slate-500" />
            <span>
              All figures are deterministic SQL/Python aggregations. Inferred acquisitions reflect pre-buy vs. post-buy inventory snapshots, not confirmed personal purchases.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

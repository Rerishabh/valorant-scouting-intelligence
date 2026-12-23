import { useEffect, useState } from 'react';
import { Crosshair, Filter, Info, X } from 'lucide-react';
import { api } from '../api';
import { EvidenceBadge } from './EvidenceBadge';
import type {
  OperatorPlayerSummary,
  OperatorSummaryResponse,
  PlayerOperatorTimelineResponse,
} from '../types';

interface Props {
  teams: Array<{ id: string; name: string }>;
}

export function OperatorProfilerView({ teams }: Props) {
  const [teamId, setTeamId] = useState<string>('');
  const [side, setSide] = useState<string>('');
  const [summary, setSummary] = useState<OperatorSummaryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedPlayer, setSelectedPlayer] = useState<OperatorPlayerSummary | null>(null);
  const [timeline, setTimeline] = useState<PlayerOperatorTimelineResponse | null>(null);
  const [timelineLoading, setTimelineLoading] = useState<boolean>(false);
  const [gameFilter, setGameFilter] = useState<string>('');
  const [highlightedEventId, setHighlightedEventId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getOperatorSummary(teamId || undefined, side || undefined)
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load Operator summary');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [teamId, side]);

  useEffect(() => {
    if (!selectedPlayer) {
      setTimeline(null);
      return;
    }
    let active = true;
    setTimelineLoading(true);
    api
      .getPlayerOperatorTimeline(selectedPlayer.player_id, gameFilter || undefined)
      .then((data) => {
        if (active) setTimeline(data);
      })
      .catch(() => {
        if (active) setTimeline(null);
      })
      .finally(() => {
        if (active) setTimelineLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPlayer, gameFilter]);

  const teamNameMap = new Map(teams.map((t) => [t.id, t.name]));

  return (
    <div className="space-y-6">
      {/* Header + Filters */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-[#0f1624] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Crosshair className="h-5 w-5 text-sky-400" />
            Operator Profiler
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Confirmed <code className="text-sky-300">weapon='operator'</code> kills and round-boundary inventory snapshots.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Filter className="h-3.5 w-3.5" />
            <span>Filters:</span>
          </div>
          <select
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#090d16] px-3 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="">All Teams</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.id})
              </option>
            ))}
          </select>

          <select
            value={side}
            onChange={(e) => setSide(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#090d16] px-3 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value="">All Sides</option>
            <option value="defender">Defender</option>
            <option value="attacker">Attacker</option>
          </select>
        </div>
      </div>

      {/* Methodology Note */}
      <div className="flex items-start gap-2.5 rounded-lg border border-sky-500/20 bg-sky-500/5 px-4 py-2.5 text-xs text-sky-200/90">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
        <div>
          <strong>Snapshot Semantics:</strong>{' '}
          <span className="text-slate-300">
            <strong>Inferred Op Acquisitions</strong> reflect an observed change between pre-buy (
            <code>game-started-round</code>) and post-buy (<code>round-ended-freezetime</code>) inventories—not proof of personal purchase.{' '}
            <strong>Holder State Changed</strong> reflects an observed difference between post-buy and end-of-round snapshots.
          </span>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* Player Table */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0f1624]">
        <div className="border-b border-slate-800 px-4 py-3 text-xs font-medium uppercase tracking-wider text-slate-400">
          Player Operator Metrics ({summary?.players.length ?? 0} players) — Click a row for round-by-round timeline
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-[#0b101b] text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Player</th>
                <th className="px-4 py-3 font-medium">Team</th>
                <th className="px-4 py-3 text-right font-medium">Rounds</th>
                <th className="px-4 py-3 text-right font-medium">Held Post-Buy</th>
                <th className="px-4 py-3 text-right font-medium">Hold Rate</th>
                <th className="px-4 py-3 text-right font-medium" title="Observed pre-buy vs post-buy snapshot change">
                  Inferred Acq.
                </th>
                <th className="px-4 py-3 text-right font-medium">Retained End</th>
                <th className="px-4 py-3 text-right font-medium">Retention</th>
                <th className="px-4 py-3 text-right font-medium">Op Kills</th>
                <th className="px-4 py-3 text-right font-medium">Op First Kills</th>
                <th className="px-4 py-3 text-right font-medium">Avg Loadout</th>
                <th className="px-4 py-3 text-right font-medium">Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loading ? (
                <tr>
                  <td colSpan={12} className="px-4 py-8 text-center text-slate-400">
                    Loading Operator metrics...
                  </td>
                </tr>
              ) : !summary || summary.players.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-8 text-center text-slate-400">
                    No Operator records match the selected filters.
                  </td>
                </tr>
              ) : (
                summary.players.map((p) => {
                  const isSelected = selectedPlayer?.player_id === p.player_id;
                  return (
                    <tr
                      key={p.player_id}
                      onClick={() => {
                        setSelectedPlayer(p);
                        setGameFilter('');
                        setHighlightedEventId(null);
                      }}
                      className={`cursor-pointer transition-colors hover:bg-sky-500/10 ${
                        isSelected ? 'bg-sky-500/15' : ''
                      }`}
                    >
                      <td className="px-4 py-2.5 font-medium text-white">
                        {p.player_name ?? p.player_id}
                        <span className="ml-1.5 text-[10px] text-slate-500">#{p.player_id}</span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-300">
                        {p.team_id ? teamNameMap.get(p.team_id) ?? p.team_id : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{p.rounds_observed}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-sky-300 font-medium">
                        {p.held_operator_post_buy}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">
                        {(p.op_hold_rate * 100).toFixed(1)}%
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-amber-300">
                        {p.inferred_op_acquisitions}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{p.retained_op_end}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-emerald-300">
                        {(p.op_retention_rate * 100).toFixed(1)}%
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-white">
                        {p.operator_kills}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-sky-300">
                        {p.operator_first_kills}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">
                        {p.avg_loadout_on_op_kill !== null ? `$${Math.round(p.avg_loadout_on_op_kill)}` : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-400">
                        {p.evidence_count}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Player Timeline Drawer / Panel */}
      {selectedPlayer && (
        <div className="rounded-xl border border-sky-500/30 bg-[#0f1624] p-4 shadow-xl">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-base font-semibold text-white">
                Round-by-Round Operator Timeline — {selectedPlayer.player_name ?? selectedPlayer.player_id}
              </h3>
              <p className="text-xs text-slate-400">
                Showing {timeline?.total_rounds ?? 0} rounds. Click any kill badge to inspect its{' '}
                <code>event_id</code>.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Filter by game_id..."
                value={gameFilter}
                onChange={(e) => setGameFilter(e.target.value)}
                className="rounded-lg border border-slate-700 bg-[#090d16] px-2.5 py-1 text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
              <button
                onClick={() => setSelectedPlayer(null)}
                className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Close timeline"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {highlightedEventId && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <span>Selected Evidence:</span>
              <EvidenceBadge label="event_id" value={highlightedEventId} variant="sky" truncateAt={0} />
            </div>
          )}

          {timelineLoading ? (
            <div className="py-6 text-center text-xs text-slate-400">Loading timeline...</div>
          ) : !timeline || timeline.rounds.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">No round records found.</div>
          ) : (
            <div className="max-h-96 overflow-auto rounded-lg border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-800 bg-[#0b101b] text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Game</th>
                    <th className="px-3 py-2 text-right">Round</th>
                    <th className="px-3 py-2">Side</th>
                    <th className="px-3 py-2 text-right">Pre $</th>
                    <th className="px-3 py-2 text-right">Post $</th>
                    <th className="px-3 py-2 text-right">Loadout $</th>
                    <th className="px-3 py-2 text-center">Start</th>
                    <th className="px-3 py-2 text-center">Post-Buy</th>
                    <th className="px-3 py-2 text-center">End</th>
                    <th className="px-3 py-2 text-center">Inferred Acq.</th>
                    <th className="px-3 py-2 text-center" title="Observed post-buy vs end-of-round snapshot change">
                      Holder Changed
                    </th>
                    <th className="px-3 py-2">Confirmed Op Kills (Evidence)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {timeline.rounds.map((r) => (
                    <tr key={`${r.game_id}-${r.round_number}`} className="hover:bg-slate-800/30">
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-400">
                        {r.game_id.slice(0, 8)}...
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-white">{r.round_number}</td>
                      <td className="px-3 py-2 capitalize text-slate-300">{r.side ?? '—'}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-300">
                        {r.pre_money !== null ? `$${r.pre_money}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-300">
                        {r.post_money !== null ? `$${r.post_money}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-300">
                        {r.post_loadout_value !== null ? `$${r.post_loadout_value}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {r.held_operator_start === null ? '—' : r.held_operator_start ? 'Yes' : 'No'}
                      </td>
                      <td className="px-3 py-2 text-center font-medium text-sky-300">
                        {r.held_operator_post_buy === null ? '—' : r.held_operator_post_buy ? 'Op' : 'No'}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {r.held_operator_end === null ? '—' : r.held_operator_end ? 'Op' : 'No'}
                      </td>
                      <td className="px-3 py-2 text-center text-amber-300">
                        {r.inferred_op_acquisition === null ? '—' : r.inferred_op_acquisition ? 'Yes' : 'No'}
                      </td>
                      <td className="px-3 py-2 text-center text-slate-300">
                        {r.holder_state_changed === null ? '—' : r.holder_state_changed ? 'Changed' : 'Same'}
                      </td>
                      <td className="px-3 py-2">
                        {r.operator_kills.length === 0 ? (
                          <span className="text-slate-600">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {r.operator_kills.map((k) => (
                              <button
                                key={k.event_id}
                                onClick={() => setHighlightedEventId(k.event_id)}
                                className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-200 hover:bg-sky-500/30"
                                title={`event_id: ${k.event_id} | game: ${k.game_id} | round: ${k.round_number}`}
                              >
                                vs {k.victim_name ?? k.victim_id ?? '?'}
                                {k.first_kill ? ' (FK)' : ''}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

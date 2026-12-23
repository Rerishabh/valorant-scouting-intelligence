import { useEffect, useState } from 'react';
import { Crosshair, Filter, Search, X } from 'lucide-react';
import { api } from '../api';
import { EvidenceBadge } from './EvidenceBadge';
import type {
  OperatorPlayerSummary,
  OperatorSummaryResponse,
  PlayerOperatorTimelineResponse,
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

function initials(value: string | null | undefined, fallback: string): string {
  const words = (value?.trim() || fallback).split(/\s+/).filter(Boolean);
  return words.length > 1
    ? `${words[0][0]}${words[1][0]}`.toUpperCase()
    : (words[0]?.slice(0, 2) ?? '—').toUpperCase();
}

function Monogram({
  value,
  fallback,
  team = false,
  spotlight = false,
  featured = false,
}: {
  value: string | null | undefined;
  fallback: string;
  team?: boolean;
  spotlight?: boolean;
  featured?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-lg border font-mono font-bold ${
        spotlight ? 'h-12 w-12 text-base' : 'h-9 w-9 text-xs'
      } ${
        team
          ? 'border-[#334155] bg-[#1C232E] text-amber-400'
          : `${featured ? 'border-[#FF4655]' : 'border-[#334155]'} bg-[#1C232E] text-[#F1F5F9]`
      }`}
    >
      {initials(value, fallback)}
    </span>
  );
}

function PeopleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-7 w-7">
      <circle cx="9" cy="8" r="3" stroke="currentColor" strokeWidth="1.7" />
      <path d="M3.5 19v-1.2A4.8 4.8 0 0 1 8.3 13h1.4a4.8 4.8 0 0 1 4.8 4.8V19H3.5Z" stroke="currentColor" strokeWidth="1.7" />
      <path d="M16 5.3a3 3 0 0 1 0 5.8m1 2.2a4.3 4.3 0 0 1 3.5 4.2V19h-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function OperatorRifleIcon() {
  return (
    <svg viewBox="0 0 32 20" fill="none" aria-hidden="true" className="h-6 w-8">
      <path d="M2 7h8l2-2h6l2 2h10v4h-5l-2 2h-4l-2-2h-5l-2 4H7l1-4H2V7Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M12 5V3h8v2m-5 6v5m7-5v2h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function HoldRateIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className="h-7 w-7">
      <path d="M12 3 20 6v5.5c0 4.5-3.1 7.7-8 9.5-4.9-1.8-8-5-8-9.5V6l8-3Z" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8 13a4 4 0 1 1 8 0m-4-4v4l2.5 1.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

interface Props {
  teams: Array<{ id: string; name: string }>;
}

export function OperatorProfilerView({ teams }: Props) {
  const [teamId, setTeamId] = useState<string>('');
  const [side, setSide] = useState<string>('');
  const [playerSearch, setPlayerSearch] = useState<string>('');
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
  const visiblePlayers = (summary?.players ?? []).filter((player) => {
    const query = playerSearch.trim().toLocaleLowerCase();
    return !query || `${player.player_name ?? ''} ${player.player_id}`.toLocaleLowerCase().includes(query);
  });
  const playersWithKills = visiblePlayers
    .map((player) => ({ player, kills: finiteMetric(player.operator_kills) }))
    .filter((entry): entry is { player: OperatorPlayerSummary; kills: number } => entry.kills !== null)
    .sort((a, b) => b.kills - a.kills);
  const topPlayers = playersWithKills.slice(0, 3);
  const maxOpKills = Math.max(0, ...playersWithKills.map((entry) => entry.kills));
  const totalOpKills = visiblePlayers.length > 0 && playersWithKills.length === visiblePlayers.length
    ? playersWithKills.reduce((sum, entry) => sum + entry.kills, 0)
    : null;
  const validHoldRates = visiblePlayers
    .filter((player) => (finiteMetric(player.rounds_observed) ?? 0) > 0)
    .map((player) => finiteMetric(player.op_hold_rate))
    .filter((rate): rate is number => rate !== null);
  const averageHoldRate = validHoldRates.length > 0
    ? validHoldRates.reduce((sum, rate) => sum + rate, 0) / validHoldRates.length
    : null;
  const maxHoldRate = Math.max(0, ...validHoldRates);

  const selectPlayer = (player: OperatorPlayerSummary) => {
    setSelectedPlayer(player);
    setGameFilter('');
    setHighlightedEventId(null);
  };

  return (
    <div className="space-y-6">
      {/* Header + Filters */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-rose-700">Player performance</p>
          <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-slate-900">
            <Crosshair className="h-5 w-5 text-[#FF4655]" />
            Operator Metrics
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Confirmed <code className="text-sky-700">weapon='operator'</code> kills and round-boundary inventory snapshots.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-48 flex-1 sm:flex-none">
            <span className="sr-only">Search players</span>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              placeholder="Search players"
              value={playerSearch}
              onChange={(e) => setPlayerSearch(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-8 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-600/20 sm:w-44"
            />
          </label>
          <div className="flex items-center gap-1.5 px-1 text-xs text-slate-500">
            <Filter className="h-3.5 w-3.5" />
            <span className="sr-only">Filters</span>
          </div>
          <select
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-600/20"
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
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-600/20"
          >
            <option value="">All Sides</option>
            <option value="defender">Defender</option>
            <option value="attacker">Attacker</option>
          </select>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-semibold uppercase tracking-wide text-slate-300">
            <OperatorRifleIcon />
            Weapon: Operator
          </span>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Operator overview">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">Players Tracked</p>
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#273140] bg-[#1C232E] text-amber-400"><PeopleIcon /></span>
          </div>
          <p className="mt-2 text-3xl font-extrabold tracking-tight tabular-nums text-slate-900">{loading ? '—' : formatCount(visiblePlayers.length)}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 sm:text-sm">Current filters</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">Confirmed Op Kills</p>
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#273140] bg-[#1C232E] text-[#FF4655]"><OperatorRifleIcon /></span>
          </div>
          <p className="mt-2 text-3xl font-extrabold tracking-tight tabular-nums text-[#FF4655]">{loading ? '—' : formatCount(totalOpKills)}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 sm:text-sm">Across the filtered player list</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">Avg Hold Rate</p>
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#273140] bg-[#1C232E] text-amber-400"><HoldRateIcon /></span>
          </div>
          <p className="mt-2 text-3xl font-extrabold tracking-tight tabular-nums text-slate-900">{loading ? '—' : formatRate(averageHoldRate)}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 sm:text-sm">Players with observed rounds and a valid rate</p>
        </div>
        <button
          type="button"
          disabled={loading || playersWithKills.length === 0}
          onClick={() => playersWithKills[0] && selectPlayer(playersWithKills[0].player)}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-rose-200 hover:bg-slate-50 disabled:cursor-default disabled:hover:border-slate-200 disabled:hover:bg-white"
        >
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">Top Op Leader</p>
            {!loading && playersWithKills[0] && (
              <Monogram
                value={playersWithKills[0].player.player_name}
                fallback={playersWithKills[0].player.player_id}
              />
            )}
          </div>
          <p className="mt-2 truncate text-lg font-extrabold tracking-tight text-slate-900">
            {loading ? '—' : playersWithKills[0]?.player.player_name ?? (playersWithKills[0]?.player.player_id || '—')}
          </p>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {!loading && playersWithKills[0]
              ? `Team ${playersWithKills[0].player.team_id ? teamNameMap.get(playersWithKills[0].player.team_id) ?? playersWithKills[0].player.team_id : 'unavailable'}`
              : '—'}
          </p>
          <p className="mt-1 text-xs font-semibold tabular-nums text-[#FF4655]">
            {!loading && playersWithKills.length > 0 ? `${formatCount(playersWithKills[0].kills)} confirmed Op kills · Open timeline` : '—'}
          </p>
        </button>
      </section>

      <section aria-label="Top players by confirmed Operator kills">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-rose-700">Leaderboard</p>
            <h3 className="text-lg font-extrabold tracking-tight text-slate-900">Top confirmed Op kills</h3>
          </div>
          <p className="text-xs text-slate-500">Ranked by confirmed Operator kills only</p>
        </div>
        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
            Loading player spotlight…
          </div>
        ) : topPlayers.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500">
            No player kill metrics are available for the current filters.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {topPlayers.map(({ player, kills }, index) => (
              <button
                key={player.player_id}
                type="button"
                onClick={() => selectPlayer(player)}
                className={`rounded-xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
                  index === 0 ? 'border-rose-500/40 ring-1 ring-rose-500/20' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Monogram value={player.player_name} fallback={player.player_id} spotlight featured={index === 0} />
                    <div className="min-w-0">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-extrabold tabular-nums ${
                      index === 0 ? 'bg-[#FF4655] text-white' : 'bg-amber-400 text-[#0D1117]'
                    }`}>#{index + 1}</span>
                    <h4 className="mt-2 truncate text-lg font-bold tracking-tight text-slate-900">
                      {player.player_name ?? player.player_id}
                    </h4>
                    <p className="truncate text-xs text-slate-500">{player.team_id ? teamNameMap.get(player.team_id) ?? player.team_id : 'Team unavailable'}</p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-2xl font-extrabold tracking-tight tabular-nums text-[#FF4655]">{formatCount(kills)}</p>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Op Kills</p>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-sm">
                  <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Hold %</p><p className="mt-1 font-bold tabular-nums text-slate-800">{formatRate(player.op_hold_rate)}</p></div>
                  <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Retention %</p><p className="mt-1 font-bold tabular-nums text-emerald-700">{formatRate(player.op_retention_rate)}</p></div>
                  <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">First Kills</p><p className="mt-1 font-bold tabular-nums text-slate-800">{formatCount(player.operator_first_kills)}</p></div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Player Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-800">Operator metrics</h3>
          <span className="text-xs text-slate-500">
            {loading ? 'Loading players…' : `${visiblePlayers.length} ${visiblePlayers.length === 1 ? 'player' : 'players'} · select a row for the round timeline`}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1240px] table-fixed text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-2.5 py-2.5 font-medium">Player</th>
                <th className="px-2.5 py-2.5 font-medium">Team</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right font-medium">Rounds</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right font-medium">Held</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right font-medium">Hold %</th>
                <th className="px-2.5 py-2.5 text-right font-medium" title="Observed pre-buy vs post-buy snapshot change">
                  Inferred Acq.
                </th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right font-medium">Retained</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right font-medium">Retention</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right font-medium">Op Kills</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right font-medium">First Kills</th>
                <th className="px-2.5 py-2.5 text-right font-medium">Avg Loadout on Op Kill</th>
                <th className="whitespace-nowrap px-2.5 py-2.5 text-right font-medium">Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={12} className="px-2.5 py-8 text-center text-slate-400">
                    Loading Operator metrics...
                  </td>
                </tr>
              ) : visiblePlayers.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-2.5 py-8 text-center text-slate-400">
                    {summary?.players.length ? 'No players match this search.' : 'No Operator records match the selected filters.'}
                  </td>
                </tr>
              ) : (
                visiblePlayers.map((p) => {
                  const isSelected = selectedPlayer?.player_id === p.player_id;
                  const holdRate = finiteMetric(p.op_hold_rate);
                  const opKills = finiteMetric(p.operator_kills);
                  return (
                    <tr
                      key={p.player_id}
                      onClick={() => selectPlayer(p)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          selectPlayer(p);
                        }
                      }}
                      tabIndex={0}
                      aria-selected={isSelected}
                      className={`cursor-pointer transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-rose-600 ${
                        isSelected ? 'bg-sky-50' : ''
                      }`}
                    >
                      <td className="px-2.5 py-2.5 font-medium text-slate-900">
                        <div className="flex min-w-48 items-center gap-2.5">
                          <Monogram value={p.player_name} fallback={p.player_id} />
                          <span className="min-w-0 truncate">
                            {p.player_name ?? p.player_id}
                            <span className="ml-1.5 text-xs font-normal text-slate-400">#{p.player_id}</span>
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-slate-600">
                        {p.team_id ? (
                          <span className="inline-flex rounded-full border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-medium text-slate-300">
                            {teamNameMap.get(p.team_id) ?? p.team_id}
                          </span>
                        ) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-slate-700">{formatCount(p.rounds_observed)}</td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums font-medium text-slate-700">
                        {formatCount(p.held_operator_post_buy)}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-slate-700">
                        <span>{formatRate(p.op_hold_rate)}</span>
                        {holdRate !== null && (
                          <div className="ml-auto mt-1 h-1 w-14 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                            <div
                              className="h-full rounded-full bg-rose-600"
                              style={{ width: `${maxHoldRate > 0 ? Math.min(100, (Math.max(0, holdRate) / maxHoldRate) * 100) : 0}%` }}
                            />
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-slate-700">
                        {formatCount(p.inferred_op_acquisitions)}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-slate-700">{formatCount(p.retained_op_end)}</td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums">
                        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">
                          {formatRate(p.op_retention_rate)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums font-bold text-slate-900">
                        <span>{formatCount(p.operator_kills)}</span>
                        {opKills !== null && (
                          <div className="ml-auto mt-1 h-1 w-14 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                            <div
                              className="h-full rounded-full bg-[#FF4655]"
                              style={{ width: `${maxOpKills > 0 ? Math.min(100, (Math.max(0, opKills) / maxOpKills) * 100) : 0}%` }}
                            />
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-slate-700">
                        {formatCount(p.operator_first_kills)}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-slate-700">
                        {finiteMetric(p.avg_loadout_on_op_kill) !== null ? `$${Math.round(finiteMetric(p.avg_loadout_on_op_kill)!)}` : '—'}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-slate-500">
                        {formatCount(p.evidence_count)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="px-1 text-xs leading-relaxed text-slate-500">
        Inferred acquisitions mark an observed change between pre-buy (<code>game-started-round</code>) and post-buy
        (<code>round-ended-freezetime</code>) inventories, not proof of personal purchase. Retention compares observed
        post-buy and end-of-round holder states.
      </p>

      {/* Player Timeline Drawer / Panel */}
      {selectedPlayer && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Round-by-Round Operator Timeline — {selectedPlayer.player_name ?? selectedPlayer.player_id}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Showing {formatCount(timeline?.total_rounds)} rounds. Click any kill badge to inspect its{' '}
                <code>event_id</code>.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Filter by game_id..."
                value={gameFilter}
                onChange={(e) => setGameFilter(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
              />
              <button
                onClick={() => setSelectedPlayer(null)}
                className="rounded-md border border-slate-300 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Close timeline"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {highlightedEventId && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <span>Selected Evidence:</span>
              <EvidenceBadge label="event_id" value={highlightedEventId} variant="sky" truncateAt={0} />
            </div>
          )}

          {timelineLoading ? (
            <div className="py-6 text-center text-sm text-slate-500">Loading timeline...</div>
          ) : !timeline || timeline.rounds.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-500">No round records found.</div>
          ) : (
            <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[1120px] text-left text-sm">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-500">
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
                <tbody className="divide-y divide-slate-100">
                  {timeline.rounds.map((r) => (
                    <tr key={`${r.game_id}-${r.round_number}`} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                        {r.game_id.slice(0, 8)}...
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-800">{r.round_number}</td>
                      <td className="px-3 py-2 capitalize text-slate-600">{r.side ?? '—'}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                        {r.pre_money !== null ? `$${r.pre_money}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                        {r.post_money !== null ? `$${r.post_money}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                        {r.post_loadout_value !== null ? `$${r.post_loadout_value}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {r.held_operator_start === null ? '—' : r.held_operator_start ? 'Yes' : 'No'}
                      </td>
                      <td className="px-3 py-2 text-center font-medium text-slate-700">
                        {r.held_operator_post_buy === null ? '—' : r.held_operator_post_buy ? 'Op' : 'No'}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {r.held_operator_end === null ? '—' : r.held_operator_end ? 'Op' : 'No'}
                      </td>
                      <td className="px-3 py-2 text-center text-slate-700">
                        {r.inferred_op_acquisition === null ? '—' : r.inferred_op_acquisition ? 'Yes' : 'No'}
                      </td>
                      <td className="px-3 py-2 text-center text-slate-600">
                        {r.holder_state_changed === null ? '—' : r.holder_state_changed ? 'Changed' : 'Same'}
                      </td>
                      <td className="px-3 py-2">
                        {r.operator_kills.length === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {r.operator_kills.map((k) => (
                              <button
                                key={k.event_id}
                                onClick={() => setHighlightedEventId(k.event_id)}
                                className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] text-sky-800 hover:bg-sky-100"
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

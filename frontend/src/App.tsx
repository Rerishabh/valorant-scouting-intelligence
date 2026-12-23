import { useEffect, useMemo, useState } from 'react';
import { api } from './api';
import { OperatorProfilerView } from './components/OperatorProfilerView';
import { ScoutingBriefView } from './components/ScoutingBriefView';
import { UtilityMapView } from './components/UtilityMapView';
import type { HealthResponse, MatchItem } from './types';

type Tab = 'operator' | 'utility' | 'scouting';

function TacticalMark() {
  return (
    <svg viewBox="0 0 36 36" fill="none" aria-hidden="true" className="h-9 w-9 shrink-0 text-[#FF4655]">
      <path d="M3 5h9l6 15 6-15h9L18 33 3 5Z" fill="currentColor" />
      <path d="M11.5 11h3l3.5 9 3.5-9h3L18 27l-6.5-16Z" fill="#0D1117" />
      <path d="M18 3v4m0 22v4M3 18h4m22 0h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
    </svg>
  );
}

function OperatorsIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-[18px] w-[18px]">
      <circle cx="10" cy="10" r="6.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 1.5v4m0 9v4m-8.5-8.5h4m9 0h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="10" cy="10" r="1.5" fill="currentColor" />
    </svg>
  );
}

function UtilityIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-[18px] w-[18px]">
      <circle cx="4" cy="14" r="2" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="14.5" cy="5" r="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="m5.5 12.5 7.3-6.1m.6 1.3 1.8 7m-2.8 0h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function BriefIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-[18px] w-[18px]">
      <path d="M5 2.5h7l3 3v12H5v-15Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M12 2.8v3h3m-7 4h4m-4 3h4m-4 3 1.3 1.3L12 14.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function App() {
  const [tab, setTab] = useState<Tab>('operator');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [totalMatches, setTotalMatches] = useState<number | null>(null);

  useEffect(() => {
    api.getHealth().then(setHealth).catch(() => setHealth({ status: 'unreachable', database_available: false }));
    api
      .getMatches()
      .then((res) => {
        setMatches(res.matches);
        setTotalMatches(res.total_matches);
      })
      .catch(() => {
        setMatches([]);
        setTotalMatches(null);
      });
  }, []);

  const teams = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of matches) {
      if (m.team_a_id) map.set(m.team_a_id, m.team_a_name ?? m.team_a_id);
      if (m.team_b_id) map.set(m.team_b_id, m.team_b_name ?? m.team_b_id);
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [matches]);

  const apiOk = health?.status === 'ok' && health.database_available === true;
  const apiLabel = health === null
    ? 'API CHECKING'
    : apiOk
      ? 'API OK'
      : health.status === 'unreachable'
        ? 'API OFFLINE'
        : 'API DEGRADED';

  return (
    <div className="app-shell min-h-screen w-full min-w-0 bg-[#0D1117] text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-[#151B23]/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col items-stretch gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <TacticalMark />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h1 className="text-xl font-extrabold tracking-tight text-slate-100 sm:text-2xl">VALORANT SCOUTING</h1>
                <span className="text-xs font-semibold tracking-[0.1em] text-slate-300/90 sm:text-sm">// PRO INTELLIGENCE</span>
              </div>
              <p className="text-xs font-medium leading-tight tracking-wide text-slate-300/90 sm:text-sm">
                GRID Match Telemetry · Operator &amp; Utility Analytics
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 self-end sm:self-auto">
            <div
              className="inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-900/60 px-3 py-1.5 text-xs font-semibold text-slate-300"
              aria-label={`${totalMatches ?? 'Unavailable'} matches`}
            >
              <span className={`h-2 w-2 rounded-full ${apiOk ? 'bg-emerald-500' : 'bg-slate-500'}`} aria-hidden="true" />
              <span className="tabular-nums">{totalMatches?.toLocaleString() ?? '—'} Matches</span>
            </div>
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 font-mono text-[10px] font-semibold tracking-wide ${
                apiOk ? 'border-emerald-800 bg-emerald-950/50 text-emerald-400' : 'border-slate-700 bg-slate-900/60 text-slate-400'
              }`}
              aria-label={apiLabel}
              role="status"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${apiOk ? 'bg-emerald-500' : 'bg-slate-500'}`} aria-hidden="true" />
              {apiLabel}
            </div>
          </div>
        </div>

        <nav className="mx-auto flex max-w-7xl flex-wrap gap-1 px-4 sm:px-6" aria-label="Main navigation">
          <button
            onClick={() => setTab('operator')}
            aria-current={tab === 'operator' ? 'page' : undefined}
            className={`flex items-center gap-1 whitespace-nowrap border-b-2 px-2 py-3 text-sm font-semibold transition-colors sm:gap-2 sm:px-4 ${
              tab === 'operator'
                ? 'border-[#FF4655] text-[#FF4655]'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            <OperatorsIcon />
            Operators
          </button>
          <button
            onClick={() => setTab('utility')}
            aria-current={tab === 'utility' ? 'page' : undefined}
            className={`flex items-center gap-1 whitespace-nowrap border-b-2 px-2 py-3 text-sm font-semibold transition-colors sm:gap-2 sm:px-4 ${
              tab === 'utility'
                ? 'border-[#FF4655] text-[#FF4655]'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            <UtilityIcon />
            Utility Map
          </button>
          <button
            onClick={() => setTab('scouting')}
            aria-current={tab === 'scouting' ? 'page' : undefined}
            className={`flex items-center gap-1 whitespace-nowrap border-b-2 px-2 py-3 text-sm font-semibold transition-colors sm:gap-2 sm:px-4 ${
              tab === 'scouting'
                ? 'border-[#FF4655] text-[#FF4655]'
                : 'border-transparent text-slate-400 hover:text-slate-100'
            }`}
          >
            <BriefIcon />
            Scouting Brief
          </button>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-[1440px] min-w-0 px-4 py-8 sm:px-6">
        {tab === 'operator' && <OperatorProfilerView teams={teams} />}
        {tab === 'utility' && <UtilityMapView />}
        {tab === 'scouting' && <ScoutingBriefView />}
      </main>
    </div>
  );
}

export default App;

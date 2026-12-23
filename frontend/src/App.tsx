import { useEffect, useMemo, useState } from 'react';
import { Activity, Compass, Crosshair, FileCheck2 } from 'lucide-react';
import { api } from './api';
import { OperatorProfilerView } from './components/OperatorProfilerView';
import { ScoutingBriefView } from './components/ScoutingBriefView';
import { UtilityMapView } from './components/UtilityMapView';
import type { HealthResponse, MatchItem } from './types';

type Tab = 'operator' | 'utility' | 'scouting';

export function App() {
  const [tab, setTab] = useState<Tab>('operator');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [matches, setMatches] = useState<MatchItem[]>([]);

  useEffect(() => {
    api.getHealth().then(setHealth).catch(() => setHealth({ status: 'unreachable', database_available: false }));
    api.getMatches().then((res) => setMatches(res.matches)).catch(() => setMatches([]));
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

  const dbOk = health?.database_available === true;

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-[#0b101b]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/40 bg-sky-500/15 text-sky-400 font-bold">
              C9
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-wide text-white sm:text-base">
                VALORANT Tactical Intelligence Suite
              </h1>
              <p className="text-[11px] text-slate-400">
                Cloud9 × JetBrains · Deterministic GRID Analytics ({matches.length} games loaded)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-slate-800 bg-[#090d16] px-3 py-1 text-xs">
            <Activity className={`h-3.5 w-3.5 ${dbOk ? 'text-emerald-400' : 'text-rose-400'}`} />
            <span className="text-slate-300">
              API / DuckDB: <strong className={dbOk ? 'text-emerald-300' : 'text-rose-300'}>{health?.status ?? 'checking...'}</strong>
            </span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-7xl gap-1 px-4 sm:px-6">
          <button
            onClick={() => setTab('operator')}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors ${
              tab === 'operator'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            Operator Profiler
          </button>
          <button
            onClick={() => setTab('utility')}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors ${
              tab === 'utility'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            Utility Intelligence & Map
          </button>
          <button
            onClick={() => setTab('scouting')}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-medium transition-colors ${
              tab === 'scouting'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileCheck2 className="h-3.5 w-3.5" />
            Evidence-Backed Scouting Brief
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {tab === 'operator' && <OperatorProfilerView teams={teams} />}
        {tab === 'utility' && <UtilityMapView />}
        {tab === 'scouting' && <ScoutingBriefView />}
      </main>
    </div>
  );
}

export default App;

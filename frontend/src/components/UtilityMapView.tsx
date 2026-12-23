import { useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Info, RotateCcw, Sparkles, ZoomIn, ZoomOut } from 'lucide-react';
import { api } from '../api';
import type { UtilityCluster, UtilityHeatmapResponse, UtilitySummaryResponse } from '../types';
import { EvidenceBadge } from './EvidenceBadge';

export function UtilityMapView() {
  const [playerId, setPlayerId] = useState<string>('');
  const [ability, setAbility] = useState<string>('');
  const [limit, setLimit] = useState<number>(500);
  const initializedDefault = useRef(false);

  const [summary, setSummary] = useState<UtilitySummaryResponse | null>(null);
  const [heatmap, setHeatmap] = useState<UtilityHeatmapResponse | null>(null);
  const [selectedCluster, setSelectedCluster] = useState<UtilityCluster | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Zoom & pan state in SVG coordinate space (0..svgSize)
  const svgSize = 560;
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStart = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setSelectedCluster(null);
    Promise.all([
      api.getUtilitySummary(playerId || undefined, ability || undefined),
      api.getUtilityHeatmap(playerId || undefined, ability || undefined, limit),
    ])
      .then(([sumRes, hmRes]) => {
        if (!active) return;
        // Apply a sensible default player+ability on initial load for map readability
        if (!initializedDefault.current && playerId === '' && ability === '' && sumRes.items.length > 0) {
          initializedDefault.current = true;
          const top = sumRes.items[0];
          if (top.player_id && top.ability) {
            setPlayerId(top.player_id);
            setAbility(top.ability);
            return;
          }
        }
        initializedDefault.current = true;
        setSummary(sumRes);
        setHeatmap(hmRes);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load utility analytics');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [playerId, ability, limit]);

  // Reset zoom/pan when data changes
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [playerId, ability]);

  const uniquePlayers = useMemo(() => {
    if (!summary) return [];
    return Array.from(new Set(summary.items.map((i) => i.player_id).filter((x): x is string => Boolean(x)))).sort();
  }, [summary]);

  const uniqueAbilities = useMemo(() => {
    if (!summary) return [];
    return Array.from(new Set(summary.items.map((i) => i.ability).filter((x): x is string => Boolean(x)))).sort();
  }, [summary]);

  // Compute base SVG coordinate transform from observed points
  const bounds = useMemo(() => {
    const pts = heatmap?.points ?? [];
    if (pts.length === 0) {
      return { minX: -5000, maxX: 5000, minY: -5000, maxY: 5000 };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      if (p.pos_x < minX) minX = p.pos_x;
      if (p.pos_x > maxX) maxX = p.pos_x;
      if (p.pos_y < minY) minY = p.pos_y;
      if (p.pos_y > maxY) maxY = p.pos_y;
    }
    const padX = Math.max((maxX - minX) * 0.1, 500);
    const padY = Math.max((maxY - minY) * 0.1, 500);
    return { minX: minX - padX, maxX: maxX + padX, minY: minY - padY, maxY: maxY + padY };
  }, [heatmap]);

  const toSvgX = (x: number) => ((x - bounds.minX) / (bounds.maxX - bounds.minX)) * svgSize;
  const toSvgY = (y: number) => svgSize - ((y - bounds.minY) / (bounds.maxY - bounds.minY)) * svgSize;

  const viewBoxSize = svgSize / zoom;
  const vbX = Math.max(-svgSize * 0.5, Math.min(svgSize * 1.5 - viewBoxSize, (svgSize - viewBoxSize) / 2 - pan.x));
  const vbY = Math.max(-svgSize * 0.5, Math.min(svgSize * 1.5 - viewBoxSize, (svgSize - viewBoxSize) / 2 - pan.y));

  return (
    <div className="space-y-6">
      {/* Header + Filters */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-[#0f1624] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Compass className="h-5 w-5 text-sky-400" />
            Utility Intelligence & Spatial Map
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Filtered to <code>quality='ok'</code> ability casts with interpolated 3D position and aim vectors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            list="util-players"
            placeholder="Filter player_id..."
            value={playerId}
            onChange={(e) => setPlayerId(e.target.value)}
            className="w-36 rounded-lg border border-slate-700 bg-[#090d16] px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
          <datalist id="util-players">
            {uniquePlayers.map((pid) => (
              <option key={pid} value={pid} />
            ))}
          </datalist>

          <input
            type="text"
            list="util-abilities"
            placeholder="Filter ability..."
            value={ability}
            onChange={(e) => setAbility(e.target.value)}
            className="w-36 rounded-lg border border-slate-700 bg-[#090d16] px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
          />
          <datalist id="util-abilities">
            {uniqueAbilities.map((ab) => (
              <option key={ab} value={ab} />
            ))}
          </datalist>

          <select
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            className="rounded-lg border border-slate-700 bg-[#090d16] px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
          >
            <option value={100}>Limit: 100</option>
            <option value={250}>Limit: 250</option>
            <option value={500}>Limit: 500</option>
            <option value={1000}>Limit: 1000</option>
          </select>

          {(playerId !== '' || ability !== '') && (
            <button
              type="button"
              onClick={() => {
                setPlayerId('');
                setAbility('');
              }}
              className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              Show All
            </button>
          )}
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg border border-sky-500/20 bg-sky-500/5 px-4 py-2.5 text-xs text-sky-200/90">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
        <span>
          Spatial clusters represent <strong>recurring observed cast locations</strong> grouped by 2D proximity, not inferred tactical intent. Click any amber cluster centroid to inspect its normalized aim vector and contributing <code>grid_event_id</code>s.
        </span>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* 2D Spatial Scatter Map */}
        <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-4 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              Observed Casts: <strong className="text-white">{heatmap?.point_count ?? 0}</strong> | Clusters:{' '}
              <strong className="text-amber-300">{heatmap?.cluster_count ?? 0}</strong>
            </span>

            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-3 sm:flex mr-2">
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-full bg-sky-400" /> Cast + Aim
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-full border border-amber-300 bg-amber-400/30" /> Cluster
                </span>
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(4, +(z + 0.5).toFixed(1)))}
                title="Zoom in"
                aria-label="Zoom in"
                className="rounded border border-slate-700 bg-[#090d16] p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, +(z - 0.5).toFixed(1)))}
                title="Zoom out"
                aria-label="Zoom out"
                className="rounded border border-slate-700 bg-[#090d16] p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                title="Reset zoom and pan"
                aria-label="Reset zoom and pan"
                className="rounded border border-slate-700 bg-[#090d16] px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white inline-flex items-center gap-1"
              >
                <RotateCcw className="h-3 w-3" />
                {zoom.toFixed(1)}x
              </button>
            </div>
          </div>

          <div className="flex justify-center overflow-hidden rounded-lg border border-slate-800 bg-[#070b12]">
            {loading ? (
              <div className="flex h-[560px] items-center justify-center text-xs text-slate-400">
                Loading spatial cast map...
              </div>
            ) : !heatmap || heatmap.points.length === 0 ? (
              <div className="flex h-[560px] items-center justify-center text-xs text-slate-400">
                No spatial cast points match the current filters.
              </div>
            ) : (
              <svg
                viewBox={`${vbX} ${vbY} ${viewBoxSize} ${viewBoxSize}`}
                className="h-[560px] w-full max-w-[560px] cursor-grab active:cursor-grabbing select-none"
                onPointerDown={(e) => {
                  dragStart.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
                }}
                onPointerMove={(e) => {
                  if (!dragStart.current) return;
                  const dx = (e.clientX - dragStart.current.x) / zoom;
                  const dy = (e.clientY - dragStart.current.y) / zoom;
                  setPan({ x: dragStart.current.panX + dx, y: dragStart.current.panY + dy });
                }}
                onPointerUp={() => {
                  dragStart.current = null;
                }}
                onPointerLeave={() => {
                  dragStart.current = null;
                }}
              >
                {/* Grid lines */}
                {[0.25, 0.5, 0.75].map((frac) => (
                  <g key={frac}>
                    <line
                      x1={svgSize * frac}
                      y1={0}
                      x2={svgSize * frac}
                      y2={svgSize}
                      stroke="#1e293b"
                      strokeDasharray="3 3"
                    />
                    <line
                      x1={0}
                      y1={svgSize * frac}
                      x2={svgSize}
                      y2={svgSize * frac}
                      stroke="#1e293b"
                      strokeDasharray="3 3"
                    />
                  </g>
                ))}

                {/* Individual cast points & directional aim vectors */}
                {heatmap.points.map((pt) => {
                  const cx = toSvgX(pt.pos_x);
                  const cy = toSvgY(pt.pos_y);
                  const hasView = pt.view_x !== null && pt.view_y !== null;
                  return (
                    <g key={pt.grid_event_id}>
                      {hasView && (
                        <line
                          x1={cx}
                          y1={cy}
                          x2={cx + (pt.view_x ?? 0) * (12 / Math.sqrt(zoom))}
                          y2={cy - (pt.view_y ?? 0) * (12 / Math.sqrt(zoom))}
                          stroke="#38bdf8"
                          strokeOpacity={0.55}
                          strokeWidth={1.1 / Math.sqrt(zoom)}
                        />
                      )}
                      <circle cx={cx} cy={cy} r={2.4 / Math.sqrt(zoom)} fill="#38bdf8" fillOpacity={0.8}>
                        <title>{`${pt.ability} | player ${pt.player_id} | ${pt.grid_event_id}`}</title>
                      </circle>
                    </g>
                  );
                })}

                {/* Spatial Cluster Centroids (compact proportional radius to minimize overlap) */}
                {heatmap.clusters.map((cl, idx) => {
                  const cx = toSvgX(cl.centroid_x);
                  const cy = toSvgY(cl.centroid_y);
                  const radius = Math.min(18, 4.5 + Math.sqrt(cl.cast_count) * 2.1) / Math.sqrt(zoom);
                  const isSelected =
                    selectedCluster?.centroid_x === cl.centroid_x &&
                    selectedCluster?.centroid_y === cl.centroid_y;
                  return (
                    <g
                      key={`${cl.centroid_x}-${cl.centroid_y}-${idx}`}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedCluster(cl);
                      }}
                    >
                      <circle
                        cx={cx}
                        cy={cy}
                        r={radius}
                        fill="#f59e0b"
                        fillOpacity={isSelected ? 0.45 : 0.18}
                        stroke={isSelected ? '#ffffff' : '#fbbf24'}
                        strokeWidth={(isSelected ? 2 : 1.25) / Math.sqrt(zoom)}
                      />
                      {cl.mean_view_x !== null && cl.mean_view_y !== null && (
                        <line
                          x1={cx}
                          y1={cy}
                          x2={cx + cl.mean_view_x * (radius + 10 / Math.sqrt(zoom))}
                          y2={cy - cl.mean_view_y * (radius + 10 / Math.sqrt(zoom))}
                          stroke="#fbbf24"
                          strokeWidth={1.6 / Math.sqrt(zoom)}
                        />
                      )}
                      <text
                        x={cx}
                        y={cy + 3 / Math.sqrt(zoom)}
                        textAnchor="middle"
                        fontSize={9 / Math.sqrt(zoom)}
                        fontWeight={700}
                        fill="#fef3c7"
                      >
                        {cl.cast_count}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>
        </div>

        {/* Cluster Inspector + Summary Table */}
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-4">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-white">
              <Sparkles className="h-4 w-4 text-amber-400" />
              Cluster Evidence Inspector
            </h3>
            {!selectedCluster ? (
              <p className="text-xs text-slate-400">
                Click any numbered amber cluster on the map to inspect its centroid, normalized mean aim vector, and copy contributing <code>grid_event_id</code>s.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#090d16] p-2.5">
                  <div>
                    <span className="text-slate-400">Centroid:</span>{' '}
                    <span className="font-mono text-white">
                      ({selectedCluster.centroid_x}, {selectedCluster.centroid_y})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Cast Count:</span>{' '}
                    <span className="font-semibold text-amber-300">{selectedCluster.cast_count}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-400">Normalized Mean Aim:</span>{' '}
                    <span className="font-mono text-sky-300">
                      {selectedCluster.mean_view_x !== null
                        ? `(${selectedCluster.mean_view_x}, ${selectedCluster.mean_view_y}, ${selectedCluster.mean_view_z})`
                        : 'N/A'}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-[11px] font-medium text-slate-400">
                    Contributing <code>grid_event_id</code>s ({selectedCluster.grid_event_ids.length}) — click to copy:
                  </div>
                  <div className="flex max-h-36 flex-wrap gap-1 overflow-y-auto rounded border border-slate-800 bg-[#090d16] p-2">
                    {selectedCluster.grid_event_ids.map((id) => (
                      <EvidenceBadge key={id} label="" value={id} variant="amber" truncateAt={14} />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-4">
            <h3 className="mb-2 text-sm font-semibold text-white">
              Ability Usage Summary ({summary?.total_casts ?? 0} casts)
            </h3>
            <div className="max-h-72 overflow-x-auto overflow-y-auto pr-1">
              <table className="w-full min-w-[260px] text-left text-xs">
                <thead className="sticky top-0 bg-[#0f1624] border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="px-2 py-1.5 font-medium">Ability</th>
                    <th className="px-2 py-1.5 font-medium">Player</th>
                    <th className="px-2 py-1.5 text-right font-medium">Uses</th>
                    <th className="px-2 pr-3 py-1.5 text-right font-medium whitespace-nowrap">Avg Chg</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(summary?.items ?? []).slice(0, 25).map((it, i) => (
                    <tr
                      key={`${it.ability}-${it.player_id}-${i}`}
                      onClick={() => {
                        if (it.player_id) setPlayerId(it.player_id);
                        if (it.ability) setAbility(it.ability);
                      }}
                      className="cursor-pointer hover:bg-sky-500/10"
                    >
                      <td className="px-2 py-1.5 font-medium text-sky-300">{it.ability ?? '—'}</td>
                      <td className="px-2 py-1.5 text-slate-300">{it.player_id ?? '—'}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-white">{it.usage_count}</td>
                      <td className="px-2 pr-3 py-1.5 text-right tabular-nums text-slate-400 whitespace-nowrap">
                        {it.avg_charges_consumed !== null ? it.avg_charges_consumed.toFixed(2) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

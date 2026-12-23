import { useEffect, useMemo, useRef, useState } from 'react';
import { Compass, RotateCcw, Sparkles, ZoomIn, ZoomOut } from 'lucide-react';
import { api } from '../api';
import type { UtilityCluster, UtilityHeatmapResponse, UtilitySummaryResponse } from '../types';
import { EvidenceBadge } from './EvidenceBadge';

function formatCount(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '—';
}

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
    <div className="w-full min-w-0 space-y-6">
      {/* Header + Filters */}
      <div className="flex min-w-0 flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">Ability patterns</p>
          <h2 className="flex items-center gap-2 text-xl font-semibold text-slate-900">
            <Compass className="h-5 w-5 text-sky-600" />
            Utility Map
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Filtered to <code>quality='ok'</code> ability casts with interpolated position and aim vectors.
          </p>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <input
            type="text"
            list="util-players"
            placeholder="Filter player_id..."
            value={playerId}
            onChange={(e) => setPlayerId(e.target.value)}
            className="w-36 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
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
            className="w-36 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-700 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
          />
          <datalist id="util-abilities">
            {uniqueAbilities.map((ab) => (
              <option key={ab} value={ab} />
            ))}
          </datalist>

          <select
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-700 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20"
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
              className="rounded-md border border-slate-300 px-2.5 py-2 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900"
            >
              Show All
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-3">
        {/* 2D Spatial Scatter Map */}
        <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
            <span>
              Observed casts: <strong className="text-slate-900 tabular-nums">{formatCount(heatmap?.point_count)}</strong> · Clusters:{' '}
              <strong className="text-amber-700 tabular-nums">{formatCount(heatmap?.cluster_count)}</strong>
            </span>

            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-3 sm:flex mr-2">
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2 w-2 rounded-full bg-[#38BDF8]" /> Cast + Aim
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-full border border-amber-500 bg-amber-400" /> Cluster
                </span>
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(4, +(z + 0.5).toFixed(1)))}
                title="Zoom in"
                aria-label="Zoom in"
                className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, +(z - 0.5).toFixed(1)))}
                title="Zoom out"
                aria-label="Zoom out"
                className="rounded-md border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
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
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <RotateCcw className="h-3 w-3" />
                {zoom.toFixed(1)}x
              </button>
            </div>
          </div>

          <p className="mb-3 text-sm leading-relaxed text-slate-500">
            <span className="font-semibold text-slate-700">2D coordinate-space plot · quality=&apos;ok&apos; casts · Not a calibrated game-map overlay</span>{' '}
            Clusters are recurring coordinate-space cast locations only; they do not establish site executes, defensive anchors, or recommended placements.
          </p>

          <div className="flex min-w-0 justify-center overflow-hidden rounded-lg border border-[#273140] bg-[#0B0F14]">
            {loading ? (
              <div className="flex aspect-square min-h-[300px] w-full max-w-[560px] items-center justify-center text-sm text-slate-300">
                Loading spatial cast map...
              </div>
            ) : !heatmap || heatmap.points.length === 0 ? (
              <div className="flex aspect-square min-h-[300px] w-full max-w-[560px] items-center justify-center px-6 text-center text-sm text-slate-300">
                No spatial cast points match the current filters.
              </div>
            ) : (
              <svg
                viewBox={`${vbX} ${vbY} ${viewBoxSize} ${viewBoxSize}`}
                aria-label="2D coordinate-space plot of utility casts and aim vectors"
                role="group"
                className="aspect-square h-auto min-w-0 w-full max-w-[560px] touch-none cursor-grab select-none active:cursor-grabbing"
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
                      stroke="#1E293B"
                      strokeDasharray="3 3"
                    />
                    <line
                      x1={0}
                      y1={svgSize * frac}
                      x2={svgSize}
                      y2={svgSize * frac}
                      stroke="#1E293B"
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
                          stroke="#38BDF8"
                          strokeOpacity={0.55}
                          strokeWidth={1.1 / Math.sqrt(zoom)}
                        />
                      )}
                      <circle cx={cx} cy={cy} r={2.2 / Math.sqrt(zoom)} fill="#38BDF8" fillOpacity={0.9}>
                        <title>{`${pt.ability} | player ${pt.player_id} | ${pt.grid_event_id}`}</title>
                      </circle>
                    </g>
                  );
                })}

                {/* Spatial Cluster Centroids (compact proportional radius to minimize overlap) */}
                {heatmap.clusters.map((cl, idx) => {
                  const cx = toSvgX(cl.centroid_x);
                  const cy = toSvgY(cl.centroid_y);
                  const radius = Math.min(13, 3.5 + Math.sqrt(cl.cast_count) * 1.5) / Math.sqrt(zoom);
                  const isSelected =
                    selectedCluster?.centroid_x === cl.centroid_x &&
                    selectedCluster?.centroid_y === cl.centroid_y;
                  return (
                    <g
                      key={`${cl.centroid_x}-${cl.centroid_y}-${idx}`}
                      className="cursor-pointer"
                      role="button"
                      tabIndex={0}
                      aria-label={`Select cluster with ${cl.cast_count} casts`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedCluster(cl);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedCluster(cl);
                        }
                      }}
                    >
                      <circle
                        cx={cx}
                        cy={cy}
                        r={radius}
                        fill="#F59E0B"
                        fillOpacity={isSelected ? 0.95 : 0.86}
                        stroke={isSelected ? '#FF4655' : '#F59E0B'}
                        strokeWidth={(isSelected ? 2 : 1.25) / Math.sqrt(zoom)}
                      />
                      {cl.mean_view_x !== null && cl.mean_view_y !== null && (
                        <line
                          x1={cx}
                          y1={cy}
                          x2={cx + cl.mean_view_x * (radius + 10 / Math.sqrt(zoom))}
                          y2={cy - cl.mean_view_y * (radius + 10 / Math.sqrt(zoom))}
                          stroke="#F59E0B"
                          strokeWidth={1.6 / Math.sqrt(zoom)}
                        />
                      )}
                      <text
                        x={cx}
                        y={cy + 3 / Math.sqrt(zoom)}
                        textAnchor="middle"
                        fontSize={9 / Math.sqrt(zoom)}
                        fontWeight={700}
                        fill="#0B0F14"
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
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Sparkles className="h-4 w-4 text-amber-700" />
              Cluster Evidence Inspector
            </h3>
            {!selectedCluster ? (
              <p className="rounded-md bg-slate-50 p-3 text-sm leading-relaxed text-slate-500">
                Click any numbered amber cluster on the map to inspect its centroid, normalized mean aim vector, and copy contributing <code>grid_event_id</code>s.
              </p>
            ) : (
              <div className="space-y-2 text-sm">
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                  <div>
                    <span className="text-slate-400">Centroid:</span>{' '}
                    <span className="font-mono text-slate-900">
                      ({selectedCluster.centroid_x}, {selectedCluster.centroid_y})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Cast Count:</span>{' '}
                    <span className="font-semibold tabular-nums text-amber-700">{formatCount(selectedCluster.cast_count)}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-400">Normalized Mean Aim:</span>{' '}
                    <span className="font-mono text-sky-800">
                      {selectedCluster.mean_view_x !== null
                        ? `(${selectedCluster.mean_view_x}, ${selectedCluster.mean_view_y}, ${selectedCluster.mean_view_z})`
                        : 'N/A'}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-slate-500">
                    Contributing <code>grid_event_id</code>s ({selectedCluster.grid_event_ids.length}) — click to copy:
                  </div>
                  <div className="flex max-h-36 flex-wrap gap-1 overflow-y-auto rounded border border-slate-200 bg-white p-2">
                    {selectedCluster.grid_event_ids.map((id) => (
                      <EvidenceBadge key={id} label="" value={id} variant="amber" truncateAt={14} />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="mb-2 text-sm font-semibold text-slate-900">
              Ability Usage Summary ({formatCount(summary?.total_casts)} casts)
            </h3>
            <div className="max-h-72 overflow-x-auto overflow-y-auto pr-1">
              <table className="w-full min-w-[260px] text-left text-sm">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-2 py-2 font-medium">Ability</th>
                    <th className="px-2 py-2 font-medium">Player</th>
                    <th className="px-2 py-2 text-right font-medium">Uses</th>
                    <th className="px-2 pr-3 py-2 text-right font-medium whitespace-nowrap">Avg Chg</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(summary?.items ?? []).slice(0, 25).map((it, i) => (
                    <tr
                      key={`${it.ability}-${it.player_id}-${i}`}
                      onClick={() => {
                        if (it.player_id) setPlayerId(it.player_id);
                        if (it.ability) setAbility(it.ability);
                      }}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="px-2 py-2 font-medium text-slate-800">{it.ability ?? '—'}</td>
                      <td className="px-2 py-2 text-slate-600">{it.player_id ?? '—'}</td>
                      <td className="px-2 py-2 text-right tabular-nums text-slate-800">{it.usage_count}</td>
                      <td className="px-2 pr-3 py-2 text-right tabular-nums whitespace-nowrap text-slate-500">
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

import { useMemo, useRef, useState } from 'react';
import { MapPin, Lock, Star, Wrench, X } from 'lucide-react';
import { stations, metroLines, getStationById, getLineById } from '@/data/metroNetwork';
import {
  useMetroStore,
  getSeverityColor,
  evaluateWorkOrderImpact,
} from '@/store/metroStore';
import type { Station, WorkOrder } from '@/types/metro';
import { cn } from '@/lib/utils';

type StationSelectionMode = 'start' | 'end' | 'block' | 'workorder' | null;

export default function MetroMap() {
  const {
    startStationId,
    endStationId,
    blockedStations,
    workOrders,
    highlightedRoute,
    setStartStation,
    setEndStation,
    toggleBlockedStation,
    addWorkOrder,
  } = useMetroStore();

  const [selectionMode, setSelectionMode] = useState<StationSelectionMode>(null);
  const [hoveredStation, setHoveredStation] = useState<string | null>(null);
  const [pendingWoStation, setPendingWoStation] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const activeWos = useMemo(() => {
    const now = Date.now();
    return workOrders.filter((wo) => {
      if (wo.status !== 'active' && wo.status !== 'scheduled') return false;
      const start = new Date(wo.startTime).getTime();
      const end = new Date(wo.endTime).getTime();
      return now >= start && now <= end;
    });
  }, [workOrders]);

  const impact = useMemo(() => evaluateWorkOrderImpact(workOrders), [workOrders]);
  const woBlockedSet = useMemo(() => new Set(impact.blockedStations), [impact]);

  const woStationMap = useMemo(() => {
    const map = new Map<string, WorkOrder[]>();
    for (const wo of activeWos) {
      if (wo.scope === 'station' && wo.stationId) {
        const arr = map.get(wo.stationId) ?? [];
        arr.push(wo);
        map.set(wo.stationId, arr);
      } else if (wo.scope === 'line' && wo.lineId) {
        const line = getLineById(wo.lineId);
        if (line) {
          for (const sid of line.stations) {
            const arr = map.get(sid) ?? [];
            arr.push(wo);
            map.set(sid, arr);
          }
        }
      } else if (wo.scope === 'segment' && wo.lineId && wo.fromStationId && wo.toStationId) {
        const line = getLineById(wo.lineId);
        if (line) {
          const fromIdx = line.stations.indexOf(wo.fromStationId);
          const toIdx = line.stations.indexOf(wo.toStationId);
          if (fromIdx !== -1 && toIdx !== -1) {
            const minIdx = Math.min(fromIdx, toIdx);
            const maxIdx = Math.max(fromIdx, toIdx);
            for (let i = minIdx; i <= maxIdx; i++) {
              const arr = map.get(line.stations[i]) ?? [];
              arr.push(wo);
              map.set(line.stations[i], arr);
            }
          }
        }
      }
    }
    return map;
  }, [activeWos]);

  const woLineSegments = useMemo(() => {
    const result: { x1: number; y1: number; x2: number; y2: number; color: string; opacity: number; isBlocked: boolean }[] = [];
    const blockedEdgeKey = new Set(
      impact.blockedEdges.map((e) => `${e.from}:${e.to}:${e.line}`),
    );
    for (const wo of activeWos) {
      const color = getSeverityColor(wo.severity);
      const opacity = wo.severity === 'critical' ? 0.8 : wo.severity === 'high' ? 0.6 : wo.severity === 'medium' ? 0.45 : 0.3;
      if (wo.scope === 'line' && wo.lineId) {
        const line = getLineById(wo.lineId);
        if (line) {
          for (let i = 0; i < line.stations.length - 1; i++) {
            const s1 = getStationById(line.stations[i]);
            const s2 = getStationById(line.stations[i + 1]);
            if (s1 && s2) {
              const isBlk = blockedEdgeKey.has(`${s1.id}:${s2.id}:${line.id}`) || blockedEdgeKey.has(`${s2.id}:${s1.id}:${line.id}`);
              result.push({ x1: s1.x, y1: s1.y, x2: s2.x, y2: s2.y, color: isBlk ? '#ef4444' : color, opacity: isBlk ? 0.85 : opacity, isBlocked: isBlk });
            }
          }
        }
      } else if (wo.scope === 'segment' && wo.lineId && wo.fromStationId && wo.toStationId) {
        const line = getLineById(wo.lineId);
        if (line) {
          const fromIdx = line.stations.indexOf(wo.fromStationId);
          const toIdx = line.stations.indexOf(wo.toStationId);
          if (fromIdx !== -1 && toIdx !== -1) {
            const minIdx = Math.min(fromIdx, toIdx);
            const maxIdx = Math.max(fromIdx, toIdx);
            for (let i = minIdx; i < maxIdx; i++) {
              const s1 = getStationById(line.stations[i]);
              const s2 = getStationById(line.stations[i + 1]);
              if (s1 && s2) {
                const isBlk = blockedEdgeKey.has(`${s1.id}:${s2.id}:${line.id}`) || blockedEdgeKey.has(`${s2.id}:${s1.id}:${line.id}`);
                result.push({ x1: s1.x, y1: s1.y, x2: s2.x, y2: s2.y, color: isBlk ? '#ef4444' : color, opacity: isBlk ? 0.85 : opacity, isBlocked: isBlk });
              }
            }
          }
        }
      }
    }
    return result;
  }, [activeWos, impact.blockedEdges]);

  const pathStationIds = useMemo(() => {
    if (!highlightedRoute) return new Set<string>();
    const ids = new Set<string>();
    for (const segment of highlightedRoute.segments) {
      const line = getLineById(segment.line);
      if (!line) continue;
      const startIdx = line.stations.indexOf(segment.fromStation);
      const endIdx = line.stations.indexOf(segment.toStation);
      if (startIdx === -1 || endIdx === -1) continue;
      const minIdx = Math.min(startIdx, endIdx);
      const maxIdx = Math.max(startIdx, endIdx);
      for (let i = minIdx; i <= maxIdx; i++) {
        ids.add(line.stations[i]);
      }
    }
    for (const transfer of highlightedRoute.transfers) {
      ids.add(transfer.station);
    }
    return ids;
  }, [highlightedRoute]);

  const pathSegments = useMemo(() => {
    if (!highlightedRoute) return [];
    const result: { x1: number; y1: number; x2: number; y2: number; color: string }[] = [];
    for (const segment of highlightedRoute.segments) {
      const line = getLineById(segment.line);
      if (!line) continue;
      const startIdx = line.stations.indexOf(segment.fromStation);
      const endIdx = line.stations.indexOf(segment.toStation);
      if (startIdx === -1 || endIdx === -1) continue;
      const step = startIdx < endIdx ? 1 : -1;
      for (let i = startIdx; i !== endIdx; i += step) {
        const s1 = getStationById(line.stations[i]);
        const s2 = getStationById(line.stations[i + 1]);
        if (!s1 || !s2) continue;
        result.push({ x1: s1.x, y1: s1.y, x2: s2.x, y2: s2.y, color: line.color });
      }
    }
    return result;
  }, [highlightedRoute]);

  const handleStationClick = (station: Station) => {
    if (selectionMode === 'start') {
      setStartStation(station.id);
      setSelectionMode(null);
    } else if (selectionMode === 'end') {
      setEndStation(station.id);
      setSelectionMode(null);
    } else if (selectionMode === 'block') {
      toggleBlockedStation(station.id);
    } else if (selectionMode === 'workorder') {
      setPendingWoStation(station.id);
    }
  };

  const createQuickWorkOrder = (stationId: string) => {
    const station = getStationById(stationId);
    const now = new Date();
    const end = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    const fmt = (d: Date) => {
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };
    addWorkOrder({
      title: `${station?.name ?? '站点'}临时维护`,
      category: 'maintenance',
      severity: 'medium',
      scope: 'station',
      stationId,
      startTime: fmt(now),
      endTime: fmt(end),
      description: '地图快速创建的站点维护工单',
      status: 'active',
    });
    setPendingWoStation(null);
    setSelectionMode(null);
  };

  const isBlocked = (id: string) => blockedStations.includes(id) || woBlockedSet.has(id);

  const getStationStatus = (id: string) => {
    if (id === startStationId) return 'start';
    if (id === endStationId) return 'end';
    if (isBlocked(id)) return 'blocked';
    if (pathStationIds.has(id)) return 'on-path';
    if (woStationMap.has(id)) return 'workorder';
    return 'normal';
  };

  const renderStation = (station: Station) => {
    const status = getStationStatus(station.id);
    const isHovered = hoveredStation === station.id;
    const lineColors = station.lines.map((l) => getLineById(l)?.color ?? '#888');
    const stationWos = woStationMap.get(station.id) ?? [];
    const maxSeverity = stationWos.reduce(
      (acc, w) => Math.max(acc, ['low', 'medium', 'high', 'critical'].indexOf(w.severity)),
      -1,
    );
    const woColor = maxSeverity >= 0 ? getSeverityColor(['low', 'medium', 'high', 'critical'][maxSeverity] as any) : null;

    let bgColor = '#ffffff';
    let strokeColor = '#475569';
    let radius = station.isHub ? 14 : 10;

    switch (status) {
      case 'start':
        bgColor = '#22c55e';
        strokeColor = '#16a34a';
        radius = 18;
        break;
      case 'end':
        bgColor = '#ef4444';
        strokeColor = '#dc2626';
        radius = 18;
        break;
      case 'blocked':
        bgColor = '#1e293b';
        strokeColor = '#0f172a';
        break;
      case 'on-path':
        bgColor = '#fbbf24';
        strokeColor = '#f59e0b';
        radius = station.isHub ? 15 : 12;
        break;
      case 'workorder':
        bgColor = '#fff7ed';
        strokeColor = woColor ?? '#f97316';
        radius = station.isHub ? 15 : 12;
        break;
      default:
        break;
    }

    return (
      <g
        key={station.id}
        className="cursor-pointer"
        onClick={() => handleStationClick(station)}
        onMouseEnter={() => setHoveredStation(station.id)}
        onMouseLeave={() => setHoveredStation(null)}
      >
        {status === 'workorder' && (
          <circle
            cx={station.x}
            cy={station.y}
            r={radius + 8}
            fill="none"
            stroke={woColor ?? '#f97316'}
            strokeWidth={2}
            strokeDasharray="4 3"
            opacity={0.7}
          >
            <animate attributeName="r" values={`${radius + 6};${radius + 10};${radius + 6}`} dur="2s" repeatCount="indefinite" />
            <animate attributeName="opacity" values="0.9;0.4;0.9" dur="2s" repeatCount="indefinite" />
          </circle>
        )}

        {station.isHub && (
          <>
            {lineColors.map((color, i) => {
              const angle = (i / lineColors.length) * Math.PI * 2 - Math.PI / 2;
              const ox = Math.cos(angle) * (radius + 6);
              const oy = Math.sin(angle) * (radius + 6);
              return (
                <circle
                  key={i}
                  cx={station.x + ox}
                  cy={station.y + oy}
                  r={4}
                  fill={color}
                  stroke="#fff"
                  strokeWidth={1.5}
                />
              );
            })}
          </>
        )}

        <circle
          cx={station.x}
          cy={station.y}
          r={radius}
          fill={bgColor}
          stroke={strokeColor}
          strokeWidth={2.5}
          className={cn(
            'transition-all duration-200',
            isHovered && 'opacity-90',
            selectionMode && !isBlocked(status === 'normal' ? station.id : '') && 'animate-pulse',
          )}
        />

        {status === 'start' && (
          <text x={station.x} y={station.y + 4} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#fff">起</text>
        )}
        {status === 'end' && (
          <text x={station.x} y={station.y + 4} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#fff">终</text>
        )}
        {status === 'blocked' && (
          <text x={station.x} y={station.y + 4} textAnchor="middle" fontSize="10" fill="#ef4444">✕</text>
        )}
        {status === 'workorder' && (
          <text x={station.x} y={station.y + 4} textAnchor="middle" fontSize="9" fontWeight="bold" fill={woColor ?? '#f97316'}>⚙</text>
        )}

        {(isHovered || status !== 'normal') && (
          <g>
            <rect
              x={station.x - 36}
              y={station.y - radius - 26}
              width={72}
              height={20}
              rx={4}
              fill="rgba(15, 23, 42, 0.9)"
            />
            <text
              x={station.x}
              y={station.y - radius - 12}
              textAnchor="middle"
              fontSize="11"
              fontWeight="500"
              fill="#fff"
            >
              {station.name}
            </text>
          </g>
        )}
      </g>
    );
  };

  return (
    <div className="relative w-full h-full bg-gradient-to-br from-slate-50 to-slate-100 rounded-2xl overflow-hidden border border-slate-200 shadow-inner">
      <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-2">
        <button
          onClick={() => setSelectionMode(selectionMode === 'start' ? null : 'start')}
          className={cn(
            'px-3 py-1.5 rounded-lg text-sm font-medium transition-all flex items-center gap-1.5',
            selectionMode === 'start'
              ? 'bg-green-500 text-white shadow-lg shadow-green-200'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-green-50 hover:border-green-300',
          )}
        >
          <MapPin size={14} className="text-green-500" />
          选择起点
        </button>
        <button
          onClick={() => setSelectionMode(selectionMode === 'end' ? null : 'end')}
          className={cn(
            'px-3 py-1.5 rounded-lg text-sm font-medium transition-all flex items-center gap-1.5',
            selectionMode === 'end'
              ? 'bg-red-500 text-white shadow-lg shadow-red-200'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-red-50 hover:border-red-300',
          )}
        >
          <MapPin size={14} className="text-red-500" />
          选择终点
        </button>
        <button
          onClick={() => setSelectionMode(selectionMode === 'block' ? null : 'block')}
          className={cn(
            'px-3 py-1.5 rounded-lg text-sm font-medium transition-all flex items-center gap-1.5',
            selectionMode === 'block'
              ? 'bg-slate-800 text-white shadow-lg shadow-slate-300'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100',
          )}
        >
          <Lock size={14} />
          封锁站点
        </button>
        <button
          onClick={() => setSelectionMode(selectionMode === 'workorder' ? null : 'workorder')}
          className={cn(
            'px-3 py-1.5 rounded-lg text-sm font-medium transition-all flex items-center gap-1.5',
            selectionMode === 'workorder'
              ? 'bg-orange-500 text-white shadow-lg shadow-orange-200'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-orange-50 hover:border-orange-300',
          )}
        >
          <Wrench size={14} />
          新建工单
        </button>
        {selectionMode && (
          <button
            onClick={() => {
              setSelectionMode(null);
              setPendingWoStation(null);
            }}
            className="px-3 py-1.5 rounded-lg text-sm font-medium bg-white text-slate-500 border border-slate-200 hover:bg-slate-50"
          >
            取消
          </button>
        )}
      </div>

      {selectionMode && (
        <div className="absolute top-3 right-3 z-10 px-3 py-1.5 bg-amber-100 border border-amber-300 rounded-lg text-sm text-amber-800 font-medium">
          {selectionMode === 'start' && '点击地图上的站点设置起点'}
          {selectionMode === 'end' && '点击地图上的站点设置终点'}
          {selectionMode === 'block' && '点击站点切换封锁状态'}
          {selectionMode === 'workorder' && '点击站点快速创建维修工单'}
        </div>
      )}

      {pendingWoStation && (
        <div className="absolute top-16 right-3 z-10 w-64 bg-white border border-orange-200 rounded-xl shadow-lg p-3">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-semibold text-orange-700 flex items-center gap-1">
              <Wrench size={14} />
              快速创建工单
            </div>
            <button
              onClick={() => setPendingWoStation(null)}
              className="text-slate-400 hover:text-slate-600"
            >
              <X size={14} />
            </button>
          </div>
          <div className="text-xs text-slate-600 mb-3">
            站点: <span className="font-medium text-slate-800">{getStationById(pendingWoStation)?.name}</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => createQuickWorkOrder(pendingWoStation)}
              className="px-3 py-2 bg-orange-500 text-white text-xs font-medium rounded-lg hover:bg-orange-600"
            >
              确认创建
            </button>
            <button
              onClick={() => setPendingWoStation(null)}
              className="px-3 py-2 bg-slate-100 text-slate-600 text-xs font-medium rounded-lg hover:bg-slate-200"
            >
              取消
            </button>
          </div>
        </div>
      )}

      <div className="absolute bottom-3 left-3 z-10 flex flex-col gap-1.5 bg-white/90 backdrop-blur rounded-xl p-3 border border-slate-200 shadow-sm">
        <div className="text-xs font-semibold text-slate-500 mb-1 flex items-center gap-1">
          <Star size={12} />
          图例
        </div>
        {metroLines.map((line) => (
          <div key={line.id} className="flex items-center gap-2 text-xs text-slate-600">
            <span
              className="inline-block w-5 h-1.5 rounded-full"
              style={{ backgroundColor: line.color }}
            />
            {line.name}
          </div>
        ))}
        <div className="mt-1.5 pt-1.5 border-t border-slate-200 space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className="inline-block w-3 h-3 rounded-full border-2 border-dashed border-orange-500 bg-orange-50" />
            维修降速
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className="inline-block w-5 h-2 rounded bg-red-500 opacity-80" style={{ backgroundImage: 'repeating-linear-gradient(90deg,#ef4444,#ef4444 4px,transparent 4px,transparent 8px)' }} />
            区间封锁
          </div>
        </div>
      </div>

      {activeWos.length > 0 && (
        <div className="absolute bottom-3 right-3 z-10 bg-white/90 backdrop-blur rounded-xl p-3 border border-orange-200 shadow-sm max-w-[200px]">
          <div className="text-xs font-semibold text-orange-700 mb-1.5 flex items-center gap-1">
            <Wrench size={12} />
            生效工单 ({activeWos.length})
          </div>
          <div className="space-y-1 max-h-24 overflow-y-auto">
            {activeWos.slice(0, 5).map((wo) => (
              <div key={wo.id} className="flex items-center gap-1.5 text-[11px] text-slate-600">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: getSeverityColor(wo.severity) }}
                />
                <span className="truncate">{wo.title}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <svg
        ref={svgRef}
        viewBox="0 0 900 700"
        className="w-full h-full"
        style={{ minHeight: '500px' }}
      >
        <defs>
          <pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse">
            <path
              d="M 50 0 L 0 0 0 50"
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="0.5"
            />
          </pattern>
        </defs>
        <rect width="900" height="700" fill="url(#grid)" />

        {metroLines.map((line) => {
          const pathPoints: string[] = [];
          for (let i = 0; i < line.stations.length; i++) {
            const station = getStationById(line.stations[i]);
            if (station) {
              pathPoints.push(`${station.x},${station.y}`);
            }
          }
          return (
            <polyline
              key={line.id}
              points={pathPoints.join(' ')}
              fill="none"
              stroke={line.color}
              strokeWidth={5}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.35}
            />
          );
        })}

        {woLineSegments.map((seg, i) => (
          <g key={`wo-seg-${i}`}>
            <line
              x1={seg.x1}
              y1={seg.y1}
              x2={seg.x2}
              y2={seg.y2}
              stroke={seg.color}
              strokeWidth={seg.isBlocked ? 13 : 10}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={seg.opacity}
              strokeDasharray={seg.isBlocked ? '4 4' : '8 6'}
            />
            {seg.isBlocked && (
              <line
                x1={seg.x1}
                y1={seg.y1}
                x2={seg.x2}
                y2={seg.y2}
                stroke="#ffffff"
                strokeWidth={1.5}
                strokeLinecap="round"
                opacity={0.8}
                strokeDasharray="2 8"
              />
            )}
          </g>
        ))}

        {pathSegments.map((seg, i) => (
          <line
            key={`path-${i}`}
            x1={seg.x1}
            y1={seg.y1}
            x2={seg.x2}
            y2={seg.y2}
            stroke={seg.color}
            strokeWidth={8}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.9}
          />
        ))}

        {stations.map(renderStation)}
      </svg>
    </div>
  );
}

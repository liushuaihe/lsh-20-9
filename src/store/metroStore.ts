import { create } from 'zustand';
import type {
  RouteResult,
  RouteStrategy,
  TimePeriod,
  WorkOrder,
  WorkOrderImpact,
  WorkOrderSeverity,
  WorkOrderScope,
  WorkOrderStatus,
  WorkOrderCategory,
} from '@/types/metro';
import { findAllRoutes } from '@/lib/pathfinding';
import { getStationById, getLineById, metroLines } from '@/data/metroNetwork';

const STORAGE_KEY = 'metro-work-orders';

function loadWorkOrdersFromStorage(): WorkOrder[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WorkOrder[]) : [];
  } catch {
    return [];
  }
}

function saveWorkOrdersToStorage(wos: WorkOrder[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(wos));
  } catch {
    // ignore
  }
}

function generateId(): string {
  return 'WO' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
}

function isWorkOrderActive(wo: WorkOrder): boolean {
  if (wo.status !== 'active' && wo.status !== 'scheduled') return false;
  const now = Date.now();
  const start = new Date(wo.startTime).getTime();
  const end = new Date(wo.endTime).getTime();
  return now >= start && now <= end;
}

export function evaluateWorkOrderImpact(workOrders: WorkOrder[]): WorkOrderImpact {
  const blockedStations: string[] = [];
  const blockedEdges: { from: string; to: string; line: string }[] = [];
  const timeMultiplier: Record<string, number> = {};
  let fareMultiplier = 1;

  for (const wo of workOrders) {
    if (!isWorkOrderActive(wo)) continue;

    const severityMult: Record<WorkOrderSeverity, number> = {
      low: 1.1,
      medium: 1.3,
      high: 1.6,
      critical: 2.0,
    };
    const mult = severityMult[wo.severity];

    if (wo.scope === 'station' && wo.stationId) {
      if (wo.severity === 'critical' || wo.severity === 'high') {
        if (!blockedStations.includes(wo.stationId)) {
          blockedStations.push(wo.stationId);
        }
      } else {
        const key = `station:${wo.stationId}`;
        timeMultiplier[key] = Math.max(timeMultiplier[key] ?? 1, mult);
      }
    } else if (wo.scope === 'line' && wo.lineId) {
      const line = getLineById(wo.lineId);
      if (line) {
        if (wo.severity === 'critical') {
          for (const sid of line.stations) {
            if (!blockedStations.includes(sid)) {
              blockedStations.push(sid);
            }
          }
        } else {
          for (const sid of line.stations) {
            const key = `station:${sid}`;
            timeMultiplier[key] = Math.max(timeMultiplier[key] ?? 1, mult);
          }
          for (let i = 0; i < line.stations.length - 1; i++) {
            const edgeKey = `edge:${line.stations[i]}:${line.stations[i + 1]}:${line.id}`;
            timeMultiplier[edgeKey] = Math.max(timeMultiplier[edgeKey] ?? 1, mult);
          }
          fareMultiplier = Math.max(fareMultiplier, 1 + (mult - 1) * 0.3);
        }
      }
    } else if (wo.scope === 'segment' && wo.fromStationId && wo.toStationId && wo.lineId) {
      const line = getLineById(wo.lineId);
      if (line) {
        const fromIdx = line.stations.indexOf(wo.fromStationId);
        const toIdx = line.stations.indexOf(wo.toStationId);
        if (fromIdx !== -1 && toIdx !== -1) {
          const minIdx = Math.min(fromIdx, toIdx);
          const maxIdx = Math.max(fromIdx, toIdx);
          if (wo.severity === 'critical' || wo.severity === 'high') {
            for (let i = minIdx; i < maxIdx; i++) {
              const a = line.stations[i];
              const b = line.stations[i + 1];
              blockedEdges.push({ from: a, to: b, line: line.id });
              blockedEdges.push({ from: b, to: a, line: line.id });
            }
            for (let i = minIdx; i <= maxIdx; i++) {
              const key = `station:${line.stations[i]}`;
              timeMultiplier[key] = Math.max(timeMultiplier[key] ?? 1, mult);
            }
          } else {
            for (let i = minIdx; i <= maxIdx; i++) {
              const key = `station:${line.stations[i]}`;
              timeMultiplier[key] = Math.max(timeMultiplier[key] ?? 1, mult);
            }
            for (let i = minIdx; i < maxIdx; i++) {
              const edgeKey = `edge:${line.stations[i]}:${line.stations[i + 1]}:${line.id}`;
              timeMultiplier[edgeKey] = Math.max(timeMultiplier[edgeKey] ?? 1, mult);
            }
          }
        }
      }
    }
  }

  return { blockedStations, blockedEdges, timeMultiplier, fareMultiplier };
}

export function getSeverityLabel(s: WorkOrderSeverity): string {
  return { low: '轻微', medium: '一般', high: '严重', critical: '紧急' }[s];
}

export function getSeverityColor(s: WorkOrderSeverity): string {
  return { low: '#22c55e', medium: '#eab308', high: '#f97316', critical: '#ef4444' }[s];
}

export function getCategoryLabel(c: WorkOrderCategory): string {
  return { maintenance: '日常维护', repair: '故障维修', inspection: '安全巡检', upgrade: '升级改造' }[c];
}

export function getStatusLabel(s: WorkOrderStatus): string {
  return { active: '进行中', scheduled: '已排期', completed: '已完成' }[s];
}

export function getScopeLabel(s: WorkOrderScope): string {
  return { station: '站点', line: '整条线路', segment: '区间段' }[s];
}

interface MetroState {
  startStationId: string | null;
  endStationId: string | null;
  selectedStrategy: RouteStrategy;
  timePeriod: TimePeriod;
  blockedStations: string[];
  workOrders: WorkOrder[];
  routeResults: Map<RouteStrategy, RouteResult | null>;
  highlightedRoute: RouteResult | null;
  isCalculating: boolean;
  error: string | null;

  setStartStation: (id: string | null) => void;
  setEndStation: (id: string | null) => void;
  setSelectedStrategy: (strategy: RouteStrategy) => void;
  setTimePeriod: (period: TimePeriod) => void;
  toggleBlockedStation: (id: string) => void;
  clearBlockedStations: () => void;
  addWorkOrder: (data: Omit<WorkOrder, 'id' | 'createdAt'>) => void;
  updateWorkOrder: (id: string, data: Partial<WorkOrder>) => void;
  removeWorkOrder: (id: string) => void;
  getActiveWorkOrders: () => WorkOrder[];
  calculateRoutes: () => void;
  setHighlightedRoute: (route: RouteResult | null) => void;
  resetAll: () => void;
}

function recalcIfReady(get: () => MetroState, set: (partial: Partial<MetroState>) => void) {
  const { startStationId, endStationId } = get();
  if (startStationId && endStationId) {
    const { calculateRoutes } = get();
    queueMicrotask(() => calculateRoutes());
  } else {
    set({ routeResults: new Map(), highlightedRoute: null });
  }
}

export const useMetroStore = create<MetroState>((set, get) => ({
  startStationId: null,
  endStationId: null,
  selectedStrategy: 'shortest-time',
  timePeriod: 'off-peak',
  blockedStations: [],
  workOrders: loadWorkOrdersFromStorage(),
  routeResults: new Map(),
  highlightedRoute: null,
  isCalculating: false,
  error: null,

  setStartStation: (id) => {
    set({ startStationId: id, routeResults: new Map(), highlightedRoute: null, error: null });
  },

  setEndStation: (id) => {
    set({ endStationId: id, routeResults: new Map(), highlightedRoute: null, error: null });
  },

  setSelectedStrategy: (strategy) => {
    set({ selectedStrategy: strategy });
    const results = get().routeResults;
    const route = results.get(strategy) ?? null;
    set({ highlightedRoute: route });
  },

  setTimePeriod: (period) => {
    set({ timePeriod: period });
    recalcIfReady(get, set);
  },

  toggleBlockedStation: (id) => {
    const { blockedStations } = get();
    const exists = blockedStations.includes(id);
    const newBlocked = exists
      ? blockedStations.filter((s) => s !== id)
      : [...blockedStations, id];
    set({ blockedStations: newBlocked });
    recalcIfReady(get, set);
  },

  clearBlockedStations: () => {
    set({ blockedStations: [] });
    recalcIfReady(get, set);
  },

  addWorkOrder: (data) => {
    const wo: WorkOrder = {
      ...data,
      id: generateId(),
      createdAt: new Date().toISOString(),
    };
    const { workOrders } = get();
    const next = [...workOrders, wo];
    saveWorkOrdersToStorage(next);
    set({ workOrders: next });
    recalcIfReady(get, set);
  },

  updateWorkOrder: (id, data) => {
    const { workOrders } = get();
    const updated = workOrders.map((wo) => (wo.id === id ? { ...wo, ...data } : wo));
    saveWorkOrdersToStorage(updated);
    set({ workOrders: updated });
    recalcIfReady(get, set);
  },

  removeWorkOrder: (id) => {
    const { workOrders } = get();
    const next = workOrders.filter((wo) => wo.id !== id);
    saveWorkOrdersToStorage(next);
    set({ workOrders: next });
    recalcIfReady(get, set);
  },

  getActiveWorkOrders: () => {
    return get().workOrders.filter(isWorkOrderActive);
  },

  calculateRoutes: () => {
    const { startStationId, endStationId, blockedStations, timePeriod, selectedStrategy, workOrders } = get();

    if (!startStationId || !endStationId) {
      set({ error: '请先选择起点和终点' });
      return;
    }

    if (startStationId === endStationId) {
      set({ error: '起点和终点不能相同' });
      return;
    }

    set({ isCalculating: true, error: null });

    try {
      const impact = evaluateWorkOrderImpact(workOrders);
      const allBlocked = Array.from(new Set([...blockedStations, ...impact.blockedStations]));
      const results = findAllRoutes(startStationId, endStationId, allBlocked, timePeriod, impact);

      const hasAnyResult = Array.from(results.values()).some((r) => r !== null);

      if (!hasAnyResult) {
        set({
          isCalculating: false,
          error: '无法找到可用路线，可能存在站点封锁或工单导致路径中断',
          routeResults: new Map(),
          highlightedRoute: null,
        });
        return;
      }

      const highlighted = results.get(selectedStrategy) ?? null;

      set({
        isCalculating: false,
        routeResults: results,
        highlightedRoute: highlighted,
      });
    } catch (e) {
      set({
        isCalculating: false,
        error: '路线计算出错，请重试',
      });
    }
  },

  setHighlightedRoute: (route) => {
    set({ highlightedRoute: route });
  },

  resetAll: () => {
    saveWorkOrdersToStorage([]);
    set({
      startStationId: null,
      endStationId: null,
      selectedStrategy: 'shortest-time',
      timePeriod: 'off-peak',
      blockedStations: [],
      workOrders: [],
      routeResults: new Map(),
      highlightedRoute: null,
      isCalculating: false,
      error: null,
    });
  },
}));

void getStationById;
void getLineById;
void metroLines;

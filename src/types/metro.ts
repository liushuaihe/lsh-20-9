export type RouteStrategy = 'shortest-time' | 'min-transfers' | 'lowest-fare';

export type TimePeriod = 'morning-peak' | 'evening-peak' | 'off-peak';

export interface Station {
  id: string;
  name: string;
  x: number;
  y: number;
  lines: string[];
  isHub: boolean;
}

export interface MetroLine {
  id: string;
  name: string;
  color: string;
  stations: string[];
  baseFarePerStation: number;
}

export interface TransferChannel {
  fromStation: string;
  toStation: string;
  fromLine: string;
  toLine: string;
  walkTime: number;
  crowdFactor: number;
}

export interface Edge {
  from: string;
  to: string;
  line: string;
  baseTime: number;
}

export interface PathSegment {
  fromStation: string;
  toStation: string;
  line: string;
  stationCount: number;
  travelTime: number;
  fare: number;
}

export interface TransferInfo {
  station: string;
  fromLine: string;
  toLine: string;
  walkTime: number;
  penalty: number;
}

export interface RouteResult {
  segments: PathSegment[];
  transfers: TransferInfo[];
  totalTime: number;
  totalFare: number;
  transferCount: number;
  stationCount: number;
  strategy: RouteStrategy;
}

export interface FareConfig {
  baseFare: number;
  perStationRate: number;
  peakSurcharge: number;
  hubTransferSurcharge: number;
  maxFare: number;
  minFare: number;
}

export type WorkOrderSeverity = 'low' | 'medium' | 'high' | 'critical';

export type WorkOrderScope = 'station' | 'line' | 'segment';

export type WorkOrderStatus = 'active' | 'scheduled' | 'completed';

export type WorkOrderCategory = 'maintenance' | 'repair' | 'inspection' | 'upgrade';

export interface WorkOrder {
  id: string;
  title: string;
  category: WorkOrderCategory;
  severity: WorkOrderSeverity;
  scope: WorkOrderScope;
  stationId?: string;
  lineId?: string;
  fromStationId?: string;
  toStationId?: string;
  startTime: string;
  endTime: string;
  description: string;
  status: WorkOrderStatus;
  createdAt: string;
}

export interface WorkOrderImpact {
  blockedStations: string[];
  blockedEdges: { from: string; to: string; line: string }[];
  timeMultiplier: Record<string, number>;
  fareMultiplier: number;
}

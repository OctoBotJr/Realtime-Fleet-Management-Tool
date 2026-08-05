/* ============================================================================
   Domain types — mirror a real fleet-telemetry REST API so the mock layer can be
   swapped for live calls without touching the UI. Keep these the single source
   of truth for shapes consumed across pages/components.
   ========================================================================== */

export type Role = 'dealer' | 'client';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export type EquipmentType =
  | 'Excavator'
  | 'Dozer'
  | 'Wheel Loader'
  | 'Articulated Truck'
  | 'Motor Grader'
  | 'Compactor';

export type EquipmentStatus = 'active' | 'idle' | 'maintenance' | 'offline';

export interface Site {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
  /** rolling 7-day average utilization, 0..100 */
  avgUtil7d: number;
  equipmentCount: number;
  band: UtilBand;
}

export type UtilBand = 'high' | 'normal' | 'low';

export interface Equipment {
  id: string; // EQ0001
  model: string; // 336 GC
  type: EquipmentType;
  siteId: string;
  siteName: string;
  status: EquipmentStatus;
  /** instantaneous utilization 0..100, drifts live */
  utilization: number;
  dailyRate: number; // USD/day
  fuelLevel: number; // 0..100
  engineHours: number;
  operatorName: string | null;
  geofence: GeofenceState;
  updatedAt: number; // epoch ms
}

export interface GeofenceState {
  inRange: boolean;
  distanceKm: number; // distance from assigned site centroid
  radiusKm: number;
}

export type Severity = 'critical' | 'warning' | 'info';

export interface FaultEvent {
  id: string;
  equipmentId: string;
  model: string;
  code: string; // SPN/FMI-style code
  title: string;
  severity: Severity;
  acknowledged: boolean;
  createdAt: number;
}

export type AnomalyKind =
  | 'fuel_drain'
  | 'excess_idle'
  | 'geofence_breach'
  | 'vibration'
  | 'thermal'
  | 'ml_flagged';

export interface Anomaly {
  id: string;
  equipmentId: string;
  kind: AnomalyKind;
  severity: Severity;
  method: 'isolation_forest' | 'rule';
  detail: string;
  createdAt: number;
}

export interface ReallocationRec {
  id: string;
  equipmentId: string;
  model: string;
  fromSiteId: string;
  fromSite: string;
  toSiteId: string;
  toSite: string;
  netBenefit: number; // USD/month
  distanceKm: number;
  utilLift: number; // percentage points
  reason: string;
  status: 'pending' | 'accepted' | 'declined';
}

export type ScanAction = 'login' | 'logout';

export interface ScanEvent {
  id: string;
  operatorName: string;
  rfid: string;
  equipmentId: string;
  model: string;
  action: ScanAction;
  at: number;
}

export interface TrendPoint {
  /** short label e.g. "Mon" or "W32" */
  label: string;
  utilization: number;
  target: number;
}

export interface CostSlice {
  category: string;
  amount: number;
}

export interface ForecastPoint {
  label: string;
  actual: number | null;
  forecast: number;
  lower: number;
  upper: number;
}

export interface QueueRequest {
  id: string;
  requester: string;
  site: string;
  type: EquipmentType;
  neededFrom: string; // ISO date
  durationDays: number;
  priority: 'high' | 'medium' | 'low';
  status: 'pending' | 'approved' | 'fulfilled';
}

export interface FleetKpis {
  totalEquipment: number;
  activeNow: number;
  avgUtilization: number;
  openFaults: number;
  monthlyRevenue: number;
  sites: number;
}

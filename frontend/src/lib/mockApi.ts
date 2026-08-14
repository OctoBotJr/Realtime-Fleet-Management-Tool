/* ============================================================================
   mockApi — typed fake data layer that mimics a real fleet REST + realtime API.

   SWAP TO REAL BACKEND: replace the bodies of the exported `api.*` methods with
   fetch() calls and point `subscribe/getSnapshot` at a WebSocket. Nothing else in
   the app imports internal state, so this file is the only change required.
   ========================================================================== */
import type {
  Anomaly,
  CostSlice,
  Equipment,
  EquipmentStatus,
  EquipmentType,
  FaultEvent,
  FleetKpis,
  ForecastPoint,
  QueueRequest,
  ReallocationRec,
  Role,
  ScanEvent,
  Severity,
  Site,
  TrendPoint,
  UtilBand,
  User,
} from './types';

/* ------------------------------------------------------------------ seeded rng */
let _seed = 20260801;
const rnd = () => {
  _seed = (_seed * 1664525 + 1013904223) % 4294967296;
  return _seed / 4294967296;
};
const range = (min: number, max: number) => min + rnd() * (max - min);
const int = (min: number, max: number) => Math.floor(range(min, max + 1));
const pick = <T>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
const chance = (p: number) => rnd() < p;
const clamp = (n: number, min = 0, max = 100) => Math.min(max, Math.max(min, n));
const uid = (() => {
  let n = 0;
  return (p: string) => `${p}${(++n).toString(36)}${Math.floor(rnd() * 1e4).toString(36)}`;
})();

/* ------------------------------------------------------------------ reference */
const MODELS: Record<EquipmentType, string[]> = {
  Excavator: ['320', '336 GC', '349', '374'],
  Dozer: ['D5', 'D6', 'D8T', 'D9'],
  'Wheel Loader': ['950 GC', '966', '980'],
  'Articulated Truck': ['730', '740 GC', '745'],
  'Motor Grader': ['140', '160', '24'],
  Compactor: ['CS11', 'CS12', 'CP56B'],
};
const TYPES = Object.keys(MODELS) as EquipmentType[];
const RATE: Record<EquipmentType, [number, number]> = {
  Excavator: [720, 1450],
  Dozer: [880, 1900],
  'Wheel Loader': [640, 1200],
  'Articulated Truck': [980, 2100],
  'Motor Grader': [560, 1150],
  Compactor: [420, 860],
};
const OPERATORS = [
  'M. Okafor', 'J. Halvorsen', 'R. Tanaka', 'P. Nguyen', 'S. Delgado', 'A. Petrov',
  'L. Fitzgerald', 'D. Mwangi', 'C. Rossi', 'B. Andersson', 'K. Sharma', 'T. Weaver',
  'N. Costa', 'E. Larsson', 'W. Bauer', 'H. Kaur',
];
const SITE_DEFS = [
  { name: 'Ridgeline Quarry', region: 'North West', lat: -21.14, lon: 118.6 },
  { name: 'Blackwater Mine', region: 'Central', lat: -23.58, lon: 148.87 },
  { name: 'Hunter Valley Yard', region: 'East', lat: -32.72, lon: 151.05 },
  { name: 'Fraser Range', region: 'South West', lat: -32.02, lon: 122.1 },
  { name: 'Cardinia Basin', region: 'South East', lat: -38.09, lon: 145.4 },
  { name: 'Sunrise Dam', region: 'Goldfields', lat: -29.08, lon: 122.44 },
  { name: 'Otway Depot', region: 'South', lat: -38.45, lon: 143.5 },
  { name: 'Groote Terminal', region: 'North', lat: -13.97, lon: 136.46 },
];

const FAULT_LIBRARY: { code: string; title: string; severity: Severity }[] = [
  { code: 'SPN-100 FMI-1', title: 'Engine oil pressure low', severity: 'critical' },
  { code: 'SPN-110 FMI-0', title: 'Coolant temperature high', severity: 'critical' },
  { code: 'SPN-91 FMI-3', title: 'Throttle position sensor fault', severity: 'warning' },
  { code: 'SPN-1761 FMI-1', title: 'DEF tank level low', severity: 'warning' },
  { code: 'SPN-190 FMI-16', title: 'Engine overspeed', severity: 'warning' },
  { code: 'SPN-3251 FMI-2', title: 'DPF differential pressure', severity: 'info' },
  { code: 'SPN-168 FMI-18', title: 'Battery voltage low', severity: 'info' },
  { code: 'SPN-84 FMI-9', title: 'Wheel speed signal lost', severity: 'warning' },
];
const ANOMALY_TEXT: Record<Anomaly['kind'], string> = {
  fuel_drain: 'Fuel level dropped 34% in 40 min while idle',
  excess_idle: 'Idle time 3.2× site baseline over last shift',
  geofence_breach: 'Unit exited assigned geofence for 22 min',
  vibration: 'Undercarriage vibration 2.1σ above model norm',
  thermal: 'Hydraulic temp trending 1.8σ over expected',
  ml_flagged: 'Isolation Forest flagged multivariate outlier',
};

/* ------------------------------------------------------------------ builders */
function bandFor(util: number): UtilBand {
  if (util >= 78) return 'high';
  if (util >= 55) return 'normal';
  return 'low';
}

function buildSites(): Site[] {
  return SITE_DEFS.map((s, i) => ({
    id: `S${(i + 1).toString().padStart(2, '0')}`,
    name: s.name,
    region: s.region,
    lat: s.lat,
    lon: s.lon,
    avgUtil7d: 0, // filled after equipment
    equipmentCount: 0,
    band: 'normal' as UtilBand,
  }));
}

function buildEquipment(sites: Site[]): Equipment[] {
  const list: Equipment[] = [];
  const count = 64;
  for (let i = 0; i < count; i++) {
    const type = pick(TYPES);
    const model = pick(MODELS[type]);
    const site = pick(sites);
    const [lo, hi] = RATE[type];
    const util = clamp(range(18, 96));
    const status: EquipmentStatus =
      util < 8 ? 'offline' : util < 28 ? 'idle' : chance(0.08) ? 'maintenance' : 'active';
    const assigned = status === 'active' || status === 'idle';
    const radiusKm = 5;
    const distanceKm = chance(0.14) ? range(5.2, 8.5) : range(0.2, 4.6);
    list.push({
      id: `EQ${(i + 1).toString().padStart(4, '0')}`,
      model,
      type,
      siteId: site.id,
      siteName: site.name,
      status,
      utilization: Math.round(util),
      dailyRate: Math.round(range(lo, hi) / 10) * 10,
      fuelLevel: Math.round(range(12, 98)),
      engineHours: int(1200, 14800),
      operatorName: assigned ? pick(OPERATORS) : null,
      geofence: { inRange: distanceKm <= radiusKm, distanceKm: +distanceKm.toFixed(1), radiusKm },
      updatedAt: Date.now() - int(0, 90) * 1000,
    });
  }
  return list;
}

function recomputeSites(sites: Site[], equipment: Equipment[]) {
  for (const s of sites) {
    const units = equipment.filter((e) => e.siteId === s.id);
    const avg = units.length ? units.reduce((a, e) => a + e.utilization, 0) / units.length : 0;
    s.avgUtil7d = Math.round(avg);
    s.equipmentCount = units.length;
    s.band = bandFor(s.avgUtil7d);
  }
}

function buildFaults(equipment: Equipment[]): FaultEvent[] {
  const out: FaultEvent[] = [];
  for (let i = 0; i < 7; i++) {
    const e = pick(equipment);
    const f = pick(FAULT_LIBRARY);
    out.push({
      id: uid('F'),
      equipmentId: e.id,
      model: e.model,
      code: f.code,
      title: f.title,
      severity: f.severity,
      acknowledged: chance(0.25),
      createdAt: Date.now() - int(2, 320) * 60 * 1000,
    });
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

function buildAnomalies(equipment: Equipment[]): Anomaly[] {
  const kinds = Object.keys(ANOMALY_TEXT) as Anomaly['kind'][];
  const out: Anomaly[] = [];
  for (let i = 0; i < 6; i++) {
    const e = pick(equipment);
    const kind = pick(kinds);
    out.push({
      id: uid('AN'),
      equipmentId: e.id,
      kind,
      severity: pick<Severity>(['critical', 'warning', 'warning', 'info']),
      method: kind === 'ml_flagged' ? 'isolation_forest' : 'rule',
      detail: ANOMALY_TEXT[kind],
      createdAt: Date.now() - int(5, 600) * 60 * 1000,
    });
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

function buildReallocations(equipment: Equipment[], sites: Site[]): ReallocationRec[] {
  const low = equipment.filter((e) => e.utilization < 52);
  const highSites = sites.filter((s) => s.band === 'high');
  const out: ReallocationRec[] = [];
  const n = Math.min(5, low.length);
  for (let i = 0; i < n; i++) {
    const e = low[i];
    const from = sites.find((s) => s.id === e.siteId)!;
    const to = (highSites.length ? pick(highSites) : pick(sites.filter((s) => s.id !== e.siteId)))!;
    const lift = int(14, 33);
    const benefit = Math.round((e.dailyRate * 30 * (lift / 100)) / 50) * 50;
    out.push({
      id: uid('R'),
      equipmentId: e.id,
      model: e.model,
      fromSiteId: from.id,
      fromSite: from.name,
      toSiteId: to.id,
      toSite: to.name,
      netBenefit: benefit,
      distanceKm: int(45, 320),
      utilLift: lift,
      reason: `${from.name} demand is soft (${from.avgUtil7d}% util). ${to.name} is running hot at ${to.avgUtil7d}% with unmet ${e.type.toLowerCase()} demand — relocating lifts utilization ~${lift} pts and nets ${'$' + benefit.toLocaleString()}/mo after transport.`,
      status: 'pending',
    });
  }
  return out;
}

function buildScans(equipment: Equipment[]): ScanEvent[] {
  const out: ScanEvent[] = [];
  for (let i = 0; i < 9; i++) {
    const e = pick(equipment);
    out.push({
      id: uid('SC'),
      operatorName: pick(OPERATORS),
      rfid: 'RF-' + int(10000, 99999),
      equipmentId: e.id,
      model: e.model,
      action: chance(0.6) ? 'login' : 'logout',
      at: Date.now() - int(1, 240) * 60 * 1000,
    });
  }
  return out.sort((a, b) => b.at - a.at);
}

function buildTrends(): TrendPoint[] {
  const out: TrendPoint[] = [];
  let base = 63;
  for (let w = 11; w >= 0; w--) {
    base = clamp(base + range(-4, 5), 48, 88);
    out.push({ label: `W${32 - w}`, utilization: Math.round(base), target: 75 });
  }
  return out;
}

function buildCosts(): CostSlice[] {
  return [
    { category: 'Fuel', amount: 184_200 },
    { category: 'Maintenance', amount: 121_500 },
    { category: 'Labor', amount: 98_400 },
    { category: 'Transport', amount: 46_800 },
    { category: 'Idle Penalty', amount: 28_300 },
    { category: 'Financing', amount: 61_700 },
  ];
}

function buildForecast(): ForecastPoint[] {
  const out: ForecastPoint[] = [];
  let v = 70;
  for (let i = 0; i < 8; i++) {
    v = clamp(v + range(-3, 4), 55, 90);
    out.push({ label: `W${30 + i}`, actual: Math.round(v), forecast: Math.round(v), lower: 0, upper: 0 });
  }
  let f = v;
  for (let i = 0; i < 6; i++) {
    f = clamp(f + range(-1, 5), 55, 95);
    const spread = 4 + i * 1.6;
    out.push({
      label: `W${38 + i}`,
      actual: null,
      forecast: Math.round(f),
      lower: Math.round(clamp(f - spread)),
      upper: Math.round(clamp(f + spread)),
    });
  }
  return out;
}

function buildQueue(sites: Site[]): QueueRequest[] {
  const reqs: QueueRequest[] = [];
  const today = Date.now();
  for (let i = 0; i < 6; i++) {
    const from = new Date(today + int(1, 20) * 86400000).toISOString().slice(0, 10);
    reqs.push({
      id: uid('Q'),
      requester: pick(['Northgate Civil', 'Meridian Mining', 'Coastal Infra', 'BHP Contract', 'Fulton Hogan', 'Downer Group']),
      site: pick(sites).name,
      type: pick(TYPES),
      neededFrom: from,
      durationDays: int(7, 90),
      priority: pick(['high', 'medium', 'low', 'medium']),
      status: pick(['pending', 'pending', 'approved', 'fulfilled']),
    });
  }
  return reqs;
}

/* ------------------------------------------------------------------ state */
interface State {
  sites: Site[];
  equipment: Equipment[];
  faults: FaultEvent[];
  anomalies: Anomaly[];
  reallocations: ReallocationRec[];
  scans: ScanEvent[];
  trends: TrendPoint[];
  costs: CostSlice[];
  forecast: ForecastPoint[];
  queue: QueueRequest[];
}

function seedState(): State {
  const sites = buildSites();
  const equipment = buildEquipment(sites);
  recomputeSites(sites, equipment);
  return {
    sites,
    equipment,
    faults: buildFaults(equipment),
    anomalies: buildAnomalies(equipment),
    reallocations: buildReallocations(equipment, sites),
    scans: buildScans(equipment),
    trends: buildTrends(),
    costs: buildCosts(),
    forecast: buildForecast(),
    queue: buildQueue(sites),
  };
}

const state: State = seedState();

/* ------------------------------------------------------------------ realtime */
type Listener = () => void;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach((l) => l());

/** Live tick — random-walk utilization/fuel/geofence + occasional events. */
function tick() {
  const now = Date.now();
  for (const e of state.equipment) {
    if (e.status === 'offline') continue;
    // utilization random walk, gently mean-reverting toward 62
    const drift = range(-3.5, 3.5) + (62 - e.utilization) * 0.02;
    e.utilization = Math.round(clamp(e.utilization + drift));
    e.fuelLevel = Math.round(clamp(e.fuelLevel - range(0, 0.8)));
    // geofence walk
    const d = clamp(e.geofence.distanceKm + range(-0.5, 0.5), 0, 9);
    e.geofence.distanceKm = +d.toFixed(1);
    e.geofence.inRange = d <= e.geofence.radiusKm;
    // status follows utilization
    if (e.status !== 'maintenance') {
      e.status = e.utilization < 8 ? 'offline' : e.utilization < 26 ? 'idle' : 'active';
    }
    e.updatedAt = now;
  }
  recomputeSites(state.sites, state.equipment);

  // occasional scan event
  if (chance(0.5)) {
    const e = pick(state.equipment);
    const action = e.operatorName ? 'logout' : 'login';
    if (action === 'login') e.operatorName = pick(OPERATORS);
    const op = e.operatorName ?? pick(OPERATORS);
    if (action === 'logout') e.operatorName = null;
    state.scans.unshift({
      id: uid('SC'),
      operatorName: op,
      rfid: 'RF-' + int(10000, 99999),
      equipmentId: e.id,
      model: e.model,
      action,
      at: now,
    });
    state.scans = state.scans.slice(0, 40);
  }

  // rare new fault
  if (chance(0.14)) {
    const e = pick(state.equipment);
    const f = pick(FAULT_LIBRARY);
    state.faults.unshift({
      id: uid('F'),
      equipmentId: e.id,
      model: e.model,
      code: f.code,
      title: f.title,
      severity: f.severity,
      acknowledged: false,
      createdAt: now,
    });
    state.faults = state.faults.slice(0, 30);
  }

  emit();
}

let timer: ReturnType<typeof setInterval> | null = null;
function ensureLive() {
  if (!timer) timer = setInterval(tick, 2600);
}
ensureLive();

/* ------------------------------------------------------------------ helpers */
const wait = (ms = 240) => new Promise((r) => setTimeout(r, ms + Math.random() * 160));

function computeKpis(): FleetKpis {
  const eq = state.equipment;
  const avg = eq.reduce((a, e) => a + e.utilization, 0) / eq.length;
  const revenue = eq.reduce((a, e) => a + e.dailyRate * 30 * (e.utilization / 100), 0);
  return {
    totalEquipment: eq.length,
    activeNow: eq.filter((e) => e.status === 'active').length,
    avgUtilization: Math.round(avg),
    openFaults: state.faults.filter((f) => !f.acknowledged).length,
    monthlyRevenue: Math.round(revenue),
    sites: state.sites.length,
  };
}

/* ------------------------------------------------------------------ auth */
const DEMO: Record<string, { password: string; user: User }> = {
  'dealer@assetpulse.com': {
    password: 'cat1234',
    user: { id: 'u-dealer', email: 'dealer@assetpulse.com', name: 'Avery Cole', role: 'dealer' },
  },
  'client@assetpulse.com': {
    password: 'cat1234',
    user: { id: 'u-client', email: 'client@assetpulse.com', name: 'Jordan Reyes', role: 'client' },
  },
};

/* ============================================================================
   Public API surface — mirror real endpoints. Replace bodies to go live.
   ========================================================================== */
export const api = {
  /* auth */
  async login(email: string, password: string): Promise<{ token: string; user: User }> {
    await wait(320);
    const rec = DEMO[email.toLowerCase()];
    if (!rec || rec.password !== password) throw new Error('Invalid email or password.');
    return { token: 'mock.' + btoa(email), user: rec.user };
  },
  async signup(input: { email: string; password: string; name: string; role: Role }) {
    await wait(360);
    if (DEMO[input.email.toLowerCase()]) throw new Error('Email already registered.');
    if (input.password.length < 6) throw new Error('Password must be at least 6 characters.');
    const user: User = {
      id: uid('u'),
      email: input.email,
      name: input.name.trim() || input.email.split('@')[0],
      role: input.role,
    };
    return { token: 'mock.' + btoa(input.email), user };
  },

  /* reads */
  async getKpis(): Promise<FleetKpis> {
    await wait();
    return computeKpis();
  },
  async getEquipment(): Promise<Equipment[]> {
    await wait();
    return structuredClone(state.equipment);
  },
  async getSites(): Promise<Site[]> {
    await wait();
    return structuredClone(state.sites).sort((a, b) => b.avgUtil7d - a.avgUtil7d);
  },
  async getFaults(): Promise<FaultEvent[]> {
    await wait();
    return structuredClone(state.faults);
  },
  async getAnomalies(): Promise<Anomaly[]> {
    await wait();
    return structuredClone(state.anomalies);
  },
  async getReallocations(): Promise<ReallocationRec[]> {
    await wait();
    return structuredClone(state.reallocations);
  },
  async getScans(): Promise<ScanEvent[]> {
    await wait();
    return structuredClone(state.scans);
  },
  async getTrends(): Promise<TrendPoint[]> {
    await wait();
    return structuredClone(state.trends);
  },
  async getCosts(): Promise<CostSlice[]> {
    await wait();
    return structuredClone(state.costs);
  },
  async getForecast(): Promise<ForecastPoint[]> {
    await wait();
    return structuredClone(state.forecast);
  },
  async getQueue(): Promise<QueueRequest[]> {
    await wait();
    return structuredClone(state.queue);
  },

  /* writes */
  async acknowledgeFault(id: string): Promise<void> {
    await wait(200);
    const f = state.faults.find((x) => x.id === id);
    if (f) f.acknowledged = true;
    emit();
  },
  async respondReallocation(id: string, accept: boolean): Promise<void> {
    await wait(220);
    const r = state.reallocations.find((x) => x.id === id);
    if (r) r.status = accept ? 'accepted' : 'declined';
    emit();
  },
  async updateQueue(id: string, status: QueueRequest['status']): Promise<void> {
    await wait(180);
    const q = state.queue.find((x) => x.id === id);
    if (q) q.status = status;
    emit();
  },

  /* realtime — swap for a WebSocket subscription */
  subscribe(fn: Listener): () => void {
    listeners.add(fn);
    ensureLive();
    return () => listeners.delete(fn);
  },
  snapshot() {
    return {
      equipment: structuredClone(state.equipment),
      sites: structuredClone(state.sites),
      faults: structuredClone(state.faults),
      scans: structuredClone(state.scans),
      kpis: computeKpis(),
    };
  },
};

export type Snapshot = ReturnType<typeof api.snapshot>;

// Haversine distance and net-benefit calculator — shared by cost_optimizer and agent endpoint.
const EARTH_R_KM = 6371;
const TRANSPORT_SPEED_KMH = 40;
const TRANSPORT_COST_PER_HR = 85.0;
const FUEL_COST_PER_KM = 0.45;
const FORECAST_DAYS = 7;

export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R_KM * Math.asin(Math.sqrt(a));
}

export function computeNetBenefit({ fromLat, fromLon, toLat, toLon, dailyRate, currentUtilPct, targetUtilPct }) {
  const distKm = haversineKm(fromLat, fromLon, toLat, toLon);
  const travelHrs = distKm / TRANSPORT_SPEED_KMH;
  const transportCost = travelHrs * TRANSPORT_COST_PER_HR + distKm * FUEL_COST_PER_KM;
  const utilDeltaPct = Math.max(0, targetUtilPct - currentUtilPct);
  const revenueGainPerDay = (utilDeltaPct / 100) * dailyRate;
  const projectedGain = revenueGainPerDay * FORECAST_DAYS;
  const netBenefit = projectedGain - transportCost;
  return { distKm: Math.round(distKm), transportCost: Math.round(transportCost), projectedGain: Math.round(projectedGain), netBenefit: Math.round(netBenefit) };
}

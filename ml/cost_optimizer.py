#!/usr/bin/env python3
"""
Cost Optimizer — haversine-based reallocation scoring.
Matches idle assets to high-demand sites. Writes pending reallocation_recommendations.
"""

import math
import os
from pathlib import Path

from dotenv import load_dotenv
import psycopg2

ROOT_DIR = Path(__file__).parent.parent
load_dotenv(ROOT_DIR / '.env')

TRANSPORT_SPEED_KMH = 40
TRANSPORT_COST_PER_HR = 85.0
FUEL_COST_PER_KM = 0.45
SHIFT_HRS = 10.0
FORECAST_DAYS = 7


def get_conn():
    return psycopg2.connect(
        host=os.getenv('PGHOST', 'localhost'),
        port=int(os.getenv('PGPORT', 5432)),
        dbname=os.getenv('PGDATABASE', 'assetpulse'),
        user=os.getenv('PGUSER', ''),
        password=os.getenv('PGPASSWORD') or None,
    )


def haversine(lat1, lon1, lat2, lon2):
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (math.sin(dlat / 2) ** 2
         + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2))
         * math.sin(dlon / 2) ** 2)
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def main():
    conn = get_conn()
    cur = conn.cursor()

    # ---- Idle available equipment ------------------------------------------
    cur.execute("""
        SELECT e.equipment_id, e.type, e.daily_rate,
               e.current_latitude::float, e.current_longitude::float,
               NULL AS site_id, 1.0 AS avg_idle
          FROM equipment e
         WHERE e.status = 'available'
           AND e.current_latitude IS NOT NULL
    """)
    idle_assets = [
        dict(zip(['equipment_id', 'type', 'daily_rate', 'lat', 'lon', 'site_id', 'avg_idle'], r))
        for r in cur.fetchall()
    ]

    # ---- Rented equipment with 3+ high-idle days in the last 5 telemetry rows -
    cur.execute("""
        WITH recent AS (
            SELECT equipment_id, idle_hrs,
                   ROW_NUMBER() OVER (PARTITION BY equipment_id ORDER BY date DESC) AS rn
              FROM telemetry_daily
             WHERE date > CURRENT_DATE - 7
        ),
        high_idle AS (
            SELECT equipment_id,
                   COUNT(*)        AS high_days,
                   AVG(idle_hrs)   AS avg_idle
              FROM recent
             WHERE rn <= 5 AND idle_hrs > 6
             GROUP BY equipment_id
            HAVING COUNT(*) >= 3
        )
        SELECT e.equipment_id, e.type, e.daily_rate,
               e.current_latitude::float, e.current_longitude::float,
               act.site_id, h.avg_idle
          FROM equipment e
          JOIN high_idle h ON h.equipment_id = e.equipment_id
          LEFT JOIN LATERAL (
              SELECT site_id FROM rentals
               WHERE equipment_id = e.equipment_id AND status = 'active'
               ORDER BY check_in_date DESC LIMIT 1
          ) act ON true
         WHERE e.status = 'rented'
           AND e.current_latitude IS NOT NULL
    """)
    idle_assets += [
        dict(zip(['equipment_id', 'type', 'daily_rate', 'lat', 'lon', 'site_id', 'avg_idle'], r))
        for r in cur.fetchall()
    ]

    # ---- High-demand targets from demand_scores ----------------------------
    cur.execute("""
        SELECT ds.site_id, ds.equipment_type, ds.demand_score,
               s.name AS site_name, s.latitude::float, s.longitude::float
          FROM demand_scores ds
          JOIN sites s ON s.site_id = ds.site_id
         WHERE ds.demand_score >= 1.5
           AND ds.month >= DATE_TRUNC('month', CURRENT_DATE)
         ORDER BY ds.demand_score DESC
    """)
    demand_targets = [
        dict(zip(['site_id', 'equipment_type', 'demand_score', 'site_name', 'lat', 'lon'], r))
        for r in cur.fetchall()
    ]

    # Site name lookup
    cur.execute("SELECT site_id, name FROM sites")
    site_names = {r[0]: r[1] for r in cur.fetchall()}

    # ---- Clear old pending recommendations --------------------------------
    cur.execute("DELETE FROM reallocation_recommendations WHERE status = 'pending'")

    if not demand_targets:
        conn.commit()
        print("No high-demand sites found. Run demand forecast first.", flush=True)
        cur.close()
        conn.close()
        return

    matched_assets = set()
    matched_demands = set()
    recommendations = []

    # Pass 1: zero-distance (already at site) reassignments
    for demand in demand_targets:
        for asset in idle_assets:
            if asset['equipment_id'] in matched_assets:
                continue
            if asset['type'] != demand['equipment_type']:
                continue
            if asset['site_id'] != demand['site_id']:
                continue
            idle_cost_saved = float(asset['avg_idle']) * (float(asset['daily_rate']) / SHIFT_HRS) * FORECAST_DAYS
            matched_assets.add(asset['equipment_id'])
            matched_demands.add((demand['site_id'], demand['equipment_type']))
            recommendations.append((
                asset['equipment_id'], asset['site_id'], demand['site_id'],
                0.0, round(idle_cost_saved, 2),
                (f"On-site reassignment: {asset['equipment_id']} ({asset['type']}) "
                 f"already at {demand['site_name']} — zero transport cost. "
                 f"Estimated idle cost avoided: ${idle_cost_saved:.0f} over {FORECAST_DAYS} days."),
                'pending',
            ))

    # Pass 2: cross-site matching by net benefit
    candidates = []
    for demand in demand_targets:
        if (demand['site_id'], demand['equipment_type']) in matched_demands:
            continue
        for asset in idle_assets:
            if asset['equipment_id'] in matched_assets:
                continue
            if asset['type'] != demand['equipment_type']:
                continue
            if asset['site_id'] == demand['site_id']:
                continue
            dist_km = haversine(asset['lat'], asset['lon'], demand['lat'], demand['lon'])
            travel_hrs = dist_km / TRANSPORT_SPEED_KMH
            transfer_cost = travel_hrs * TRANSPORT_COST_PER_HR + dist_km * FUEL_COST_PER_KM
            idle_cost_per_day = float(asset['avg_idle']) * (float(asset['daily_rate']) / SHIFT_HRS)
            idle_cost_saved = idle_cost_per_day * FORECAST_DAYS
            net_benefit = idle_cost_saved - transfer_cost
            if net_benefit > 0:
                from_name = site_names.get(asset['site_id'], asset['site_id'] or 'Dealer Yard')
                candidates.append({
                    'asset': asset, 'demand': demand,
                    'dist_km': dist_km, 'travel_hrs': travel_hrs,
                    'transfer_cost': transfer_cost,
                    'idle_cost_saved': idle_cost_saved,
                    'net_benefit': net_benefit,
                    'from_name': from_name,
                })

    candidates.sort(key=lambda c: c['net_benefit'], reverse=True)

    for c in candidates:
        asset = c['asset']
        demand = c['demand']
        if asset['equipment_id'] in matched_assets:
            continue
        if (demand['site_id'], demand['equipment_type']) in matched_demands:
            continue
        matched_assets.add(asset['equipment_id'])
        matched_demands.add((demand['site_id'], demand['equipment_type']))
        transport_mins = int(c['travel_hrs'] * 60)
        recommendations.append((
            asset['equipment_id'], asset['site_id'], demand['site_id'],
            round(c['dist_km'], 1), round(c['net_benefit'], 2),
            (f"Relocate {asset['equipment_id']} ({asset['type']}) from {c['from_name']} "
             f"to {demand['site_name']} ({c['dist_km']:.1f} km, ~{transport_mins} min). "
             f"Idle cost avoided: ${c['idle_cost_saved']:.0f}. "
             f"Transport cost: ${c['transfer_cost']:.0f}. "
             f"Net saving: ${c['net_benefit']:.0f}."),
            'pending',
        ))

    for rec in recommendations:
        cur.execute("""
            INSERT INTO reallocation_recommendations
                (equipment_id, from_site_id, to_site_id, distance_km, net_benefit, reasoning, status)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, rec)

    conn.commit()
    print(f"Optimization complete: {len(recommendations)} recommendations written.", flush=True)
    cur.close()
    conn.close()


if __name__ == '__main__':
    main()

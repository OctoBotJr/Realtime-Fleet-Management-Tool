#!/usr/bin/env python3
"""
Demand Forecast — exponential smoothing (alpha=0.5) on rental history.
Reads rentals, writes next-month demand_score per (equipment_type, site_id).
"""

import os
from collections import defaultdict
from datetime import date
from pathlib import Path

from dotenv import load_dotenv
import psycopg2
from psycopg2.extras import execute_batch

ROOT_DIR = Path(__file__).parent.parent
load_dotenv(ROOT_DIR / '.env')

ALPHA = 0.5


def get_conn():
    return psycopg2.connect(
        host=os.getenv('PGHOST', 'localhost'),
        port=int(os.getenv('PGPORT', 5432)),
        dbname=os.getenv('PGDATABASE', 'assetpulse'),
        user=os.getenv('PGUSER', ''),
        password=os.getenv('PGPASSWORD') or None,
    )


def next_month_first():
    today = date.today()
    m = today.month
    y = today.year
    return date(y + (1 if m == 12 else 0), (m % 12) + 1, 1)


def main():
    conn = get_conn()
    cur = conn.cursor()

    cur.execute("""
        SELECT e.type, r.site_id,
               DATE_TRUNC('month', r.check_in_date)::date AS month,
               COUNT(*) AS rental_count
          FROM rentals r
          JOIN equipment e ON e.equipment_id = r.equipment_id
         WHERE r.site_id IS NOT NULL
           AND r.check_in_date IS NOT NULL
         GROUP BY e.type, r.site_id, DATE_TRUNC('month', r.check_in_date)
         ORDER BY e.type, r.site_id, month
    """)

    history = defaultdict(list)
    for equip_type, site_id, month, count in cur.fetchall():
        history[(equip_type, site_id)].append((month, int(count)))

    target_month = next_month_first()
    scores = []
    for (equip_type, site_id), monthly_data in history.items():
        smoothed = 0.0
        for _, count in sorted(monthly_data):
            smoothed = ALPHA * count + (1 - ALPHA) * smoothed
        scores.append((site_id, equip_type, target_month, round(smoothed, 4)))

    cur.execute("DELETE FROM demand_scores WHERE month = %s", (target_month,))
    execute_batch(cur, """
        INSERT INTO demand_scores (site_id, equipment_type, month, demand_score)
        VALUES (%s, %s, %s, %s)
        ON CONFLICT (site_id, equipment_type, month) DO UPDATE
          SET demand_score = EXCLUDED.demand_score
    """, scores)

    conn.commit()
    high = sum(1 for *_, s in scores if s >= 1.5)
    print(f"Forecast complete: {len(scores)} (type, site) pairs. "
          f"High demand (≥1.5): {high}. Target month: {target_month}.", flush=True)

    cur.close()
    conn.close()


if __name__ == '__main__':
    main()

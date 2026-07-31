"""
Isolation Forest anomaly detection — separate detection path from downtime_predictor.py.
Writes anomaly_type='ml_flagged' with detection_method='isolation_forest' in details JSON.
Run standalone: python3 services/isolation_forest_anomalies.py
"""

import os
import sys
import json
import numpy as np
import psycopg2
from psycopg2.extras import RealDictCursor
from datetime import date

try:
    from sklearn.ensemble import IsolationForest
    from sklearn.preprocessing import StandardScaler
except ImportError:
    print("sklearn not installed: pip3 install scikit-learn", file=sys.stderr)
    sys.exit(1)

FEATURES = ['engine_hrs', 'idle_hrs', 'fuel_burn_liters']
CONTAMINATION = 0.05  # ~5% of readings flagged as anomalous

def get_conn():
    return psycopg2.connect(
        host=os.getenv('PGHOST', 'localhost'),
        port=int(os.getenv('PGPORT', 5432)),
        dbname=os.getenv('PGDATABASE', 'assetpulse'),
        user=os.getenv('PGUSER', ''),
        password=os.getenv('PGPASSWORD', ''),
        cursor_factory=RealDictCursor,
    )

def run():
    conn = get_conn()
    cur = conn.cursor()

    # Fetch recent telemetry (last 30 days) per equipment
    cur.execute("""
        SELECT td.equipment_id, td.date,
               td.engine_hrs, td.idle_hrs, td.fuel_burn_liters,
               e.type AS equipment_type, e.manufacturer_threshold_hrs
          FROM telemetry_daily td
          JOIN equipment e ON e.equipment_id = td.equipment_id
         WHERE td.date >= CURRENT_DATE - 30
           AND td.engine_hrs IS NOT NULL
         ORDER BY td.equipment_id, td.date
    """)
    rows = cur.fetchall()

    if not rows:
        print("No telemetry rows found.")
        return

    # Build feature matrix
    ids = [r['equipment_id'] for r in rows]
    X = np.array([[float(r['engine_hrs'] or 0), float(r['idle_hrs'] or 0), float(r['fuel_burn_liters'] or 0)] for r in rows])

    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)

    clf = IsolationForest(n_estimators=100, contamination=CONTAMINATION, random_state=42)
    preds = clf.fit_predict(X_scaled)  # -1 = anomaly, 1 = normal
    scores = clf.decision_function(X_scaled)  # lower = more anomalous

    flagged = []
    for i, (pred, score) in enumerate(zip(preds, scores)):
        if pred == -1:
            r = rows[i]
            # Map anomaly score to severity: score < -0.15 → high, < -0.05 → medium, else low
            severity = 'high' if score < -0.15 else ('medium' if score < -0.05 else 'low')
            idle_ratio = float(r['idle_hrs'] or 0) / max(float(r['engine_hrs'] or 1), 0.1)
            top_factor = 'idle_ratio' if idle_ratio > 0.6 else ('fuel_burn' if float(r['fuel_burn_liters'] or 0) > 100 else 'engine_hrs')
            flagged.append({
                'equipment_id': r['equipment_id'],
                'equipment_type': r['equipment_type'],
                'date': str(r['date']),
                'severity': severity,
                'score': round(float(score), 4),
                'top_factor': top_factor,
                'engine_hrs': float(r['engine_hrs'] or 0),
                'idle_hrs': float(r['idle_hrs'] or 0),
                'fuel_burn_liters': float(r['fuel_burn_liters'] or 0),
            })

    print(f"Isolation Forest: {len(rows)} readings → {len(flagged)} anomalies flagged")

    inserted = 0
    for f in flagged:
        # Only insert if no existing unresolved ml_flagged anomaly for this equipment
        cur.execute(
            "SELECT 1 FROM anomalies WHERE equipment_id=$1 AND anomaly_type='ml_flagged' AND resolved=false LIMIT 1",
            [f['equipment_id']],
        )
        if cur.fetchone():
            continue

        details = json.dumps({
            'detection_method': 'isolation_forest',
            'anomaly_score': f['score'],
            'top_factor': f['top_factor'],
            'engine_hrs': f['engine_hrs'],
            'idle_hrs': f['idle_hrs'],
            'fuel_burn_liters': f['fuel_burn_liters'],
            'date_flagged': f['date'],
            'risk_prob': max(0, min(1, (-f['score'] + 0.1) * 3)),
            'risk_level': f['severity'].capitalize(),
            'recommendation': 'Inspect engine and fuel system — Isolation Forest detected unusual operating pattern.',
        })
        cur.execute(
            """INSERT INTO anomalies (equipment_id, anomaly_type, severity, details)
               VALUES (%s, 'ml_flagged', %s, %s)""",
            [f['equipment_id'], f['severity'], details],
        )
        inserted += 1

    conn.commit()
    cur.close()
    conn.close()
    print(f"Inserted {inserted} new ml_flagged anomalies via Isolation Forest.")

if __name__ == '__main__':
    run()

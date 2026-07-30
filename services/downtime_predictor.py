#!/usr/bin/env python3
"""
Downtime Predictor — XGBoost classifier (with rule-based fallback).
Reads telemetry + maintenance history, writes ml_flagged anomalies for
currently-rented equipment.

Usage:
  python3 services/downtime_predictor.py            # infer (retrain if no pkl)
  python3 services/downtime_predictor.py --retrain  # force retrain
"""

import json
import os
import pickle
import sys
import warnings
from datetime import timedelta
from pathlib import Path

import numpy as np
import pandas as pd
from dotenv import load_dotenv
import psycopg2

warnings.filterwarnings('ignore')
ROOT_DIR = Path(__file__).parent.parent
load_dotenv(ROOT_DIR / '.env')
MODEL_PATH = Path(__file__).parent / 'downtime_model.pkl'

TYPE_ENC = {
    'Excavator': 0, 'Bulldozer': 1, 'Crane': 2,
    'Grader': 3, 'Loader': 4, 'Compactor': 5,
}
FEATURES = [
    'engine_hrs', 'idle_hrs', 'days_since_last_maintenance',
    'engine_hrs_7d_avg', 'consecutive_high_load_days',
    'equipment_type_encoded', 'total_rental_days_so_far',
]
TOP_FACTOR_LABELS = {
    'consecutive_high_load_days': 'Consecutive high-load operation',
    'days_since_last_maintenance': 'Overdue maintenance interval',
    'engine_hrs_7d_avg': 'Sustained heavy usage',
    'total_rental_days_so_far': 'Extended deployment duration',
    'engine_hrs': 'High single-day engine hours',
}


def get_conn():
    return psycopg2.connect(
        host=os.getenv('PGHOST', 'localhost'),
        port=int(os.getenv('PGPORT', 5432)),
        dbname=os.getenv('PGDATABASE', 'assetpulse'),
        user=os.getenv('PGUSER', ''),
        password=os.getenv('PGPASSWORD') or None,
    )


def load_data(cur):
    cur.execute("""
        SELECT t.equipment_id, t.date, t.engine_hrs, t.idle_hrs,
               e.manufacturer_threshold_hrs, e.type,
               COALESCE(rd.total_days, 0) AS total_rental_days_so_far
          FROM telemetry_daily t
          JOIN equipment e ON e.equipment_id = t.equipment_id
          LEFT JOIN (
              SELECT equipment_id, SUM(COALESCE(rental_days, 0)) AS total_days
                FROM rentals
               GROUP BY equipment_id
          ) rd ON rd.equipment_id = t.equipment_id
         ORDER BY t.equipment_id, t.date
    """)
    cols = ['equipment_id', 'date', 'engine_hrs', 'idle_hrs',
            'manufacturer_threshold_hrs', 'type', 'total_rental_days_so_far']
    df = pd.DataFrame(cur.fetchall(), columns=cols)
    for c in ['engine_hrs', 'idle_hrs', 'manufacturer_threshold_hrs', 'total_rental_days_so_far']:
        df[c] = pd.to_numeric(df[c], errors='coerce').fillna(0)
    df['date'] = pd.to_datetime(df['date'])
    return df


def load_maintenance(cur):
    cur.execute("""
        SELECT equipment_id, DATE(start_time) AS maint_date, event_type
          FROM maintenance_log
         ORDER BY equipment_id, maint_date
    """)
    df = pd.DataFrame(cur.fetchall(), columns=['equipment_id', 'maint_date', 'event_type'])
    if not df.empty:
        df['maint_date'] = pd.to_datetime(df['maint_date'])
    return df


def build_features(df, maint_df):
    df = df.sort_values(['equipment_id', 'date']).copy()
    df['engine_hrs_7d_avg'] = (
        df.groupby('equipment_id')['engine_hrs']
        .transform(lambda x: x.rolling(7, min_periods=1).mean())
    )
    df['above_threshold'] = df['engine_hrs'] > df['manufacturer_threshold_hrs']
    df['consecutive_high_load_days'] = (
        df.groupby('equipment_id')['above_threshold']
        .transform(lambda x: x.rolling(7, min_periods=1).sum())
    )
    df['equipment_type_encoded'] = df['type'].map(TYPE_ENC).fillna(0).astype(int)

    # days_since_last_maintenance: per-equipment backward search
    if not maint_df.empty:
        maint_by_eq = maint_df.groupby('equipment_id')['maint_date'].apply(list).to_dict()

        def days_since(row):
            dates = maint_by_eq.get(row['equipment_id'], [])
            prev = [d for d in dates if d <= row['date']]
            return float((row['date'] - max(prev)).days) if prev else np.nan

        df['days_since_last_maintenance'] = df.apply(days_since, axis=1)
    else:
        df['days_since_last_maintenance'] = np.nan

    return df


def add_labels(df, maint_df):
    breakdowns = maint_df[maint_df['event_type'] == 'breakdown'][['equipment_id', 'maint_date']].copy()
    if breakdowns.empty:
        df['had_breakdown_within_7_days'] = 0
        return df

    bd_by_eq = {}
    for _, row in breakdowns.iterrows():
        bd_by_eq.setdefault(row['equipment_id'], []).append(row['maint_date'])

    def label_row(row):
        bds = bd_by_eq.get(row['equipment_id'], [])
        dt = row['date']
        return int(any(timedelta(0) <= (bd - dt) <= timedelta(days=7) for bd in bds))

    df['had_breakdown_within_7_days'] = df.apply(label_row, axis=1)
    return df


def rule_risk(row):
    thr = float(row.get('manufacturer_threshold_hrs', 10) or 10)
    risk = 0.0
    if row.get('consecutive_high_load_days', 0) >= 5:
        risk += 0.40
    if row.get('engine_hrs_7d_avg', 0) > thr:
        risk += 0.25
    if row.get('days_since_last_maintenance', 999) > 30:
        risk += 0.20
    if row.get('engine_hrs', 0) > thr * 1.2:
        risk += 0.15
    return min(round(risk, 3), 0.95)


def top_factor(row):
    thr = float(row.get('manufacturer_threshold_hrs', 10) or 10)
    factors = {
        'consecutive_high_load_days': min(1.0, row.get('consecutive_high_load_days', 0) / 7.0),
        'days_since_last_maintenance': min(1.0, row.get('days_since_last_maintenance', 0) / 60.0),
        'engine_hrs_7d_avg': row.get('engine_hrs_7d_avg', 0) / max(thr, 0.01),
        'total_rental_days_so_far': min(1.0, row.get('total_rental_days_so_far', 0) / 90.0),
        'engine_hrs': row.get('engine_hrs', 0) / max(thr, 0.01),
    }
    return max(factors, key=factors.get)


def main():
    retrain = '--retrain' in sys.argv
    conn = get_conn()
    cur = conn.cursor()

    tel_df = load_data(cur)
    maint_df = load_maintenance(cur)

    if tel_df.empty:
        print("No telemetry data. Exiting.", flush=True)
        conn.close()
        return

    tel_df = build_features(tel_df, maint_df)
    tel_df = add_labels(tel_df, maint_df)

    model = None
    use_xgb = False

    # ---- Training -----------------------------------------------------------
    if not maint_df.empty:
        train_df = tel_df.dropna(subset=['days_since_last_maintenance']).copy()
        pos = int(train_df['had_breakdown_within_7_days'].sum()) if not train_df.empty else 0

        if (not MODEL_PATH.exists() or retrain) and len(train_df) >= 20 and pos >= 3:
            try:
                from xgboost import XGBClassifier
                from sklearn.model_selection import train_test_split
                from sklearn.metrics import classification_report

                X = train_df[FEATURES].fillna(999)
                y = train_df['had_breakdown_within_7_days']
                scale = max(1, (len(y) - pos) / pos)

                X_tr, X_te, y_tr, y_te = train_test_split(
                    X, y, test_size=0.2, random_state=42,
                    stratify=y if pos >= 5 else None,
                )
                model = XGBClassifier(
                    n_estimators=100, max_depth=4, learning_rate=0.1,
                    scale_pos_weight=scale, random_state=42,
                    eval_metric='logloss',
                )
                model.fit(X_tr, y_tr, eval_set=[(X_te, y_te)], verbose=False)
                MODEL_PATH.write_bytes(pickle.dumps(model))
                report = classification_report(y_te, model.predict(X_te), zero_division=0)
                print(f"XGBoost trained: {len(train_df)} rows, {pos} positives.\n{report}", flush=True)
                use_xgb = True
            except Exception as exc:
                print(f"XGBoost training failed ({exc}). Using rule-based.", flush=True)
        elif MODEL_PATH.exists() and not retrain:
            try:
                model = pickle.loads(MODEL_PATH.read_bytes())
                use_xgb = True
                print("Loaded existing XGBoost model.", flush=True)
            except Exception as exc:
                print(f"Model load failed ({exc}). Using rule-based.", flush=True)
        else:
            print(f"Insufficient positives ({pos}). Using rule-based predictions.", flush=True)

    # ---- Inference on currently-rented equipment ----------------------------
    cur.execute("""
        SELECT e.equipment_id, e.manufacturer_threshold_hrs, e.type, act.site_id
          FROM equipment e
          LEFT JOIN LATERAL (
              SELECT site_id FROM rentals
               WHERE equipment_id = e.equipment_id AND status = 'active'
               ORDER BY check_in_date DESC LIMIT 1
          ) act ON true
         WHERE e.status = 'rented'
    """)
    rented = {r[0]: {'threshold': float(r[1] or 10), 'type': r[2], 'site_id': r[3]}
              for r in cur.fetchall()}

    latest = (tel_df[tel_df['equipment_id'].isin(rented)]
              .sort_values('date')
              .groupby('equipment_id')
              .last()
              .reset_index())

    cur.execute("DELETE FROM anomalies WHERE anomaly_type = 'ml_flagged' AND resolved = false")

    inserted = 0
    for _, row in latest.iterrows():
        row_dict = row.to_dict()
        row_dict['manufacturer_threshold_hrs'] = rented[row['equipment_id']]['threshold']

        if use_xgb and model is not None:
            feat = np.array([row_dict.get(f, 999) if row_dict.get(f) is not None
                             else 999 for f in FEATURES]).reshape(1, -1)
            risk_prob = float(model.predict_proba(feat)[0][1])
        else:
            risk_prob = rule_risk(row_dict)

        if risk_prob >= 0.7:
            risk_level, severity, rec = (
                'High Risk', 'high', 'Schedule maintenance inspection within 48 hours'
            )
        elif risk_prob >= 0.4:
            risk_level, severity, rec = (
                'Moderate Risk', 'medium', 'Monitor closely — plan inspection this week'
            )
        else:
            risk_level, severity, rec = (
                'Low Risk', 'low', 'No immediate action — continue monitoring'
            )

        tf = top_factor(row_dict)
        details = json.dumps({
            'risk_prob': round(risk_prob, 3),
            'risk_level': risk_level,
            'top_factor': tf,
            'top_factor_label': TOP_FACTOR_LABELS.get(tf, tf),
            'recommendation': rec,
        })
        cur.execute("""
            INSERT INTO anomalies (equipment_id, anomaly_type, severity, details, resolved)
            VALUES (%s, 'ml_flagged', %s, %s, false)
        """, (row['equipment_id'], severity, details))
        inserted += 1

    conn.commit()
    mode = 'XGBoost' if use_xgb else 'rule-based'
    print(f"Predictions written ({mode}): {inserted} equipment scored.", flush=True)
    cur.close()
    conn.close()


if __name__ == '__main__':
    main()

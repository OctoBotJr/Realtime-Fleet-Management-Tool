import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { usePoll, money, num, get, patch, post } from "../api.js";
import {
  ANOMALY_LABELS,
  ANOMALY_SUBTEXT,
  SEVERITY_MAP,
} from "../lib/labels.js";
import DataTable from "../components/DataTable.jsx";
import StatusDot from "../components/StatusDot.jsx";
import CarbonEmissions from "../components/CarbonEmissions.jsx";

// ---- Alerts panel (severity-grouped) ----------------------------------------
function AlertsPanel({ anomalies }) {
  const groups = useMemo(() => {
    const order = ["high", "medium", "low"];
    return order
      .map((sev) => ({
        sev,
        items: anomalies.filter((a) => a.severity === sev),
      }))
      .filter((g) => g.items.length > 0);
  }, [anomalies]);

  const totalCounts = { high: 0, medium: 0, low: 0 };
  anomalies.forEach((a) => {
    totalCounts[a.severity] = (totalCounts[a.severity] || 0) + 1;
  });

  if (!anomalies.length)
    return <div className="panel__body muted">No active alerts.</div>;

  return (
    <div style={{ maxHeight: 360, overflowY: "auto" }}>
      <div
        style={{
          display: "flex",
          gap: 10,
          padding: "8px 12px",
          borderBottom: "1px solid var(--cat-steel)",
          flexWrap: "wrap",
          position: "sticky",
          top: 0,
          background: "var(--cat-charcoal)",
          zIndex: 1,
        }}
      >
        {[
          { sev: "high", label: "Critical" },
          { sev: "medium", label: "Attention" },
          { sev: "low", label: "Monitor" },
        ].map(({ sev, label }) =>
          totalCounts[sev] ? (
            <span
              key={sev}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 5,
                fontSize: 12,
              }}
            >
              <span className={`dot ${SEVERITY_MAP[sev].dotClass}`} />
              <span className="data" style={{ fontWeight: 600 }}>
                {totalCounts[sev]}
              </span>
              <span className="muted">{label}</span>
            </span>
          ) : null,
        )}
      </div>
      {groups.map(({ sev, items }, gi) => {
        const sm = SEVERITY_MAP[sev];
        return (
          <div key={sev}>
            {gi > 0 && (
              <div style={{ height: 1, background: "var(--cat-steel)" }} />
            )}
            <div className="alert-group__header">
              <span className={`dot ${sm.dotClass}`} />
              <span className="lbl" style={{ color: sm.color }}>
                {sm.label}
              </span>
              <span className="lbl" style={{ marginLeft: 4 }}>
                ({items.length})
              </span>
            </div>
            {items.slice(0, 25).map((a) => (
              <div key={a.anomaly_id} className="alert-row">
                <span
                  className={`dot ${sm.dotClass}`}
                  style={{ marginTop: 3 }}
                />
                <span className="alert-row__id">{a.equipment_id}</span>
                <div className="alert-row__body">
                  <div className="alert-row__name">
                    {ANOMALY_LABELS[a.anomaly_type] || a.anomaly_type}
                  </div>
                  <div className="alert-row__sub">
                    {ANOMALY_SUBTEXT[a.anomaly_type] || a.details}
                  </div>
                </div>
                <span
                  className="lbl"
                  style={{ color: sm.color, whiteSpace: "nowrap" }}
                >
                  {sm.label}
                </span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

// ---- Diagnostics panel -------------------------------------------------------
function DiagnosticsPanel({ faults, onAck }) {
  if (!faults.length)
    return <div className="panel__body muted">No unnotified fault events.</div>;
  return (
    <div style={{ maxHeight: 360, overflowY: "auto" }}>
      {faults.slice(0, 25).map((f) => (
        <div key={f.fault_id} className="alert-row">
          <span className="dot dot--critical" style={{ marginTop: 3 }} />
          <span className="alert-row__id">{f.equipment_id}</span>
          <div className="alert-row__body">
            <div className="alert-row__name" style={{ fontSize: 13 }}>
              {f.description}
            </div>
            <div className="alert-row__sub">
              CID {f.cid} · FMI {f.fmi} · {f.eid}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span className="badge">FAULT</span>
            <button
              className="btn btn--ghost"
              style={{ padding: "2px 8px", fontSize: 10 }}
              onClick={() => onAck(f.fault_id)}
            >
              ACK
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ---- RFID Simulator panel ---------------------------------------------------
function RfidPanel() {
  const equipment = usePoll("/api/equipment", 120000);
  const equipList = (equipment.data || []).slice(0, 30);
  const [rfidTag, setRfidTag] = useState("");
  const [equipmentId, setEquipmentId] = useState("");
  const [action, setAction] = useState("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [scanLog, setScanLog] = useState([]); // {id, result, ts, error}

  // Derived: current operator assigned per equipment (last login wins, logout clears)
  const currentAssignments = useMemo(() => {
    const m = {};
    for (const entry of scanLog) {
      if (!entry.result) continue;
      if (entry.result.action === "login") {
        m[entry.result.equipment_id] = entry.result;
      } else if (entry.result.action === "logout") {
        delete m[entry.result.equipment_id];
      }
    }
    return m;
  }, [scanLog]);

  const scan = async () => {
    if (!rfidTag.trim()) {
      setError("Enter an RFID tag.");
      return;
    }
    if (!equipmentId) {
      setError("Select equipment.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await post("/api/rfid/scan", {
        rfid_tag: rfidTag.trim(),
        equipment_id: equipmentId,
        action,
      });
      setScanLog((prev) => [
        { id: Date.now(), result: data, ts: new Date() },
        ...prev,
      ]);
      setRfidTag("");
    } catch (err) {
      const msg = err.message;
      setError(msg);
      setScanLog((prev) => [
        {
          id: Date.now(),
          error: msg,
          rfid_tag: rfidTag.trim(),
          equipment_id: equipmentId,
          action,
          ts: new Date(),
        },
        ...prev,
      ]);
    } finally {
      setLoading(false);
    }
  };

  const activeCount = Object.keys(currentAssignments).length;

  return (
    <div className="panel" style={{ padding: "14px 16px" }}>
      {/* ── scan form ── */}
      <div
        style={{
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
          alignItems: "flex-end",
        }}
      >
        <div>
          <div className="lbl" style={{ marginBottom: 4 }}>
            RFID Tag
          </div>
          <input
            className="login-input"
            style={{ width: 160, padding: "6px 10px", fontSize: 13 }}
            placeholder="e.g. RFID-A1B2C3"
            value={rfidTag}
            onChange={(e) => setRfidTag(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && scan()}
          />
        </div>
        <div>
          <div className="lbl" style={{ marginBottom: 4 }}>
            Equipment
          </div>
          <select
            className="picker"
            value={equipmentId}
            onChange={(e) => setEquipmentId(e.target.value)}
          >
            <option value="">— select —</option>
            {equipList.map((e) => (
              <option key={e.equipment_id} value={e.equipment_id}>
                {e.equipment_id} · {e.type}
                {currentAssignments[e.equipment_id]
                  ? ` [${currentAssignments[e.equipment_id].operator_name}]`
                  : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <div className="lbl" style={{ marginBottom: 4 }}>
            Action
          </div>
          <select
            className="picker"
            value={action}
            onChange={(e) => setAction(e.target.value)}
          >
            <option value="login">Login</option>
            <option value="logout">Logout</option>
          </select>
        </div>
        <button
          className="btn btn--yellow"
          style={{ padding: "6px 16px" }}
          onClick={scan}
          disabled={loading}
        >
          {loading ? "Scanning…" : "Simulate Scan"}
        </button>
        {scanLog.length > 0 && (
          <button
            className="btn btn--ghost"
            style={{ padding: "6px 12px", fontSize: 11 }}
            onClick={() => setScanLog([])}
          >
            Clear Log
          </button>
        )}
      </div>

      {error && (
        <div className="err" style={{ marginTop: 8, fontSize: 12 }}>
          {error}
        </div>
      )}

      {/* ── active assignments summary ── */}
      {activeCount > 0 && (
        <div
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: "1px solid var(--cat-steel)",
          }}
        >
          <div className="lbl" style={{ marginBottom: 8 }}>
            Currently Assigned Operators ({activeCount})
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {Object.values(currentAssignments).map((r) => (
              <div
                key={r.equipment_id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  background: "rgba(61,139,95,0.12)",
                  border: "1px solid var(--status-good)",
                  borderRadius: 3,
                  padding: "6px 10px",
                  fontSize: 12,
                }}
              >
                <span className="dot dot--good" />
                <span className="data" style={{ fontWeight: 700 }}>
                  {r.equipment_id}
                </span>
                <span style={{ color: "var(--muted)", fontSize: 11 }}>
                  {r.equipment_type}
                </span>
                <span style={{ fontWeight: 600 }}>{r.operator_name}</span>
                <span
                  className="data"
                  style={{ color: "var(--muted)", fontSize: 11 }}
                >
                  {r.operator_id}
                </span>
                {r.auto_registered && (
                  <span
                    style={{
                      color: "var(--status-warning)",
                      fontSize: 10,
                      fontWeight: 700,
                    }}
                  >
                    NEW
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── scan event log ── */}
      {scanLog.length > 0 && (
        <div
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: "1px solid var(--cat-steel)",
          }}
        >
          <div className="lbl" style={{ marginBottom: 8 }}>
            Scan Event Log ({scanLog.length})
          </div>
          <div style={{ maxHeight: 280, overflowY: "auto" }}>
            <table className="grid" style={{ fontSize: 12 }}>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Action</th>
                  <th>Equipment</th>
                  <th>Type</th>
                  <th>Operator</th>
                  <th>RFID</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {scanLog.map((entry) => {
                  const isLogin = entry.result?.action === "login";
                  const isErr = !!entry.error;
                  return (
                    <tr key={entry.id} className={isErr ? "row--crit" : ""}>
                      <td
                        className="data"
                        style={{ fontSize: 11, whiteSpace: "nowrap" }}
                      >
                        {entry.ts.toLocaleTimeString("en-AU", {
                          hour12: false,
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </td>
                      <td>
                        {isErr ? (
                          <span
                            style={{
                              color: "var(--status-critical)",
                              fontWeight: 700,
                              fontSize: 10,
                            }}
                          >
                            ERROR
                          </span>
                        ) : isLogin ? (
                          <span
                            style={{
                              color: "var(--status-good)",
                              fontWeight: 700,
                              fontSize: 10,
                              letterSpacing: "0.05em",
                            }}
                          >
                            LOGIN
                          </span>
                        ) : (
                          <span
                            style={{
                              color: "var(--muted)",
                              fontWeight: 700,
                              fontSize: 10,
                              letterSpacing: "0.05em",
                            }}
                          >
                            LOGOUT
                          </span>
                        )}
                      </td>
                      <td className="data">
                        {entry.result?.equipment_id ||
                          entry.equipment_id ||
                          "—"}
                      </td>
                      <td style={{ color: "var(--muted)" }}>
                        {entry.result?.equipment_type || "—"}
                      </td>
                      <td>
                        {entry.result ? (
                          <span>
                            {entry.result.operator_name}
                            {entry.result.auto_registered && (
                              <span
                                style={{
                                  color: "var(--status-warning)",
                                  fontSize: 10,
                                  marginLeft: 5,
                                }}
                              >
                                NEW
                              </span>
                            )}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td
                        className="data"
                        style={{ color: "var(--muted)", fontSize: 11 }}
                      >
                        {entry.result?.rfid_tag || entry.rfid_tag || "—"}
                      </td>
                      <td
                        style={{
                          color: isErr
                            ? "var(--status-critical)"
                            : "var(--status-good)",
                          fontSize: 11,
                        }}
                      >
                        {isErr
                          ? entry.error.split("->")[1]?.trim() || "Failed"
                          : "OK"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {scanLog.length === 0 && (
        <div
          className="panel__body muted"
          style={{ marginTop: 12, fontSize: 12, padding: "8px 0" }}
        >
          No scans yet. Enter an RFID tag and click Simulate Scan to begin.
        </div>
      )}
    </div>
  );
}

// ---- Site Performance Ranking ------------------------------------------------
function SitePerformancePanel({ data }) {
  if (!data || !data.length)
    return <div className="panel__body muted">No site performance data.</div>;
  return (
    <div style={{ maxHeight: 400, overflowY: "auto" }}>
      {data.slice(0, 15).map((site) => {
        const usageColor =
          site.usage_label === "High Usage"
            ? "var(--status-good)"
            : site.usage_label === "Low Usage"
              ? "var(--status-critical)"
              : "var(--cat-yellow)";
        return (
          <div
            key={site.site_id}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 14px",
              borderBottom: "1px solid var(--cat-steel)",
            }}
          >
            <span
              className="data"
              style={{
                width: 24,
                color: "var(--muted)",
                fontSize: 11,
                flexShrink: 0,
              }}
            >
              #{site.rank}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 600,
                  fontSize: 13,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {site.site_name}
              </div>
              <div className="lbl" style={{ marginTop: 2 }}>
                {site.equipment_count} units · {site.avg_engine_hrs.toFixed(1)}{" "}
                eng hrs/day avg
              </div>
            </div>
            <div style={{ width: 120, flexShrink: 0 }}>
              <div
                style={{
                  height: 5,
                  background: "var(--cat-steel)",
                  borderRadius: 2,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${Math.min(site.avg_util_pct, 100)}%`,
                    height: "100%",
                    background: usageColor,
                    borderRadius: 2,
                  }}
                />
              </div>
              <div
                className="data"
                style={{ fontSize: 11, color: usageColor, marginTop: 3 }}
              >
                {site.avg_util_pct.toFixed(0)}%
              </div>
            </div>
            <span
              style={{
                color: usageColor,
                fontWeight: 700,
                fontSize: 11,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                width: 70,
                textAlign: "right",
                flexShrink: 0,
              }}
            >
              {site.usage_label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ---- Site deployment cards ---------------------------------------------------
function SiteGrid({ equipment, sites, geofence }) {
  const siteMap = useMemo(
    () => new Map(sites.map((s) => [s.site_id, s])),
    [sites],
  );
  const geoMap = useMemo(() => {
    const m = {};
    for (const g of geofence || []) {
      if (!m[g.site_id]) m[g.site_id] = { total: 0, out: 0 };
      m[g.site_id].total++;
      if (g.status === "out_of_range") m[g.site_id].out++;
    }
    return m;
  }, [geofence]);

  const bySite = useMemo(() => {
    const m = {};
    for (const e of equipment) {
      const key = e.site_id || "__unassigned__";
      if (!m[key]) m[key] = [];
      m[key].push(e);
    }
    return m;
  }, [equipment]);

  const entries = Object.entries(bySite).sort(([a], [b]) => {
    if (a === "__unassigned__") return 1;
    if (b === "__unassigned__") return -1;
    return a.localeCompare(b);
  });

  if (!entries.length) return <div className="muted">No deployment data.</div>;

  return (
    <div style={{ maxHeight: 420, overflowY: "auto", paddingRight: 4 }}>
      <div className="site-cards">
        {entries.map(([siteId, items]) => {
          const site = siteMap.get(siteId);
          const deployed = items.filter((e) => e.status === "rented").length;
          const available = items.filter(
            (e) => e.status === "available",
          ).length;
          const maintenance = items.filter(
            (e) => e.status === "maintenance",
          ).length;
          const avgUtil =
            items.reduce((a, e) => {
              const thr = Number(e.manufacturer_threshold_hrs) || 10;
              const epd = Number(e.engine_per_day) || 0;
              return a + Math.min(100, (epd / thr) * 100);
            }, 0) / (items.length || 1);
          const geo = geoMap[siteId];

          return (
            <div key={siteId} className="site-card">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                }}
              >
                <div className="site-card__name">
                  {site ? site.name : "Unassigned"}
                </div>
                {geo && geo.out > 0 && (
                  <span
                    className="geo-badge geo-badge--out"
                    title={`${geo.out} unit${geo.out !== 1 ? "s" : ""} outside geofence`}
                  >
                    {geo.out} OUT
                  </span>
                )}
                {geo && geo.out === 0 && (
                  <span
                    className="geo-badge geo-badge--in"
                    title="All units within geofence"
                  >
                    IN RANGE
                  </span>
                )}
              </div>
              {site && (
                <div className="site-card__coord">
                  {Number(site.latitude).toFixed(3)}°,{" "}
                  {Number(site.longitude).toFixed(3)}°
                </div>
              )}
              <div className="site-card__counts">
                {deployed > 0 && (
                  <span className="site-card__stat">
                    <span className="dot dot--warning" />
                    {deployed} Deployed
                  </span>
                )}
                {available > 0 && (
                  <span className="site-card__stat">
                    <span className="dot dot--good" />
                    {available} Available
                  </span>
                )}
                {maintenance > 0 && (
                  <span className="site-card__stat">
                    <span className="dot dot--critical" />
                    {maintenance} In Service
                  </span>
                )}
              </div>
              <div>
                <div className="util-bar" style={{ marginTop: 8 }}>
                  <div
                    className="util-bar__fill"
                    style={{ width: `${Math.round(avgUtil)}%` }}
                  />
                </div>
                <div className="lbl" style={{ marginTop: 4 }}>
                  Avg Utilization {Math.round(avgUtil)}%
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---- Equipment overview table ------------------------------------------------
const EQUIP_COLS = [
  {
    key: "equipment_id",
    label: "ID",
    render: (v) => <span className="data">{v}</span>,
  },
  { key: "type", label: "Type" },
  {
    key: "status",
    label: "Status",
    render: (v) => <StatusDot status={v} showLabel />,
  },
  {
    key: "site_id",
    label: "Site",
    render: (v) => (
      <span className="data">{v || <span className="muted">—</span>}</span>
    ),
  },
  {
    key: "engine_per_day",
    label: "Engine Hrs/Day",
    numeric: true,
    render: (v) => <span className="data">{v != null ? num(v, 2) : "—"}</span>,
  },
  {
    key: "idle_per_day",
    label: "Idle Hrs/Day",
    numeric: true,
    render: (v) => <span className="data">{v != null ? num(v, 2) : "—"}</span>,
  },
  {
    key: "utilization_yield",
    label: "Util %",
    numeric: true,
    render: (v) => {
      const pct = Number(v) || 0;
      return (
        <span className="util-pct-bar">
          <span className="data">{num(pct, 1)}</span>
          <span className="util-pct-bar__track">
            <span
              className="util-pct-bar__fill"
              style={{ width: `${Math.min(100, pct)}%` }}
            />
          </span>
        </span>
      );
    },
  },
];

// ---- Revenue bar chart tooltip -----------------------------------------------
const BarTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="custom-tooltip">
      <div
        style={{
          fontFamily: "var(--font-display)",
          fontWeight: 700,
          marginBottom: 4,
        }}
      >
        {label}
      </div>
      <div>{money(payload[0].value)}</div>
      <div className="muted">{payload[0]?.payload?.unit_count} units</div>
    </div>
  );
};

// ---- Downtime Risk inline ---------------------------------------------------
function DowntimeRiskSection({ runPredict, runningDt }) {
  const risk = usePoll("/api/predictions/downtime-risk", 60000);
  const elevated = (risk.data || []).filter((r) => r.risk_prob >= 0.4);

  return (
    <div className="section">
      <div className="section__head">
        <span className="section__title">
          Maintenance Risk — {elevated.length} Elevated
          {risk.loading && (
            <span className="muted" style={{ fontSize: 11, marginLeft: 8 }}>
              Loading…
            </span>
          )}
        </span>
        <button
          className="btn btn--ghost"
          style={{ padding: "4px 12px", fontSize: 11 }}
          onClick={runPredict}
          disabled={runningDt}
        >
          {runningDt ? "Running…" : "Re-run Predictions"}
        </button>
      </div>
      <div className="panel" style={{ padding: "8px 4px" }}>
        {risk.error && (
          <div className="err" style={{ padding: "8px 12px" }}>
            Error: {risk.error}
          </div>
        )}
        {!risk.loading && elevated.length === 0 && (
          <div className="panel__body muted">
            No elevated risk detected. Run predictions to update.
          </div>
        )}
        {elevated.length > 0 && (
          <div style={{ maxHeight: 480, overflowY: "auto" }}>
            <div className="risk-cards" style={{ padding: "0 4px" }}>
              {elevated.slice(0, 15).map((r) => {
                const sm = SEVERITY_MAP[r.severity] || SEVERITY_MAP.low;
                return (
                  <div
                    key={r.anomaly_id}
                    className="risk-card"
                    style={{ borderLeftColor: sm.color }}
                  >
                    <div className="risk-header">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span className={`dot ${sm.dotClass}`} />
                        <span className="data" style={{ fontWeight: 700 }}>
                          {r.equipment_id}
                        </span>
                        <span className="lbl">{r.equipment_type}</span>
                        {r.site_name && r.site_name !== "Unknown" && (
                          <span className="lbl">· {r.site_name}</span>
                        )}
                      </div>
                      <span
                        style={{
                          color: sm.color,
                          fontWeight: 700,
                          fontSize: 11,
                          textTransform: "uppercase",
                        }}
                      >
                        {sm.label}
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        marginTop: 8,
                        marginBottom: 6,
                      }}
                    >
                      <div style={{ fontSize: 12 }}>
                        Breakdown probability:
                        <span
                          className="data"
                          style={{
                            fontSize: 18,
                            fontWeight: 700,
                            color: sm.color,
                            margin: "0 6px",
                          }}
                        >
                          {Math.round(r.risk_prob * 100)}%
                        </span>
                      </div>
                      <div
                        style={{
                          flex: 1,
                          height: 6,
                          background: "var(--cat-steel)",
                          borderRadius: 3,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${Math.round(r.risk_prob * 100)}%`,
                            height: "100%",
                            background: sm.color,
                            borderRadius: 3,
                          }}
                        />
                      </div>
                    </div>
                    <div
                      style={{
                        fontSize: 11,
                        color: "var(--muted)",
                        fontStyle: "italic",
                        paddingTop: 6,
                        borderTop: "1px solid rgba(255,205,17,0.1)",
                      }}
                    >
                      {r.recommendation}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---- Main -------------------------------------------------------------------
export default function DealerDashboard() {
  const fin = usePoll("/api/financials/lessor");
  const anomalies = usePoll("/api/anomalies?resolved=false");
  const [faultV, setFaultV] = useState(0);
  const faults = usePoll(
    `/api/fault-events?notified=false&_v=${faultV}`,
    30000,
  );
  const sites = usePoll("/api/sites", 60000);
  const revenueByType = usePoll(
    "/api/financials/lessor/revenue-by-type",
    60000,
  );
  const geofence = usePoll("/api/geofence/status", 30000);
  const sitePerf = usePoll("/api/sites/performance", 60000);
  const [reqV, setReqV] = useState(0);
  const allReqs = usePoll(`/api/requests/all?_v=${reqV}`, 30000);

  const [runningDt, setRunningDt] = useState(false);

  const runPredict = async () => {
    setRunningDt(true);
    try {
      await get("/api/downtime/run");
      window.location.reload();
    } catch (_) {
    } finally {
      setRunningDt(false);
    }
  };

  const ackFault = async (id) => {
    try {
      await patch(`/api/fault-events/${id}/acknowledge`, {});
      setFaultV((v) => v + 1);
    } catch (_) { }
  };

  // Geofence summary
  const outOfRange = (geofence.data || []).filter(
    (g) => g.status === "out_of_range",
  );
  const geoAlert = outOfRange.length > 0;

  const rows = fin.data || [];
  const totalWasteCost = rows.reduce(
    (a, r) => a + Number(r.inefficiency_cost || 0),
    0,
  );
  const counts = rows.reduce((m, r) => {
    m[r.status] = (m[r.status] || 0) + 1;
    return m;
  }, {});
  const lastUp = fin.lastUpdated;

  return (
    <div className="page">
      {/* 1 — Total Waste Cost (hero) */}
      {/* <div className="section"> */}
      {/*   <div className="hero"> */}
      {/*     <div className="hero__value">{money(totalWasteCost)}</div> */}
      {/*     <div className="hero__meta"> */}
      {/*       <div className="hero__name">Total Waste Cost (Cost of Inefficiency)</div> */}
      {/*       <div className="hero__caption"> */}
      {/*         Idle time + overruns + maintenance risk across your fleet */}
      {/*         (idle hours × per-hour rental value). */}
      {/*       </div> */}
      {/*       {fin.error && <div className="err" style={{ marginTop: 8 }}>API error: {fin.error}</div>} */}
      {/*     </div> */}
      {/*   </div> */}
      {/* </div> */}

      {/* 2 — Fleet Summary chips */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">Fleet Summary</span>
          {lastUp && (
            <span className="ts-badge">
              Updated{" "}
              {lastUp.toLocaleTimeString("en-AU", {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
                hour12: false,
              })}
            </span>
          )}
        </div>
        <div className="chips">
          <div className="chip">
            <span className="dot dot--good" />
            <span className="chip__count data">{counts.available || 0}</span>
            <span className="label">Available</span>
          </div>
          <div className="chip">
            <span className="dot dot--warning" />
            <span className="chip__count data">{counts.rented || 0}</span>
            <span className="label">Deployed</span>
          </div>
          <div className="chip">
            <span className="dot dot--critical" />
            <span className="chip__count data">{counts.maintenance || 0}</span>
            <span className="label">In Service</span>
          </div>
          <div className="chip">
            <span className="chip__count data">{rows.length}</span>
            <span className="label">Total Assets</span>
          </div>
        </div>
      </div>

      {/* 3 — Carbon Footprint */}
      <CarbonEmissions role="dealer" />

      {/* 4 — Revenue by Equipment Type (bar chart) */}
      {/* <div className="section"> */}
      {/*   <div className="section__head"> */}
      {/*     <span className="section__title">Revenue by Equipment Type</span> */}
      {/*     <Link */}
      {/*       to="/dealer/financials" */}
      {/*       className="btn btn--ghost" */}
      {/*       style={{ */}
      {/*         padding: "4px 12px", */}
      {/*         fontSize: 11, */}
      {/*         textDecoration: "none", */}
      {/*       }} */}
      {/*     > */}
      {/*       Full Financials */}
      {/*     </Link> */}
      {/*   </div> */}
      {/*   <div className="panel" style={{ padding: "16px 12px" }}> */}
      {/*     {revenueByType.loading ? ( */}
      {/*       <div className="panel__body muted">Loading chart…</div> */}
      {/*     ) : ( */}
      {/*       <ResponsiveContainer width="100%" height={220}> */}
      {/*         <BarChart */}
      {/*           data={revenueByType.data || []} */}
      {/*           margin={{ top: 4, right: 20, bottom: 4, left: 20 }} */}
      {/*         > */}
      {/*           <CartesianGrid */}
      {/*             stroke="#4A4A48" */}
      {/*             strokeDasharray="3 3" */}
      {/*             vertical={false} */}
      {/*           /> */}
      {/*           <XAxis */}
      {/*             dataKey="type" */}
      {/*             tick={{ */}
      {/*               fill: "#8A8A85", */}
      {/*               fontSize: 12, */}
      {/*               fontFamily: "Barlow, sans-serif", */}
      {/*             }} */}
      {/*             axisLine={false} */}
      {/*             tickLine={false} */}
      {/*           /> */}
      {/*           <YAxis */}
      {/*             tick={{ */}
      {/*               fill: "#8A8A85", */}
      {/*               fontSize: 11, */}
      {/*               fontFamily: "IBM Plex Mono, monospace", */}
      {/*             }} */}
      {/*             axisLine={false} */}
      {/*             tickLine={false} */}
      {/*             tickFormatter={(v) => */}
      {/*               "$" + (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v) */}
      {/*             } */}
      {/*           /> */}
      {/*           <Tooltip */}
      {/*             content={<BarTooltip />} */}
      {/*             cursor={{ fill: "rgba(255,205,17,0.06)" }} */}
      {/*           /> */}
      {/*           <Bar */}
      {/*             dataKey="revenue" */}
      {/*             radius={[2, 2, 0, 0]} */}
      {/*             fill="#FFCD11" */}
      {/*             fillOpacity={0.85} */}
      {/*           /> */}
      {/*         </BarChart> */}
      {/*       </ResponsiveContainer> */}
      {/*     )} */}
      {/*   </div> */}
      {/* </div> */}

      {/* 5 — Maintenance Risk (downtime predictions) */}
      <DowntimeRiskSection runPredict={runPredict} runningDt={runningDt} />

      {/* 6 — Equipment Overview table */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">
            Equipment Overview ({rows.length} assets)
          </span>
        </div>
        <DataTable columns={EQUIP_COLS} rows={rows} />
      </div>

      {/* 7 — Equipment Locations (site cards) with geofence */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">Equipment Locations</span>
          {geoAlert && (
            <span
              style={{
                color: "var(--status-critical)",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              ⚠ {outOfRange.length} unit{outOfRange.length !== 1 ? "s" : ""}{" "}
              outside geofence
            </span>
          )}
        </div>
        <SiteGrid
          equipment={rows}
          sites={sites.data || []}
          geofence={geofence.data || []}
        />
      </div>

      {/* 7b — Site Performance Ranking */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">Site Performance Ranking</span>
          <span className="ts-badge">
            {(sitePerf.data || []).length} active sites
          </span>
        </div>
        <div className="panel">
          {sitePerf.loading ? (
            <div className="panel__body muted">Loading site data…</div>
          ) : (
            <SitePerformancePanel data={sitePerf.data || []} />
          )}
        </div>
      </div>

      {/* 7c — RFID Simulator */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">
            RFID Operator Scanner (Simulator)
          </span>
          <span className="lbl">
            Simulate badge tap to register operator on equipment
          </span>
        </div>
        <RfidPanel />
      </div>

      {/* 9 — Alerts + Diagnostics */}
      <div className="section split">
        <div>
          <div className="section__head">
            <span className="section__title">
              Active Alerts ({(anomalies.data || []).length})
            </span>
          </div>
          <div className="panel">
            <AlertsPanel anomalies={anomalies.data || []} />
          </div>
        </div>
        <div>
          <div className="section__head">
            <span className="section__title">
              Diagnostics
              {(faults.data || []).length > 0 && (
                <span className="fault-badge">
                  {(faults.data || []).length}
                </span>
              )}
            </span>
          </div>
          <div className="panel">
            <DiagnosticsPanel faults={faults.data || []} onAck={ackFault} />
          </div>
        </div>
      </div>

      {/* 10 — Equipment Requests */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">
            Equipment Requests (
            {(allReqs.data || []).filter((r) => r.status === "queued").length}{" "}
            pending)
          </span>
          <Link
            to="/dealer/queue"
            className="btn btn--ghost"
            style={{
              padding: "4px 12px",
              fontSize: 11,
              textDecoration: "none",
            }}
          >
            View All Requests
          </Link>
        </div>
        {(allReqs.data || []).length === 0 ? (
          <div className="panel panel__body muted">
            No equipment requests yet.
          </div>
        ) : (
          <div className="grid-wrap" style={{ maxHeight: 360 }}>
            <table className="grid">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Client</th>
                  <th>Type</th>
                  <th>Site</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {(allReqs.data || []).slice(0, 25).map((r) => {
                  const ss =
                    {
                      queued: {
                        color: "var(--status-warning)",
                        label: "Waiting",
                      },
                      approved: {
                        color: "var(--status-good)",
                        label: "Approved",
                      },
                      denied: {
                        color: "var(--status-critical)",
                        label: "Denied",
                      },
                    }[r.status] || {};
                  return (
                    <tr key={r.request_id}>
                      <td className="data">{r.request_id}</td>
                      <td>{r.client_name || `#${r.lessee_id}`}</td>
                      <td>{r.equipment_type}</td>
                      <td className="data">
                        {r.site_name || <span className="muted">—</span>}
                      </td>
                      <td>
                        <span
                          style={{
                            color: ss.color,
                            fontWeight: 700,
                            fontSize: 12,
                            textTransform: "uppercase",
                          }}
                        >
                          {ss.label}
                        </span>
                      </td>
                      <td>
                        {r.status === "queued" && (
                          <div style={{ display: "flex", gap: 5 }}>
                            <button
                              className="btn btn--yellow"
                              style={{ padding: "3px 10px", fontSize: 10 }}
                              onClick={async () => {
                                await patch(
                                  `/api/requests/${r.request_id}/status`,
                                  { status: "approved" },
                                );
                                setReqV((v) => v + 1);
                              }}
                            >
                              Approve
                            </button>
                            <button
                              className="btn btn--ghost"
                              style={{ padding: "3px 10px", fontSize: 10 }}
                              onClick={async () => {
                                await patch(
                                  `/api/requests/${r.request_id}/status`,
                                  { status: "denied" },
                                );
                                setReqV((v) => v + 1);
                              }}
                            >
                              Deny
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

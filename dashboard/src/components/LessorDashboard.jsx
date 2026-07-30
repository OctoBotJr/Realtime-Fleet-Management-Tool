import { usePoll, money } from '../api.js';
import EquipmentTable from './EquipmentTable.jsx';
import AnomaliesPanel from './AnomaliesPanel.jsx';
import FaultPanel from './FaultPanel.jsx';
import LocationStrip from './LocationStrip.jsx';

export default function LessorDashboard() {
  const fin = usePoll('/api/financials/lessor');
  const anomalies = usePoll('/api/anomalies?resolved=false');
  const faults = usePoll('/api/fault-events?notified=false');
  const equipment = usePoll('/api/equipment');
  const sites = usePoll('/api/sites');

  const rows = fin.data || [];
  const costOfInefficiency = rows.reduce((a, r) => a + Number(r.inefficiency_cost || 0), 0);
  const counts = rows.reduce((m, r) => { m[r.status] = (m[r.status] || 0) + 1; return m; }, {});

  return (
    <div className="page">
      {/* 2 — Cost of Inefficiency (hero) */}
      <div className="section">
        <div className="hero">
          <div className="hero__value">{money(costOfInefficiency)}</div>
          <div className="hero__label">
            <span className="label">Cost of Inefficiency — fleet, to date</span>
            <span className="hero__caption">
              Imputed rental value burned to idle time across all assets
              (idle hours × per-hour rental value).
            </span>
          </div>
          {fin.error && <span className="err">API error: {fin.error}</span>}
        </div>
      </div>

      {/* 3 — Fleet status */}
      <div className="section">
        <div className="section__head">Fleet Status</div>
        <div className="chips">
          <div className="chip"><span className="dot dot--good" /><span className="chip__count data">{counts.available || 0}</span><span className="label">Available</span></div>
          <div className="chip"><span className="dot dot--warning" /><span className="chip__count data">{counts.rented || 0}</span><span className="label">Rented</span></div>
          <div className="chip"><span className="dot dot--critical" /><span className="chip__count data">{counts.maintenance || 0}</span><span className="label">Maintenance</span></div>
          <div className="chip"><span className="chip__count data">{rows.length}</span><span className="label">Total Assets</span></div>
        </div>
      </div>

      {/* 4 — Equipment table */}
      <div className="section">
        <div className="section__head">Fleet Inventory</div>
        <EquipmentTable rows={rows} />
      </div>

      {/* location + anomalies/faults */}
      <div className="section">
        <div className="section__head">Deployment Map</div>
        <div className="panel"><LocationStrip equipment={equipment.data || []} sites={sites.data || []} /></div>
      </div>

      <div className="section split">
        <div>
          <div className="section__head">Unresolved Anomalies ({(anomalies.data || []).length})</div>
          <div className="panel"><AnomaliesPanel anomalies={anomalies.data || []} /></div>
        </div>
        <div>
          <div className="section__head">Fault Events ({(faults.data || []).length})</div>
          <div className="panel"><FaultPanel faults={faults.data || []} /></div>
        </div>
      </div>
    </div>
  );
}

// Predefined fault-code lookup used by workers/fault_worker.js.
// CID = Component Identifier, FMI = Failure Mode Identifier, EID = Event Identifier.
// Values are representative of Caterpillar-style diagnostic codes (synthetic, not real).

const FAULT_CODES = [
  { cid: '0001', fmi: '03', eid: 'E1045', description: 'Engine coolant temperature sensor voltage above normal' },
  { cid: '0002', fmi: '04', eid: 'E1046', description: 'Engine oil pressure sensor voltage below normal' },
  { cid: '0094', fmi: '01', eid: 'E0198', description: 'Fuel delivery pressure below expected range' },
  { cid: '0100', fmi: '18', eid: 'E0362', description: 'Engine oil pressure low - moderate severity' },
  { cid: '0110', fmi: '00', eid: 'E0361', description: 'Engine coolant temperature above normal - high severity' },
  { cid: '0168', fmi: '03', eid: 'E2153', description: 'Electrical system voltage above normal' },
  { cid: '0168', fmi: '04', eid: 'E2154', description: 'Electrical system voltage below normal' },
  { cid: '0190', fmi: '08', eid: 'E0555', description: 'Engine speed signal abnormal frequency' },
  { cid: '0247', fmi: '09', eid: 'E0771', description: 'SAE J1939 datalink communication fault' },
  { cid: '0324', fmi: '05', eid: 'E0421', description: 'Hydraulic oil temperature sensor open circuit' },
  { cid: '0330', fmi: '02', eid: 'E0503', description: 'Implement pump pressure signal erratic' },
  { cid: '0412', fmi: '13', eid: 'E0688', description: 'Transmission output speed sensor out of calibration' },
  { cid: '0441', fmi: '06', eid: 'E0912', description: 'Ground level shutdown solenoid current above normal' },
  { cid: '0546', fmi: '07', eid: 'E1120', description: 'Diesel particulate filter regeneration incomplete' },
  { cid: '0625', fmi: '12', eid: 'E1330', description: 'Machine ECM internal component failure' },
  { cid: '0651', fmi: '05', eid: 'E1401', description: 'Injector cylinder 1 open circuit' },
  { cid: '0723', fmi: '08', eid: 'E1502', description: 'Secondary engine speed sensor loss of signal' },
  { cid: '0898', fmi: '09', eid: 'E1777', description: 'Requested engine torque datalink message timeout' },
  { cid: '1076', fmi: '03', eid: 'E2010', description: 'Fuel injection pump actuator voltage above normal' },
  { cid: '1785', fmi: '15', eid: 'E2244', description: 'Intake manifold pressure high - least severe' },
];

// Pick a random fault code using a provided rng (0..1) or Math.random by default.
function pickFault(rng = Math.random) {
  return FAULT_CODES[Math.floor(rng() * FAULT_CODES.length)];
}

module.exports = { FAULT_CODES, pickFault };

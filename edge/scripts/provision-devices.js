'use strict';

/**
 * provision-devices.js
 * Generate N device identities and write them to data/devices.json.
 *
 * Usage: node scripts/provision-devices.js 80
 *
 * Device entry: { equipment_id, site_id, type }
 * No credentials — auth is a later phase.
 */

const fs = require('fs');
const path = require('path');

const SITES = Array.from({ length: 9 }, (_, i) => `site_${String(i + 1).padStart(2, '0')}`);
const TYPES = ['excavator', 'bulldozer', 'grader', 'crane'];

function parseCount(arg) {
  const n = Number.parseInt(arg, 10);
  if (!Number.isInteger(n) || n < 1) {
    console.error('Error: provide a positive integer count, e.g. `node scripts/provision-devices.js 80`');
    process.exit(1);
  }
  if (n > 9999) {
    console.error('Error: max supported fleet size is 9999 (equipment_id is EQ%04d).');
    process.exit(1);
  }
  return n;
}

function main() {
  const count = parseCount(process.argv[2]);

  const devices = [];
  for (let i = 0; i < count; i++) {
    devices.push({
      equipment_id: `EQ${String(i + 1).padStart(4, '0')}`,
      site_id: SITES[i % SITES.length], // round-robin → even spread across 9 sites
      type: TYPES[i % TYPES.length], // round-robin → roughly even type distribution
    });
  }

  const outDir = path.join(__dirname, '..', 'data');
  const outFile = path.join(outDir, 'devices.json');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(devices, null, 2) + '\n');

  // distribution summary
  const byType = {};
  const bySite = {};
  for (const d of devices) {
    byType[d.type] = (byType[d.type] || 0) + 1;
    bySite[d.site_id] = (bySite[d.site_id] || 0) + 1;
  }

  console.log(`Provisioned ${count} device(s) → ${path.relative(process.cwd(), outFile)}`);
  console.log('  by type:', byType);
  console.log('  by site:', bySite);
}

main();

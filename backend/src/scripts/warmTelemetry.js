// ==============================
//  CLI Script: Pre-Warm 3D Lap Telemetry into PostgreSQL for Supported Circuits
//  Usage:
//    npm run warm:telemetry                 # Warms latest session for every OpenF1 track
//    node src/scripts/warmTelemetry.js --circuit=qa-2004 --sessions=2
// ==============================
import { pool } from '../db/pool.js';
import {
  ensureTelemetrySchema,
  getCircuitTelemetrySessions,
  getRaceFullTimeline,
  isCircuitTelemetrySupported,
  warmSessionTelemetry,
} from '../services/openf1.js';

function parseArgs(argv) {
  let circuitFilter = null;
  let sessionsPerTrack = 1;
  for (const arg of argv) {
    if (arg.startsWith('--circuit=')) circuitFilter = arg.split('=')[1].trim().toLowerCase();
    if (arg.startsWith('--sessions=')) {
      const n = Number(arg.split('=')[1]);
      if (Number.isInteger(n) && n > 0) sessionsPerTrack = n;
    }
    if (arg === '--all') sessionsPerTrack = 50;
  }
  return { circuitFilter, sessionsPerTrack };
}

async function main() {
  const { circuitFilter, sessionsPerTrack } = parseArgs(process.argv.slice(2));
  await ensureTelemetrySchema();

  const { rows: circuits } = await pool.query(
    'SELECT id, slug, location, name, geometry FROM circuits ORDER BY location ASC'
  );
  const targets = circuits.filter((c) => {
    if (!isCircuitTelemetrySupported(c.id)) return false;
    if (!circuitFilter) return true;
    return c.id.toLowerCase() === circuitFilter || c.slug.toLowerCase() === circuitFilter;
  });

  if (!targets.length) {
    console.log('No matching telemetry-supported circuits found.');
    return;
  }

  console.log(
    `Warming up to ${sessionsPerTrack} session(s) across ${targets.length} circuit(s)...`
  );

  for (const circuit of targets) {
    const { sessions, source } = await getCircuitTelemetrySessions(circuit.id);
    const chosen = sessions.slice(0, sessionsPerTrack);
    console.log(
      `\n[${circuit.id}] ${circuit.location} (${sessions.length} sessions, source=${source})`
    );
    for (const s of chosen) {
      const race = await getRaceFullTimeline(circuit, s.sessionKey);
      const res = await warmSessionTelemetry(circuit, s.sessionKey);
      console.log(
        `  session ${s.sessionKey} (${s.year} ${s.sessionName}): ${race.totalLaps} laps timeline (${race.source}), ${res.cachedCount}/${res.totalDrivers} driver ref laps cached` +
          (res.warning ? ` [warning: ${res.warning}]` : '')
      );
    }
  }
}

main()
  .catch((err) => {
    console.error('Warm failed:', err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());

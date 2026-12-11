// Loads a backup .zip (from the Owner page or a backup email) into a NEW, EMPTY database.
//
// Use it only if the website's database is ever lost. Steps:
//   1. Make a new database in Turso and a token for it.
//   2. On a computer with this code, run (one line):
//        TURSO_DATABASE_URL=libsql://... TURSO_AUTH_TOKEN=... node scripts/restore-backup.js family-calendar-backup-2027-01-01.zip
//   3. Put the new database's address and token into Render's Environment settings.
// Without TURSO_DATABASE_URL it fills the local test database (data/calendar.db) instead.
import '../src/env.js';
import fs from 'node:fs';
import { openDb } from '../src/db.js';
import { restoreBackup } from '../src/backup.js';

const file = process.argv[2];
if (!file) {
  console.error('Which backup? Example: node scripts/restore-backup.js family-calendar-backup-2027-01-01.zip');
  process.exit(1);
}
try {
  const db = await openDb();
  const counts = await restoreBackup(db, fs.readFileSync(file));
  console.log('Restored:', Object.entries(counts).map(([t, n]) => `${n} ${t.replace('_', ' ')}`).join(', '));
} catch (err) {
  console.error('Could not restore:', err.message);
  process.exit(1);
}

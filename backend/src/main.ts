import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { Db } from './db.js';

const config = loadConfig();
const app = await buildApp(config);
app.enableShutdownHooks();
await app.listen(config.port, '127.0.0.1');

// Hourly: stop listings whose rights or license period ran out (PRD S5 §11). Existing buyers keep access.
const db = app.get(Db);
const sweep = setInterval(() => {
  db.asService(async (tx) => { await tx.query('SELECT pause_invalid_listings()'); await tx.query('SELECT pause_invalid_kits()'); })
    .catch((err) => console.error('listing expiry sweep failed', err));
}, 3600_000);
sweep.unref();

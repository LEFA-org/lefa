import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { Db } from './db.js';

const config = loadConfig();
const db = new Db(config.databaseUrl);
const app = await buildApp(config, { db });
app.addHook('onClose', () => db.close());
await app.listen({ port: config.port, host: '127.0.0.1' });

// Hourly: stop listings whose rights or license period ran out (PRD S5 §11). Existing buyers keep access.
const sweep = setInterval(() => {
  db.asService(async (tx) => { await tx.query('SELECT pause_invalid_listings()'); await tx.query('SELECT pause_invalid_kits()'); })
    .catch((err) => app.log.error({ err }, 'listing expiry sweep failed'));
}, 3600_000);
sweep.unref();

import { fileURLToPath } from 'node:url';
import { Db, type Tx } from '../db.js';
import { LDrawLibrary } from './library.js';

/** Loads LDraw colours + official parts into the catalog tables (idempotent upsert). */
export async function importCatalog(db: Db, lib: LDrawLibrary, log: (m: string) => void = console.log) {
  const colors = await lib.colors();
  const parts = await lib.parts();
  await db.asService(async (tx: Tx) => {
    await tx.query(
      `INSERT INTO colors (id, name, rgb, edge, is_trans, material)
       SELECT * FROM unnest($1::int[], $2::text[], $3::text[], $4::text[], $5::bool[], $6::text[])
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, rgb = EXCLUDED.rgb, edge = EXCLUDED.edge,
         is_trans = EXCLUDED.is_trans, material = EXCLUDED.material`,
      [colors.map((c) => c.id), colors.map((c) => c.name), colors.map((c) => c.rgb), colors.map((c) => c.edge),
       colors.map((c) => c.isTrans), colors.map((c) => c.material)],
    );
    for (let i = 0; i < parts.length; i += 5000) {
      const chunk = parts.slice(i, i + 5000);
      await tx.query(
        `INSERT INTO parts (id, name, category)
         SELECT * FROM unnest($1::text[], $2::text[], $3::text[])
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category`,
        [chunk.map((p) => p.id), chunk.map((p) => p.name), chunk.map((p) => p.category)],
      );
    }
  });
  log(`catalog: ${colors.length} colours, ${parts.length} parts from ${lib.root}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.DATABASE_URL;
  const dir = process.env.LDRAW_DIR;
  if (!url || !dir) throw new Error('DATABASE_URL and LDRAW_DIR are required');
  const db = new Db(url);
  await importCatalog(db, new LDrawLibrary(dir));
  await db.close();
}

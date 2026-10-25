import type { Tx } from '../db.js';
import type { Money } from './plan.js';

// Catalog lookups and instruction prices shared by parts, procurement and creation pages.

/** Catalog names for a set of part / colour ids (unknown ids are simply absent). */
export async function catalogNames(tx: Tx, partIds: string[], colorIds: number[]) {
  const parts = new Map<string, string>((await tx.query('SELECT id, name FROM parts WHERE id = ANY($1)', [partIds])).rows.map((r) => [r.id, r.name]));
  const colors = new Map<number, { name: string; rgb: string }>((await tx.query('SELECT id, name, rgb FROM colors WHERE id = ANY($1)', [colorIds])).rows.map((r) => [r.id, { name: r.name, rgb: r.rgb }]));
  return { parts, colors };
}

/** Instructions price for a release: a free distribution is a confirmed ₩0; a paid listing (S5) is its own price. */
export async function instructionsPrice(tx: Tx, releaseId: string): Promise<Money & { label: string }> {
  const l = (await tx.query(
    `SELECT price_minor, has_entitlement($1) AS owned FROM listings WHERE release_id = $1 AND status IN ('active', 'paused') ORDER BY created_at DESC LIMIT 1`,
    [releaseId])).rows[0];
  if (l?.owned) return { state: 'confirmed', amount: 0, label: '구매한 설명서' };
  if (l) return { state: 'confirmed', amount: Number(l.price_minor), label: '유료 설명서 (부품 미포함)' };
  return { state: 'confirmed', amount: 0, label: '무료 설명서' };
}

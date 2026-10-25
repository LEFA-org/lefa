import { Inject, Injectable } from '@nestjs/common';
import { audit } from '../../audit.js';
import { csvRow } from '../../builds/bom.js';
import type { User } from '../../core/context.js';
import { type Actor, Db, type Tx } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import { catalogNames, instructionsPrice } from '../../parts/catalog.js';
import type { Money, PriceState, Quote, Strategy } from '../../parts/plan.js';
import { loadAlternatives, mapAlternative, type Preparation, prepare, PreferencesInput } from '../../parts/service.js';
import type { AlternativesInput, ChecklistInput, PlanInput, PlanPatchInput, Preferences } from './procurement.schemas.js';

/** API price shape shared with the UI's PriceTag: `unknown` never carries an amount. */
const price = (m: Money, currency: string) => (m.state === 'unknown' ? { status: 'unknown' as const, currency } : { status: m.state, amount: m.amount!, currency });
const combine = (states: PriceState[]): PriceState =>
  states.includes('unknown') ? 'unknown' : states.includes('estimated') ? 'estimated' : 'confirmed';

/** Cost rows kept apart (가격 원칙): instructions · parts · shipping, then a total that is only as certain as its parts. */
function costs(instructions: Money, q: Quote) {
  const totalState = combine([instructions.state, q.parts.state, q.shipping.state]);
  return {
    instructions: price(instructions, q.currency),
    parts: { ...price(q.parts, q.currency), knownAmount: q.parts.knownAmount },
    shipping: price(q.shipping, q.currency),
    total: totalState === 'unknown'
      ? { status: 'unknown' as const, currency: q.currency, knownAmount: (instructions.amount ?? 0) + q.parts.knownAmount + (q.shipping.amount ?? 0) }
      : { status: totalState, amount: (instructions.amount ?? 0) + q.parts.amount! + q.shipping.amount!, currency: q.currency },
  };
}

function presentQuote(q: Quote) {
  return {
    strategy: q.strategy, unfilledQty: q.unfilledQty, unfilledLines: q.unfilledLines, splitLines: q.splitLines,
    sellerCount: q.sellers.length, warnings: q.warnings, snapshotAt: q.snapshotAt, comparable: q.comparable,
    parts: { ...price(q.parts, q.currency), knownAmount: q.parts.knownAmount }, shipping: price(q.shipping, q.currency), total: price(q.total, q.currency),
    sellers: q.sellers.map((s) => ({ ...s, subtotal: price(s.subtotal, q.currency), shipping: price(s.shipping, q.currency) })),
  };
}

async function presentPreparation(tx: Tx, prep: Preparation, instructions: Money & { label: string }) {
  const q = prep.quotes[prep.preferences.strategy];
  const lines = prep.shortfall.lines;
  const names = await catalogNames(tx, [...new Set(lines.flatMap((l) => [l.partId, ...l.viaAlternatives.map((a) => a.partId)]))],
    [...new Set(lines.flatMap((l) => [l.colorId, ...l.viaAlternatives.map((a) => a.colorId)]))]);
  const sellers = new Map(q.sellers.map((s) => [s.id, s]));
  return {
    preferences: prep.preferences,
    collections: prep.collections,
    status: prep.shortfall.status,
    totals: prep.shortfall.totals,
    lines: lines.map((l) => ({
      ...l, partName: names.parts.get(l.partId) ?? null, colorName: names.colors.get(l.colorId)?.name ?? null, colorRgb: names.colors.get(l.colorId)?.rgb ?? null,
      viaAlternatives: l.viaAlternatives.map((a) => ({ ...a, partName: names.parts.get(a.partId) ?? null, colorName: names.colors.get(a.colorId)?.name ?? null })),
      allocations: (q.allocations[`${l.partId}|${l.colorId}`] ?? []).map((a) => ({
        sellerId: a.sellerId, sellerName: sellers.get(a.sellerId)?.name ?? '', qty: a.qty, stale: a.stale,
        unitPrice: { status: a.priceState, amount: a.unitPriceMinor, currency: q.currency },
      })),
    })),
    suggestions: prep.shortfall.suggestions,
    quote: presentQuote(q),
    compare: (['total_cost', 'fewest_sellers'] as Strategy[]).map((s) => {
      const x = prep.quotes[s];
      return { strategy: s, sellerCount: x.sellers.length, unfilledQty: x.unfilledQty, total: price(x.total, x.currency), parts: price(x.parts, x.currency), comparable: x.comparable, warnings: x.warnings };
    }),
    costs: { ...costs(instructions, q), instructionsLabel: instructions.label },
  };
}
type Presented = Awaited<ReturnType<typeof presentPreparation>>;

interface CsvLine {
  partId: string; colorId: number; partName: string | null; colorName: string | null; optional: boolean; known: boolean;
  required: number; owned: number; needed: number;
  viaAlternatives: Array<{ partId: string; colorId: number; qty: number }>;
  allocations: Array<{ sellerName: string; qty: number; unitPrice: { status: string; amount?: number } }>;
}

function shortfallCsv(lines: CsvLine[], checklist?: Map<string, string>) {
  const header = ['part_id', 'color_id', 'part_name', 'color_name', 'required', 'owned', 'alternatives', 'to_buy', 'seller', 'seller_qty', 'unit_price', 'price_state', 'catalog', 'checklist'];
  const out = [csvRow(header)];
  for (const l of lines) {
    const alt = l.viaAlternatives.map((a) => `${a.partId}/${a.colorId}×${a.qty}`).join(' ');
    const base = [l.partId, l.colorId, l.partName ?? '', l.colorName ?? '', l.required, l.owned, alt, l.needed];
    const tail = [l.known ? 'ok' : 'unverified', checklist?.get(`${l.partId}|${l.colorId}|${l.optional}`) ?? ''];
    if (!l.allocations.length) out.push(csvRow([...base, '', '', '', l.needed ? 'unknown' : '', ...tail]));
    for (const a of l.allocations) out.push(csvRow([...base, a.sellerName, a.qty, a.unitPrice.amount ?? '', a.unitPrice.status, ...tail]));
  }
  return '﻿' + out.join('\r\n') + '\r\n';
}

/** A CSV download (file name + body) or a JSON body. */
export type CsvOr<T> = { csv: { name: string; body: string } } | { json: T };

async function visibleRelease(tx: Tx, id: string) {
  const r = (await tx.query(
    `SELECT r.*, c.slug AS creation_slug, c.title AS creation_title, c.owner_id
       FROM creation_releases r JOIN creations c ON c.id = r.creation_id WHERE r.id = $1`, [id])).rows[0];
  if (!r) throw notFound();
  return r;
}

async function newerRelease(tx: Tx, creationId: string, createdAt: Date, id: string) {
  return (await tx.query(
    `SELECT id, version, published_at FROM creation_releases
      WHERE creation_id = $1 AND id <> $2 AND status = 'published' AND created_at > $3 ORDER BY created_at DESC LIMIT 1`,
    [creationId, id, createdAt])).rows[0] ?? null;
}

async function writeLines(tx: Tx, planId: string, p: Presented, keep = new Map<string, { status: string; note: string }>()) {
  await tx.query('DELETE FROM procurement_plan_lines WHERE plan_id = $1', [planId]);
  for (const [i, l] of p.lines.entries()) {
    const covered = l.allocations.reduce((s, a) => s + a.qty, 0);
    const quoteState = l.needed === 0 ? 'confirmed' : covered < l.needed ? 'unknown' : combine(l.allocations.map((a) => a.unitPrice.status));
    const { rows } = await tx.query(
      `INSERT INTO procurement_plan_lines (plan_id, part_id, color_id, optional, known, required_qty, owned_qty, alt_qty, qty_needed, qty_covered,
                                           quote_state, allocations, alternatives, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
      [planId, l.partId, l.colorId, l.optional, l.known, l.required, l.owned, l.viaAlternatives.reduce((s, a) => s + a.qty, 0), l.needed, covered,
       quoteState, JSON.stringify(l.allocations.map((a) => ({ sellerId: a.sellerId, qty: a.qty, unitPriceMinor: a.unitPrice.amount, priceState: a.unitPrice.status, stale: a.stale }))),
       JSON.stringify(l.viaAlternatives.map(({ partId, colorId, qty, kind }) => ({ partId, colorId, qty, kind }))), i]);
    if (l.needed > 0) {
      const k = keep.get(`${l.partId}|${l.colorId}|${l.optional}`);
      await tx.query('INSERT INTO external_purchase_checklist (line_id, plan_id, manual_status, note) VALUES ($1, $2, $3, $4)',
        [rows[0].id, planId, k?.status ?? 'todo', k?.note ?? '']);
    }
  }
}

const summaryOf = (p: Presented) => ({
  status: p.status, totals: p.totals, costs: p.costs, quote: { ...p.quote }, compare: p.compare,
  suggestions: p.suggestions, collections: p.collections,
});

/** Part alternatives, the prepare preview, and saved procurement plans (PRD S3). */
@Injectable()
export class ProcurementService {
  constructor(@Inject(Db) private readonly db: Db) {}

  // ------------------------------------------------------------- alternatives (creator, draft only)
  alternatives(actor: Actor, id: string) {
    return this.db.asActor(actor, async (tx) => {
      await visibleRelease(tx, id);
      const { rows } = await tx.query('SELECT * FROM part_alternatives WHERE release_id = $1 ORDER BY from_part_id, from_color_id', [id]);
      return { items: rows.map(mapAlternative) };
    });
  }

  saveAlternatives(actor: User, id: string, { rows }: AlternativesInput) {
    return this.db.asActor(actor, async (tx) => {
      const rel = await visibleRelease(tx, id);
      if (rel.owner_id !== actor.userId) throw notFound();
      // RLS would silently skip rows of a submitted release; say so instead.
      if (rel.status !== 'draft') throw new HttpError(403, 'forbidden', '제출된 릴리즈는 수정할 수 없습니다. 새 버전을 만들어 주세요.');
      const bom = new Set((await tx.query('SELECT part_id, color_id FROM part_requirements WHERE release_id = $1', [id])).rows.map((r) => `${r.part_id}|${r.color_id}`));
      const bad = rows.filter((r) => !bom.has(`${r.fromPartId}|${r.fromColorId}`));
      if (bad.length) throw new HttpError(422, 'not_in_bom', `부품표에 없는 부품의 대체는 등록할 수 없어요: ${bad.map((r) => `${r.fromPartId}/${r.fromColorId}`).join(', ')}`);
      await tx.query('DELETE FROM part_alternatives WHERE release_id = $1', [id]);
      for (const r of rows) {
        await tx.query(
          `INSERT INTO part_alternatives (release_id, from_part_id, from_color_id, to_part_id, to_color_id, kind, structural, creator_approved, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [id, r.fromPartId, r.fromColorId, r.toPartId, r.toColorId, r.kind, r.structural, r.creatorApproved, r.notes]);
      }
      await audit(tx, { actorId: actor.userId, action: 'release.alternatives_saved', objectType: 'release', objectId: id, metadata: { rows: rows.length } });
      return { items: (await loadAlternatives(tx, id)) };
    });
  }

  // ------------------------------------------------------------- prepare preview (guests too)
  preview(actor: Actor, id: string, prefs: Preferences, format: 'json' | 'csv'): Promise<CsvOr<Record<string, unknown>>> {
    return this.db.asActor(actor, async (tx) => {
      const rel = await visibleRelease(tx, id);
      const presented = await presentPreparation(tx, await prepare(tx, id, actor.userId, prefs), await instructionsPrice(tx, id));
      if (format === 'csv') return { csv: { name: `shortfall-${rel.creation_slug}-v${rel.version}.csv`, body: shortfallCsv(presented.lines) } };
      return {
        json: {
          release: { id: rel.id, version: rel.version, status: rel.status, creation: { id: rel.creation_id, slug: rel.creation_slug, title: rel.creation_title } },
          newerRelease: await newerRelease(tx, rel.creation_id, rel.created_at, id),
          ...presented,
        },
      };
    });
  }

  // ------------------------------------------------------------- plans (owner only)
  async createPlan(actor: User, body: PlanInput) {
    const planId = await this.db.asActor(actor, async (tx) => {
      const rel = await visibleRelease(tx, body.releaseId);
      if (rel.status !== 'published') throw new HttpError(422, 'release_not_published', '공개된 릴리즈로만 구매 계획을 만들 수 있어요.');
      const p = await presentPreparation(tx, await prepare(tx, rel.id, actor.userId, body.preferences), await instructionsPrice(tx, rel.id));
      const { rows } = await tx.query(
        `INSERT INTO procurement_plans (user_id, release_id, title, region, currency, strategy, preferences, summary)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [actor.userId, rel.id, body.title ?? `${rel.creation_title} v${rel.version}`, p.preferences.region, p.preferences.currency,
         p.preferences.strategy, JSON.stringify(p.preferences), JSON.stringify(summaryOf(p))]);
      await writeLines(tx, rows[0].id, p);
      await audit(tx, { actorId: actor.userId, action: 'plan.created', objectType: 'procurement_plan', objectId: rows[0].id, metadata: { releaseId: rel.id } });
      return rows[0].id as string;
    });
    return this.db.asActor(actor, (tx) => this.planDetail(tx, planId));
  }

  plans(actor: User) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `SELECT p.*, (SELECT count(*)::int FROM external_purchase_checklist x WHERE x.plan_id = p.id) AS items,
                (SELECT count(*)::int FROM external_purchase_checklist x WHERE x.plan_id = p.id AND x.manual_status IN ('received', 'skipped')) AS done
           FROM procurement_plans p WHERE p.user_id = $1 ORDER BY p.updated_at DESC`, [actor.userId]);
      // Release/creation names via the service path: a plan outlives the release's public visibility.
      const rels = new Map((await this.db.asService((s) => s.query(
        `SELECT r.id, r.version, r.status, c.slug, c.title, c.cover_asset_id FROM creation_releases r JOIN creations c ON c.id = r.creation_id WHERE r.id = ANY($1)`,
        [rows.map((r) => r.release_id)]))).rows.map((r) => [r.id, r]));
      return {
        items: rows.map((p) => {
          const r = rels.get(p.release_id);
          return {
            id: p.id, title: p.title, status: p.status, strategy: p.strategy, snapshotAt: p.snapshot_at, updatedAt: p.updated_at,
            readiness: p.summary.status, toBuy: p.summary.totals?.needed ?? 0, checklist: { items: p.items, done: p.done },
            total: p.summary.costs?.total ?? null,
            release: r ? { id: r.id, version: r.version, status: r.status, creation: { slug: r.slug, title: r.title, coverThumbUrl: r.cover_asset_id ? `/api/v1/media/${r.cover_asset_id}?size=thumb` : null } } : null,
          };
        }),
      };
    });
  }

  private async planDetail(tx: Tx, id: string) {
    const p = (await tx.query('SELECT * FROM procurement_plans WHERE id = $1', [id])).rows[0];
    if (!p) throw notFound();
    const rel = (await this.db.asService((s) => s.query(
      `SELECT r.id, r.version, r.status, r.created_at, r.creation_id, c.slug, c.title FROM creation_releases r JOIN creations c ON c.id = r.creation_id WHERE r.id = $1`,
      [p.release_id]))).rows[0];
    const lines = (await tx.query(
      `SELECT l.*, x.manual_status, x.note, x.updated_at AS checked_at, pa.name AS part_name, co.name AS color_name, co.rgb AS color_rgb
         FROM procurement_plan_lines l LEFT JOIN external_purchase_checklist x ON x.line_id = l.id
         LEFT JOIN parts pa ON pa.id = l.part_id LEFT JOIN colors co ON co.id = l.color_id
        WHERE l.plan_id = $1 ORDER BY l.sort_order`, [id])).rows;
    const sellerNames = new Map<string, string>((p.summary.quote?.sellers ?? []).map((s: { id: string; name: string }) => [s.id, s.name]));
    return {
      plan: {
        id: p.id, title: p.title, status: p.status, strategy: p.strategy, region: p.region, currency: p.currency,
        preferences: p.preferences, snapshotAt: p.snapshot_at, createdAt: p.created_at, updatedAt: p.updated_at,
      },
      release: { id: rel.id, version: rel.version, status: rel.status, creation: { id: rel.creation_id, slug: rel.slug, title: rel.title } },
      newerRelease: await newerRelease(tx, rel.creation_id, rel.created_at, rel.id),
      summary: p.summary,
      lines: lines.map((l) => ({
        id: l.id, partId: l.part_id, colorId: l.color_id, partName: l.part_name, colorName: l.color_name, colorRgb: l.color_rgb,
        optional: l.optional, known: l.known, required: l.required_qty, owned: l.owned_qty, alt: l.alt_qty, needed: l.qty_needed,
        covered: l.qty_covered, quoteState: l.quote_state, alternatives: l.alternatives,
        allocations: (l.allocations as Array<{ sellerId: string; qty: number; unitPriceMinor: number; priceState: PriceState; stale: boolean }>).map((a) => ({
          sellerId: a.sellerId, sellerName: sellerNames.get(a.sellerId) ?? '', qty: a.qty, stale: a.stale,
          unitPrice: { status: a.priceState, amount: a.unitPriceMinor, currency: p.currency },
        })),
        checklist: l.manual_status ? { status: l.manual_status, note: l.note, updatedAt: l.checked_at } : null,
      })),
    };
  }

  plan(actor: User, id: string, format: 'json' | 'csv'): Promise<CsvOr<Awaited<ReturnType<ProcurementService['planDetail']>>>> {
    return this.db.asActor(actor, async (tx) => {
      const d = await this.planDetail(tx, id);
      if (format === 'csv') {
        const checklist = new Map(d.lines.map((l) => [`${l.partId}|${l.colorId}|${l.optional}`, l.checklist?.status ?? '']));
        const lines = d.lines.map((l) => ({ ...l, viaAlternatives: l.alternatives as CsvLine['viaAlternatives'] }));
        return { csv: { name: `plan-${d.release.creation.slug}-v${d.release.version}.csv`, body: shortfallCsv(lines, checklist) } };
      }
      return { json: d };
    });
  }

  updatePlan(actor: User, id: string, body: PlanPatchInput) {
    return this.db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query('UPDATE procurement_plans SET title = coalesce($2, title), status = coalesce($3, status) WHERE id = $1',
        [id, body.title ?? null, body.status ?? null]);
      if (!rowCount) throw notFound();
      return this.planDetail(tx, id);
    });
  }

  /** Recalculate against today's collections and snapshots — same release, checklist kept. */
  refreshPlan(actor: User, id: string) {
    return this.db.asActor(actor, async (tx) => {
      const plan = (await tx.query('SELECT * FROM procurement_plans WHERE id = $1', [id])).rows[0];
      if (!plan) throw notFound();
      const prefs = PreferencesInput.parse(plan.preferences);
      // Collections deleted since the plan was saved simply drop out of the deduction.
      const existing = prefs.collectionIds
        ? (await tx.query('SELECT id FROM user_collections WHERE id = ANY($1)', [prefs.collectionIds])).rows.map((r) => r.id as string)
        : undefined;
      const p = await presentPreparation(tx, await prepare(tx, plan.release_id, actor.userId, { ...prefs, collectionIds: existing }), await instructionsPrice(tx, plan.release_id));
      const keep = new Map((await tx.query(
        `SELECT l.part_id, l.color_id, l.optional, x.manual_status, x.note FROM external_purchase_checklist x JOIN procurement_plan_lines l ON l.id = x.line_id
          WHERE x.plan_id = $1`, [id])).rows.map((r) => [`${r.part_id}|${r.color_id}|${r.optional}`, { status: r.manual_status, note: r.note }]));
      await writeLines(tx, id, p, keep);
      await tx.query('UPDATE procurement_plans SET summary = $2, snapshot_at = now() WHERE id = $1', [id, JSON.stringify(summaryOf(p))]);
      await audit(tx, { actorId: actor.userId, action: 'plan.refreshed', objectType: 'procurement_plan', objectId: id });
      return this.planDetail(tx, id);
    });
  }

  deletePlan(actor: User, id: string) {
    return this.db.asActor(actor, async (tx) => {
      const { rowCount } = await tx.query('DELETE FROM procurement_plans WHERE id = $1', [id]);
      if (!rowCount) throw notFound();
      return { ok: true };
    });
  }

  updateChecklist(actor: User, id: string, lineId: string, body: ChecklistInput) {
    return this.db.asActor(actor, async (tx) => {
      const { rows } = await tx.query(
        `UPDATE external_purchase_checklist SET manual_status = coalesce($3, manual_status), note = coalesce($4, note)
          WHERE line_id = $2 AND plan_id = $1 RETURNING manual_status, note, updated_at`,
        [id, lineId, body.manualStatus ?? null, body.note ?? null]);
      if (!rows[0]) throw notFound();
      return { status: rows[0].manual_status, note: rows[0].note, updatedAt: rows[0].updated_at };
    });
  }
}

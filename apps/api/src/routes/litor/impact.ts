import { and, eq } from 'drizzle-orm';
import { revisions } from '@lefa/db';
import { pinImpact, type LocalInstance, type PinImpact } from '@lefa/pipeline/revisions';
import { db } from '@api/lib/db';
import { authed, json, problem } from './auth';
import { jsonBody, ownedProject } from './owned';

const MAX_PARTS = 50_000;
const ID = /^[0-9]{1,20}$/;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 응답 모양 (docs/litor-api.md): 피드백 행처럼 snake_case */
const shape = (i: PinImpact) => ({
  from: i.from, to: i.to, ready: i.ready, total: i.total,
  stay: i.pins.filter((p) => p.outcome === 'stay').length,
  move: i.pins.filter((p) => p.outcome === 'move').length,
  orphaned: i.pins.filter((p) => p.outcome === 'orphaned').length,
  pins: i.pins.map((p) => ({ comment_id: p.commentId, number: p.number, part: p.partId, reason: p.reason, outcome: p.outcome, body: p.body, author: p.author })),
});

/**
 * POST /api/litor/v1/projects/:id/pin-impact { revision } | { parts: [{ id, part, color, transform }] } — Publish 전에: 지금 버전의 핀이 어떻게 되는지.
 * revision: 그 버전을 공개할 때 (Studio의 Make current 미리 보기와 같다). parts: Litor에서 아직 올리지 않은 모델을 Sync하고 공개할 때.
 * 아무것도 바꾸지 않는다
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  const p = await ownedProject(user, id);
  if (!p) return problem(404, 'Project not found.');
  const b = await jsonBody(req);
  if (!b || (b.revision === undefined) === (b.parts === undefined)) return problem(400, 'Send { "revision": N } or { "parts": [{ "id", "part", "color", "transform" }] }.');
  if (b.revision !== undefined) {
    const n = b.revision;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 1e9) return problem(400, 'revision must be a revision number.');
    const [rv] = await db.select({ id: revisions.id }).from(revisions).where(and(eq(revisions.projectId, id), eq(revisions.number, n)));
    if (!rv) return problem(404, `Version ${n} not found.`);
    return json({ impact: shape(await pinImpact(db, id, { revisionId: rv.id })) });
  }
  if (!Array.isArray(b.parts)) return problem(400, 'parts must be a list.');
  if (b.parts.length > MAX_PARTS) return problem(400, `Send up to ${MAX_PARTS.toLocaleString('en')} parts.`);
  const instances: LocalInstance[] = [];
  for (const [i, raw] of (b.parts as unknown[]).entries()) {
    const x = (raw ?? {}) as Record<string, unknown>;
    if (typeof x.id !== 'string' || !ID.test(x.id) || BigInt(x.id) > 0xffff_ffff_ffff_ffffn) return problem(400, `Part ${i + 1}: id must be a part instance id as a decimal string.`);
    if (typeof x.part !== 'string' || !x.part.trim() || x.part.length > 60) return problem(400, `Part ${i + 1}: part must be an LDraw part number like "3001".`);
    if (typeof x.color !== 'number' || !Number.isInteger(x.color) || x.color < 0) return problem(400, `Part ${i + 1}: color must be an LDraw colour code (a whole number from 0).`);
    if (!Array.isArray(x.transform) || x.transform.length !== 16 || !x.transform.every(finite)) return problem(400, `Part ${i + 1}: transform must be 16 numbers (a column-major 4x4 in mm).`);
    instances.push({ id: BigInt(x.id).toString(), designation: x.part, color: x.color, transform: x.transform as number[] });
  }
  return json({ impact: shape(await pinImpact(db, id, { instances })) });
}

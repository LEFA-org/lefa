import { eq } from 'drizzle-orm';
import { wantedLines } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { exportFile } from '@api/lib/parts/export';
import { toBrickLinkXml } from '@api/lib/parts/io';
import { planItems, type Plan } from '@api/lib/parts/optimize';
import { latestPlan } from '@api/lib/parts/plan';
import { approvalsOf } from '@api/lib/parts/plan-view';
import { applyApprovals } from '@api/lib/parts/substitutes';
import { ownWanted } from '@api/lib/queries/parts';

// GET /api/wanted/:id/export?format=bricklink|csv — 아직 받지 않은 수량만
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await getViewer(); if (!v) return new Response('Log in first.', { status: 401 });
  const { id } = await params; const l = await ownWanted(v.id, id); if (!l) return new Response('Not found', { status: 404 });
  const lines = (await db.select().from(wantedLines).where(eq(wantedLines.listId, id))).map((x) => ({ part: x.part, color: x.color, qty: x.qty - x.received })).filter((x) => x.qty > 0);
  return exportFile(lines, new URL(req.url).searchParams.get('format') ?? 'bricklink', l.name);
}

/**
 * GET /api/wanted/:id/plan.xml?which=all|rare|rest — 최근 구매 계획을 BrickLink Wanted List로 (품목 · 색 · 조건 · MAXPRICE · 이유).
 * rare: 구하기 어려운 줄만 (먼저 따로 채운다), rest: 나머지 (Easy Buy에)
 */
export async function PLAN(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await getViewer(); if (!v) return new Response('Log in first.', { status: 401 });
  const { id } = await params; const l = await ownWanted(v.id, id); if (!l) return new Response('Not found', { status: 404 });
  const p = await latestPlan(id);
  if (!p || p.status !== 'ready' || !p.plan) return new Response('Make a plan first.', { status: 409 });
  const q = new URL(req.url).searchParams.get('which');
  const which = q === 'rare' || q === 'rest' ? q : 'all';
  const safe = l.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'parts';
  // 승인한 대체만 적용한다 — 승인하지 않은 제안은 내보내기에 들어가지 않는다 (09-09)
  return new Response(toBrickLinkXml(planItems(applyApprovals(p.plan as Plan, await approvalsOf(id)), which)), { headers: { 'content-type': 'application/xml; charset=utf-8', 'content-disposition': `attachment; filename="${safe}-plan${which === 'all' ? '' : `-${which}`}.xml"` } });
}

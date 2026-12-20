import { eq } from 'drizzle-orm';
import { wantedLines } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { exportFile } from '@api/lib/parts/export';
import { toBrickLinkXml } from '@api/lib/parts/io';
import { planFileSummary, planItems, planLeftOut, type Plan } from '@api/lib/parts/optimize';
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
  const sp = new URL(req.url).searchParams; const q = sp.get('which');
  const which = q === 'rare' || q === 'rest' ? q : 'all';
  const safe = l.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'parts';
  // 승인한 대체만 적용한다 — 승인하지 않은 제안은 내보내기에 들어가지 않는다 (09-09). 상한가(MAXPRICE)는 기본 꺼짐 — ?max=1일 때만 넣는다
  const plan = applyApprovals(p.plan as Plan, await approvalsOf(id));
  const maxPrice = sp.get('max') === '1';
  // 확인한 항목만(?unconfirmed=0): 직접 고른 때만 번호 · 색을 확인하지 않은 줄을 뺀다. 뺀 것은 파일 끝 메모와 summary에 적는다
  const onlyChecked = sp.get('unconfirmed') === '0';
  // 다운로드 전 대조: ?summary=1이면 파일 대신 품목 수 · 총수량 · 뺀 줄을 돌려준다. 희귀 + 나머지는 전체와 합이 같고 겹치지 않는다
  if (sp.get('summary') === '1') return Response.json(planFileSummary(plan, { which, onlyChecked }));
  const items = planItems(plan, which, { maxPrice, onlyChecked });
  const left = onlyChecked ? planLeftOut(plan) : [];
  const tail = [
    ...(left.length ? [`Left out because you chose to export checked lines only: ${left.map((x) => `${x.part} ${x.colour} x${x.qty}`).join('; ')}`] : []),
    ...(which !== 'all' ? ['This is one half of a split list. Don\'t import it together with the whole list, or the quantities are doubled.'] : []),
  ].map((x) => `<!-- ${x.replace(/--/g, '-')} -->\n`).join('');
  return new Response(toBrickLinkXml(items) + tail, { headers: { 'content-type': 'application/xml; charset=utf-8', 'content-disposition': `attachment; filename="${safe}-plan${which === 'all' ? '' : `-${which}`}.xml"` } });
}

import { eq } from 'drizzle-orm';
import { projects } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { catalog } from '@api/lib/parts/catalog';
import { lineKey } from '@api/lib/parts/colour-choice';
import { sumLines } from '@api/lib/wanted';
import { exportFile } from '@api/lib/parts/export';
import { choicesOf } from '@api/lib/queries/part-colors';
import { checkedLines, costEstimate, unconfirmedNote, type ExportLine } from '@api/lib/queries/part-checks';
import { buildThis } from '@api/lib/queries/parts';
import { bom } from '@api/lib/queries/project';
import { revisionAccess } from '@api/lib/queries/revisions';

// GET /api/projects/:id/missing?rev=<revisionId>&format=bricklink|csv — 내 부품과 견줘 모자란 것
// ?all=1 이면 부품 목록 전체(BOM)를 CSV로 (format=bricklink면 BrickLink XML, bl-csv면 BrickLink 번호와 확인 상태가 있는 CSV) — 로그인하지 않아도 부품 목록을 볼 수 있으면 받는다
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const sp = new URL(req.url).searchParams;
  const v = await getViewer(); if (!v && sp.get('all') !== '1') return new Response('Log in first.', { status: 401 });
  const [p] = await db.select({ title: projects.title, rev: projects.currentRevisionId }).from(projects).where(eq(projects.id, id));
  const rev = sp.get('rev') ?? p?.rev; if (!p || !rev) return new Response('Not found', { status: 404 });
  const acc = await revisionAccess(v?.id ?? null, rev); if (!acc?.canParts || acc.projectId !== id) return new Response('The parts list isn’t shared.', { status: 403 });
  if (sp.get('all') === '1' && (sp.get('format') === 'bricklink' || sp.get('format') === 'bl-csv')) return checkedExport(id, rev, p.title, v?.id ?? null, sp);
  if (sp.get('all') === '1') return bomCsv(rev, p.title, v?.id ?? null);
  if (!v) return new Response('Log in first.', { status: 401 });
  const b = await buildThis(v.id, rev); if (!b) return new Response('Not ready', { status: 409 });
  // 내가 고른 색(09-06)이 들어간 색으로 — 같은 부품 · 색이 겹치면 한 줄로
  const lines = sumLines([...b.rows.values()].filter((r) => r.missing > 0).map((r) => ({ part: r.part, color: r.color, qty: r.missing })));
  return exportFile(lines, sp.get('format') ?? 'bricklink', `${p.title} missing`);
}

const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
/** 부품 목록 전체: 부품 번호 · 이름 · 분류 · 색 번호 · 색 이름 · 수량. 로그인했고 내가 고른 색(09-06)이 있으면 "Your colour" 두 칸이 더 붙는다 — 원래 색 칸은 그대로 */
async function bomCsv(rev: string, title: string, viewerId: string | null): Promise<Response> {
  const parts = await bom(rev); if (!parts) return new Response('Not ready', { status: 409 });
  const choices = viewerId ? await choicesOf(viewerId, rev) : new Map<string, number>();
  const cat = choices.size ? await catalog() : null;
  const rows = parts.lines.map((l) => {
    const c = choices.get(lineKey(l.designation, l.color.code));
    return [l.designation, l.name, l.category, l.color.code, l.color.name, l.count, ...(cat ? [c ?? '', c === undefined ? '' : cat.colors[String(c)]?.[0] ?? `Colour ${c}`] : [])].map(cell).join(',');
  });
  const safe = title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'parts';
  return new Response([`Part,Name,Category,Color,Color name,Quantity${cat ? ',Your colour,Your colour name' : ''}`, ...rows].join('\n') + '\n', { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${safe}-bom.csv"` } });
}

/**
 * 내보내기 (PT03 · PT07): 창작자가 확인한 BrickLink 번호 · 색으로. 확인이 안 된 줄에는 메모를 달고, BrickLink 번호를 못 찾은 줄은 XML에서 빼고 파일 끝에 적는다.
 * what: all(전체) · need(내 부품을 빼고 아직 필요한 것 — 로그인) · rare · common(구하기 어려운 줄 · 나머지, 캐시된 시세로). unconfirmed=0이면 확인 안 된 줄을 뺀다
 */
async function checkedExport(projectId: string, rev: string, title: string, viewerId: string | null, sp: URLSearchParams): Promise<Response> {
  const parts = await bom(rev); if (!parts) return new Response('Not ready', { status: 409 });
  let { lines } = await checkedLines(projectId, parts.lines);
  const what = sp.get('what') ?? 'all';
  if (what === 'need') {
    if (!viewerId) return new Response('Log in first.', { status: 401 });
    const b = await buildThis(viewerId, rev); if (!b) return new Response('Not ready', { status: 409 });
    lines = lines.map((l) => ({ ...l, qty: b.rows.get(l.key)?.missing ?? l.qty })).filter((l) => l.qty > 0);
  } else if (what === 'rare' || what === 'common') {
    const hard = new Set((await costEstimate(lines)).hard.map((h) => lineKey(h.part, h.color)));
    lines = lines.filter((l) => hard.has(l.key) === (what === 'rare'));
  }
  if (sp.get('unconfirmed') === '0') lines = lines.filter((l) => l.status !== 'check');
  const suffix = what === 'all' ? '' : ` ${what}`;
  if (sp.get('format') === 'bl-csv') return blCsv(lines, `${title}${suffix}`);
  const found = lines.filter((l) => l.item !== null && l.status !== 'missing'); const left = lines.filter((l) => !found.includes(l));
  const tail = left.length ? [`Not in BrickLink's catalogue, left out of this file: ${left.map((l) => `${l.part} ${l.colour} x${l.qty}`).join('; ')}`] : [];
  return exportFile(found.map((l) => ({ part: l.part, color: l.color, qty: l.qty, bl: { itemId: l.item!, color: l.blColor }, note: l.status === 'check' ? unconfirmedNote(l.part, l.color, l.reasons) : null })), 'bricklink', `${title}${suffix}`, tail);
}

const CHECK_TEXT = { matched: 'Matched', checked: 'Checked by the creator', missing: 'Not found' } as const;
/** BrickLink CSV: 부품 · 이름 · 색 · 수량 · BrickLink 번호 · 색 번호 · 확인 상태 (값은 없다) */
function blCsv(lines: ExportLine[], title: string): Response {
  const rows = lines.map((l) => [l.part, l.name, l.colour, l.qty, l.item ?? '', l.blColor ?? '', l.status === 'check' ? unconfirmedNote(l.part, l.color, l.reasons) : CHECK_TEXT[l.status]].map(cell).join(','));
  const safe = title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'parts';
  return new Response(['Part,Name,Colour,Quantity,BrickLink ID,BrickLink colour,Check', ...rows].join('\n') + '\n', { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${safe}-bricklink.csv"` } });
}

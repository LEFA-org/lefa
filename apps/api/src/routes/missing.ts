import { eq } from 'drizzle-orm';
import { projects } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { catalog } from '@api/lib/parts/catalog';
import { resolveLine } from '@api/lib/parts/check';
import { colorInfo } from '@api/lib/parts/lookup';
import { lineKey } from '@api/lib/parts/colour-choice';
import { sumLines } from '@api/lib/wanted';
import { exportFile } from '@api/lib/parts/export';
import { priceCondOf } from '@api/lib/parts/price-cond';
import { choicesOf } from '@api/lib/queries/part-colors';
import { checkedLines, condOf, costEstimate, pricePlanOf, unconfirmedNote, type ExportLine } from '@api/lib/queries/part-checks';
import { buildThis } from '@api/lib/queries/parts';
import { bom } from '@api/lib/queries/project';
import { revisionAccess } from '@api/lib/queries/revisions';

// GET /api/projects/:id/missing?rev=<revisionId>&format=bricklink|csv — 내 부품과 견줘 모자란 것
// ?all=1 이면 부품 목록 전체(BOM)를 CSV로 (format=bricklink면 BrickLink XML, bl-csv면 BrickLink 번호와 확인 상태가 있는 CSV) — 로그인하지 않아도 부품 목록을 볼 수 있으면 받는다 (CSV는 작품이 내려받기를 켰거나 주인일 때만)
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const sp = new URL(req.url).searchParams;
  const v = await getViewer(); if (!v && sp.get('all') !== '1') return new Response('Log in first.', { status: 401 });
  const [p] = await db.select({ title: projects.title, rev: projects.currentRevisionId, owner: projects.ownerId, permissions: projects.permissions }).from(projects).where(eq(projects.id, id));
  const rev = sp.get('rev') ?? p?.rev; if (!p || !rev) return new Response('Not found', { status: 404 });
  const acc = await revisionAccess(v?.id ?? null, rev); if (!acc?.canParts || acc.projectId !== id) return new Response('The parts list isn’t shared.', { status: 403 });
  // 내려받기를 끈 작품(설정 "The PDF and a CSV of the parts"): CSV는 주인만. BrickLink에 올려 사는 Wanted List(XML)는 그대로
  const csv = sp.get('all') === '1' ? sp.get('format') !== 'bricklink' : sp.get('format') === 'csv';
  if (csv && !p.permissions.allowDownloads && p.owner !== v?.id) return new Response('The parts list isn’t shared.', { status: 403 });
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

type OutLine = ExportLine & { cond: 'new' | 'used' | 'any' };
const countOf = (xs: { qty: number }[]) => ({ items: xs.length, qty: xs.reduce((n, l) => n + l.qty, 0) });

/**
 * 내보내기 (PT03 · PT07 · PRD S4): 창작자가 확인한 BrickLink 번호 · 색으로. 세 경로가 서로 섞이지 않는다.
 *  what=all  작품 전체: 원본 전체 번호 · 색 · 수량 (보유 · 개인 변경안을 섞지 않는다, 상태는 상관없음)
 *  what=need 내 구매 목록(기본): 내 부품을 뺀 남은 수량 + 승인한 번호 · 색 · 줄별 새것/중고. 상한가(MAXPRICE)는 없다 (로그인)
 *  what=needrare | needcommon  내 구매 목록을 구하기 어려운 부품 · 나머지 두 파일로 가른 것 (로그인). 두 파일의 합 = 내 구매 목록, 겹치지 않는다
 *  what=rare | common  작품 전체를 같은 식으로 가른 것 (내보내기 창의 "Split for buying" — 예전 그대로)
 * 확인이 안 된 줄은 메모를 달아 넣는다 — 직접 unconfirmed=0(확인한 항목만)을 고른 때만 빼고, 뺀 것은 파일 끝 주석과 summary에 적는다. BrickLink 번호를 못 찾은 줄도 파일 끝에 적는다.
 * summary=1: 파일 대신 품목 수 · 총수량 · 제외 내역을 JSON으로 (다운로드 전 대조)
 */
async function checkedExport(projectId: string, rev: string, title: string, viewerId: string | null, sp: URLSearchParams): Promise<Response> {
  const parts = await bom(rev); if (!parts) return new Response('Not ready', { status: 409 });
  const [{ cat, lines: base }, price] = await Promise.all([checkedLines(projectId, parts.lines), pricePlanOf(projectId)]);
  const what = sp.get('what') ?? 'all';
  const personal = what === 'need' || what === 'needrare' || what === 'needcommon';
  const half: 'rare' | 'common' | null = what === 'rare' || what === 'needrare' ? 'rare' : what === 'common' || what === 'needcommon' ? 'common' : null;
  let lines: OutLine[] = base.map((l) => ({ ...l, cond: 'any' as const }));
  if (personal) {
    if (!viewerId) return new Response('Log in first.', { status: 401 });
    const b = await buildThis(viewerId, rev); if (!b) return new Response('Not ready', { status: 409 });
    // 줄별 새것/중고: 창작자가 정한 대로 (정하지 않은 줄은 새것) — 시세를 새것으로 쳤으니 파일도 같은 상태로
    // 내가 색을 바꿔 골랐으면 그 색으로 (창작자가 확인한 번호 · 색은 원래 색에만 맞다 — 구매 계획이 목록을 만들 때와 같은 규칙)
    lines = lines.map((l) => {
      const row = b.rows.get(l.key); const swapped = row && row.color !== l.color;
      const own = swapped ? { ...resolveLine(cat, l.part, row.color), color: row.color, colour: colorInfo(cat, row.color).name, key: lineKey(l.part, row.color) } : {};
      return { ...l, ...own, qty: row?.missing ?? l.qty, cond: priceCondOf(condOf(price, l.key)) };
    }).filter((l) => l.qty > 0);
  }
  const hardKeys = half || sp.get('summary') === '1' ? new Set((await costEstimate(lines, price)).hard.map((h) => lineKey(h.part, h.color))) : null;
  const part = (xs: OutLine[], w: 'rare' | 'common') => xs.filter((l) => hardKeys!.has(l.key) === (w === 'rare'));
  let chosen = lines;
  if (half) chosen = part(lines, half);
  // 확인한 항목만 내보내기: 직접 고른 때만 확인 안 된 줄을 뺀다
  const onlyChecked = sp.get('unconfirmed') === '0';
  const dropped = onlyChecked ? chosen.filter((l) => l.status === 'check') : [];
  if (onlyChecked) chosen = chosen.filter((l) => l.status !== 'check');
  const found = chosen.filter((l) => l.item !== null && l.status !== 'missing'); const left = chosen.filter((l) => !found.includes(l) && !dropped.includes(l));
  const why = (l: OutLine, r: string) => ({ part: l.part, colour: l.colour, qty: l.qty, why: r });
  const excluded = [...left.map((l) => why(l, 'not-in-catalogue')), ...dropped.map((l) => why(l, 'unconfirmed'))];
  if (sp.get('summary') === '1') {
    const need = onlyChecked ? lines.filter((l) => l.status !== 'check') : lines;
    const rare = part(need, 'rare'); const common = part(need, 'common'); const fit = (xs: OutLine[]) => xs.filter((l) => l.item !== null && l.status !== 'missing');
    const ids = new Set(rare.map((l) => l.key));
    return Response.json({ what, personal, file: countOf(found), excluded, files: { all: countOf(fit(need)), rare: countOf(fit(rare)), common: countOf(fit(common)) },
      // 희귀 + 나머지 = 전체, 겹치는 줄 없음
      splitMatches: fit(rare).length + fit(common).length === fit(need).length && fit(rare).reduce((n, l) => n + l.qty, 0) + fit(common).reduce((n, l) => n + l.qty, 0) === fit(need).reduce((n, l) => n + l.qty, 0) && !common.some((l) => ids.has(l.key)) });
  }
  const suffix = what === 'all' ? '' : ` ${what}`;
  if (sp.get('format') === 'bl-csv') return blCsv(chosen, `${title}${suffix}`);
  const tail = [
    ...(left.length ? [`Not in BrickLink's catalogue, left out of this file: ${left.map((l) => `${l.part} ${l.colour} x${l.qty}`).join('; ')}`] : []),
    ...(dropped.length ? [`Left out because you chose to export checked lines only: ${dropped.map((l) => `${l.part} ${l.colour} x${l.qty}`).join('; ')}`] : []),
    ...(half ? ['This is one half of a split list. Don\'t import it together with the whole list, or the quantities are doubled.'] : []),
  ];
  return exportFile(found.map((l) => ({ part: l.part, color: l.color, qty: l.qty, bl: { itemId: l.item!, color: l.blColor }, condition: l.cond, note: l.status === 'check' ? unconfirmedNote(l.part, l.color, l.reasons) : null })), 'bricklink', `${title}${suffix}`, tail);
}

const CHECK_TEXT = { matched: 'Matched', checked: 'Checked by the creator', missing: 'Not found' } as const;
/** BrickLink CSV: 부품 · 이름 · 색 · 수량 · BrickLink 번호 · 색 번호 · 확인 상태 (값은 없다) */
function blCsv(lines: ExportLine[], title: string): Response {
  const rows = lines.map((l) => [l.part, l.name, l.colour, l.qty, l.item ?? '', l.blColor ?? '', l.status === 'check' ? unconfirmedNote(l.part, l.color, l.reasons) : CHECK_TEXT[l.status]].map(cell).join(','));
  const safe = title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'parts';
  return new Response(['Part,Name,Colour,Quantity,BrickLink ID,BrickLink colour,Check', ...rows].join('\n') + '\n', { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${safe}-bricklink.csv"` } });
}

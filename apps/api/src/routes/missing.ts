import { eq } from 'drizzle-orm';
import { projects } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { exportFile } from '@api/lib/parts/export';
import { buildThis } from '@api/lib/queries/parts';
import { bom } from '@api/lib/queries/project';
import { revisionAccess } from '@api/lib/queries/revisions';

// GET /api/projects/:id/missing?rev=<revisionId>&format=bricklink|csv — 내 부품과 견줘 모자란 것
// ?all=1 이면 부품 목록 전체(BOM)를 CSV로 — 로그인하지 않아도 부품 목록을 볼 수 있으면 받는다
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const sp = new URL(req.url).searchParams;
  const v = await getViewer(); if (!v && sp.get('all') !== '1') return new Response('Log in first.', { status: 401 });
  const [p] = await db.select({ title: projects.title, rev: projects.currentRevisionId }).from(projects).where(eq(projects.id, id));
  const rev = sp.get('rev') ?? p?.rev; if (!p || !rev) return new Response('Not found', { status: 404 });
  const acc = await revisionAccess(v?.id ?? null, rev); if (!acc?.canParts || acc.projectId !== id) return new Response('The parts list isn’t shared.', { status: 403 });
  if (sp.get('all') === '1') return bomCsv(rev, p.title);
  if (!v) return new Response('Log in first.', { status: 401 });
  const b = await buildThis(v.id, rev); if (!b) return new Response('Not ready', { status: 409 });
  const lines = [...b.rows.values()].filter((r) => r.missing > 0).map((r) => ({ part: r.part, color: r.color, qty: r.missing }));
  return exportFile(lines, sp.get('format') ?? 'bricklink', `${p.title} missing`);
}

const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
/** 부품 목록 전체: 부품 번호 · 이름 · 분류 · 색 번호 · 색 이름 · 수량 */
async function bomCsv(rev: string, title: string): Promise<Response> {
  const parts = await bom(rev); if (!parts) return new Response('Not ready', { status: 409 });
  const rows = parts.lines.map((l) => [l.designation, l.name, l.category, l.color.code, l.color.name, l.count].map(cell).join(','));
  const safe = title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'parts';
  return new Response(['Part,Name,Category,Color,Color name,Quantity', ...rows].join('\n') + '\n', { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${safe}-bom.csv"` } });
}

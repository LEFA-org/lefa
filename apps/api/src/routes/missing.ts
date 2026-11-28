import { eq } from 'drizzle-orm';
import { projects } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { exportFile } from '@api/lib/parts/export';
import { buildThis } from '@api/lib/queries/parts';
import { revisionAccess } from '@api/lib/queries/revisions';

// GET /api/projects/:id/missing?rev=<revisionId>&format=bricklink|csv — 내 부품과 견줘 모자란 것
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await getViewer(); if (!v) return new Response('Log in first.', { status: 401 });
  const { id } = await params; const sp = new URL(req.url).searchParams;
  const [p] = await db.select({ title: projects.title, rev: projects.currentRevisionId }).from(projects).where(eq(projects.id, id));
  const rev = sp.get('rev') ?? p?.rev; if (!p || !rev) return new Response('Not found', { status: 404 });
  const acc = await revisionAccess(v.id, rev); if (!acc?.canParts || acc.projectId !== id) return new Response('The parts list isn’t shared.', { status: 403 });
  const b = await buildThis(v.id, rev); if (!b) return new Response('Not ready', { status: 409 });
  const lines = [...b.rows.values()].filter((r) => r.missing > 0).map((r) => ({ part: r.part, color: r.color, qty: r.missing }));
  return exportFile(lines, sp.get('format') ?? 'bricklink', `${p.title} missing`);
}

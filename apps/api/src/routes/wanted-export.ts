import { eq } from 'drizzle-orm';
import { wantedLines } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { exportFile } from '@api/lib/parts/export';
import { ownWanted } from '@api/lib/queries/parts';

// GET /api/wanted/:id/export?format=bricklink|csv — 아직 받지 않은 수량만
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await getViewer(); if (!v) return new Response('Log in first.', { status: 401 });
  const { id } = await params; const l = await ownWanted(v.id, id); if (!l) return new Response('Not found', { status: 404 });
  const lines = (await db.select().from(wantedLines).where(eq(wantedLines.listId, id))).map((x) => ({ part: x.part, color: x.color, qty: x.qty - x.received })).filter((x) => x.qty > 0);
  return exportFile(lines, new URL(req.url).searchParams.get('format') ?? 'bricklink', l.name);
}

import { and, eq } from 'drizzle-orm';
import { revisions } from '@lefa/db';
import { db } from '@api/lib/db';
import { contentError } from '@api/lib/content-filter';
import { createWantedList, wantedPage, type WantedLine } from '@api/lib/wanted';
import { authed, json, problem } from './auth';
import { jsonBody, ownedProject } from './owned';

const MAX_LINES = 5000;
const MAX_QTY = 100_000;
const PART = /^[a-z0-9][a-z0-9_.-]{0,39}$/;
const int = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** 본문의 줄 — 첫 잘못된 줄에서 그 까닭 (아무것도 만들지 않는다) */
function readLines(b: Record<string, unknown> | null): WantedLine[] | Response {
  if (!b || !Array.isArray(b.lines) || !b.lines.length) return problem(400, 'Send { "lines": [{ "part", "color", "qty" }] } with at least one line.');
  if (b.lines.length > MAX_LINES) return problem(400, `A list can have up to ${MAX_LINES.toLocaleString('en')} lines.`);
  const lines: WantedLine[] = [];
  for (const [i, raw] of (b.lines as unknown[]).entries()) {
    const l = (raw ?? {}) as Record<string, unknown>;
    const part = typeof l.part === 'string' ? l.part.trim().toLowerCase().replace(/\.dat$/, '') : '';
    if (!PART.test(part)) return problem(400, `Line ${i + 1}: part must be an LDraw part number like "3001".`);
    if (!int(l.color, 0, 2 ** 31 - 1)) return problem(400, `Line ${i + 1}: color must be an LDraw colour code (a whole number from 0).`);
    if (!int(l.qty, 1, MAX_QTY)) return problem(400, `Line ${i + 1}: qty must be a whole number from 1 to ${MAX_QTY.toLocaleString('en')}.`);
    lines.push({ part, color: l.color, qty: l.qty });
  }
  return lines;
}

const nameOf = (b: Record<string, unknown>) => (typeof b.name === 'string' ? b.name.trim().slice(0, 120) : '');

/**
 * POST /api/litor/v1/projects/:id/wanted { name?, revision?, lines: [{ part, color, qty }] } — Litor 부품 목록 → Wanted List
 * part는 LDraw 부품 번호(.dat 없이), color는 LDraw 색 코드. 같은 부품 · 색은 더한다. 재고 · 견적 · 결제는 웹에서
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  const p = await ownedProject(user, id);
  if (!p) return problem(404, 'Project not found.');
  const b = await jsonBody(req);
  const lines = readLines(b);
  if (lines instanceof Response) return lines;
  let revisionId: string | null = null; let label = '';
  if (b!.revision !== undefined && b!.revision !== null) {
    if (!int(b!.revision, 1, 1e9)) return problem(400, 'revision must be a revision number.');
    const [rv] = await db.select({ id: revisions.id }).from(revisions).where(and(eq(revisions.projectId, id), eq(revisions.number, b!.revision)));
    if (!rv) return problem(404, `This project has no v${b!.revision}.`);
    revisionId = rv.id; label = ` (v${b!.revision})`;
  }
  const rude = contentError(nameOf(b!));
  if (rude) return problem(400, rude);
  const name = nameOf(b!) || `${p.title} — parts${label}`;
  const listId = await createWantedList(user, { name, projectId: id, revisionId }, lines);
  return json({ wanted: { id: listId, url: wantedPage(listId) } }, 201);
}

/**
 * POST /api/litor/v1/wanted { name?, lines } — 프로젝트 없이: LEFA에 올리지 않은 모델의 부품 목록으로 Wanted List.
 * 줄 · 한도는 프로젝트의 것과 같다. 목록은 토큰 주인의 것이고 어느 프로젝트에도 붙지 않는다 (revision은 받지 않는다)
 */
export async function STANDALONE(req: Request) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const b = await jsonBody(req);
  const lines = readLines(b);
  if (lines instanceof Response) return lines;
  if (b!.revision !== undefined && b!.revision !== null) return problem(400, 'A list without a project has no revision. Use /projects/:id/wanted for a project’s version.');
  const rude = contentError(nameOf(b!));
  if (rude) return problem(400, rude);
  const name = nameOf(b!) || 'Parts from Litor';
  const listId = await createWantedList(user, { name }, lines);
  return json({ wanted: { id: listId, url: wantedPage(listId) } }, 201);
}

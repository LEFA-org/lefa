// 작품의 판매 · 받기 링크 (S1 · EXT-01 ~ 07): 주인 편집 · 공개 페이지 · /out 리다이렉트가 쓴다. 주소 규칙은 link-policy, 공개 판단은 visibility
import { and, asc, eq, sql } from 'drizzle-orm';
import { appeals, externalLinks, projects, type ExternalLinkKind, type ExternalLinkSaleStatus } from '@lefa/db';
import { contentError } from './content-filter';
import { db } from './db';
import { checkExternalLink, MAX_EXTERNAL_LINKS, type ExternalLinkInput, type ExternalLinkValues } from './link-policy';
import { reasonLabel } from './reports';
import { projectVisible } from './visibility';

/** 공개 페이지에 보일 것 — 주소 대신 /out/:id로 보낸다 (도착지 호스트만 미리 보여 준다) */
export type PublicLink = { id: string; kind: ExternalLinkKind; label: string; host: string; saleStatus: ExternalLinkSaleStatus };
/** 주인의 Studio: 주소 · 누른 수 · 숨겨졌으면 사유 */
export type OwnerLink = PublicLink & { url: string; clicks: number; hidden: { reason: string; message: string; appeal: 'open' | 'accepted' | 'rejected' | null } | null };

const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, '');

/** 이 프로젝트의 링크 (숨긴 것 빼고, 순서대로). 프로젝트를 볼 수 있는지는 부르는 쪽(로더)이 이미 확인했다 */
export async function publicLinks(projectId: string): Promise<PublicLink[]> {
  const rows = await db.select().from(externalLinks).where(and(eq(externalLinks.projectId, projectId), sql`${externalLinks.hiddenAt} is null`)).orderBy(asc(externalLinks.position), asc(externalLinks.createdAt));
  return rows.map((r) => ({ id: r.id, kind: r.kind, label: r.label, host: hostOf(r.url), saleStatus: r.saleStatus }));
}

/** 주인이 보는 링크 전부 (숨긴 것도 사유 · 이의 제기 상태와 함께) */
export async function ownerLinks(projectId: string): Promise<OwnerLink[]> {
  const rows = await db.select().from(externalLinks).where(eq(externalLinks.projectId, projectId)).orderBy(asc(externalLinks.position), asc(externalLinks.createdAt));
  return Promise.all(rows.map(async (r) => {
    const m = r.hiddenAt ? r.moderation : null;
    const [a] = m ? await db.select({ status: appeals.status }).from(appeals).where(and(eq(appeals.targetKind, 'link'), eq(appeals.targetId, r.id), eq(appeals.decisionAt, new Date(m.at)))) : [];
    return { id: r.id, kind: r.kind, label: r.label, host: hostOf(r.url), saleStatus: r.saleStatus, url: r.url, clicks: r.clicks,
      hidden: r.hiddenAt ? { reason: reasonLabel(m?.reason ?? 'other'), message: m?.message ?? '', appeal: a?.status ?? null } : null };
  }));
}

const isOwner = async (userId: string, projectId: string) =>
  !!(await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), eq(projects.ownerId, userId))))[0];
/** 이 사람의 링크면 그 프로젝트 id */
async function linkProject(userId: string, linkId: string): Promise<string | null> {
  const [r] = await db.select({ projectId: externalLinks.projectId }).from(externalLinks).innerJoin(projects, eq(projects.id, externalLinks.projectId))
    .where(and(eq(externalLinks.id, linkId), eq(projects.ownerId, userId)));
  return r?.projectId ?? null;
}

type Result = { ok: true; id: string } | { error: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_YOURS = 'This work isn’t yours, or it was deleted.';

export async function addLink(userId: string, projectId: string, input: ExternalLinkInput): Promise<Result> {
  if (!UUID.test(String(projectId)) || !(await isOwner(userId, projectId))) return { error: NOT_YOURS };
  const c = checkExternalLink(input ?? {});
  if (!c.ok) return { error: c.error };
  const rude = contentError(c.value.label);
  if (rude) return { error: rude };
  return db.transaction(async (tx) => {
    // 한 프로젝트의 추가는 한 번에 하나씩 — 동시에 눌러도 8개를 넘지 않게
    await tx.execute(sql`select 1 from projects where id = ${projectId} for update`);
    const [n] = await tx.execute(sql`select count(*)::int as n, coalesce(max(position), -1)::int as last from external_links where project_id = ${projectId}`) as unknown as { n: number; last: number }[];
    if ((n?.n ?? 0) >= MAX_EXTERNAL_LINKS) return { error: `A work can have up to ${MAX_EXTERNAL_LINKS} sales and download links.` };
    const [row] = await tx.insert(externalLinks).values({ projectId, ...c.value, position: (n?.last ?? -1) + 1 }).returning({ id: externalLinks.id });
    return { ok: true as const, id: row!.id };
  });
}

export async function updateLink(userId: string, linkId: string, input: ExternalLinkInput): Promise<Result> {
  if (!UUID.test(String(linkId)) || !(await linkProject(userId, linkId))) return { error: NOT_YOURS };
  const c = checkExternalLink(input ?? {});
  if (!c.ok) return { error: c.error };
  const [was] = await db.select({ label: externalLinks.label }).from(externalLinks).where(eq(externalLinks.id, linkId));
  const rude = was?.label === c.value.label ? null : contentError(c.value.label); // 고친 이름만 본다
  if (rude) return { error: rude };
  await db.update(externalLinks).set(c.value).where(eq(externalLinks.id, linkId)); // 숨긴 링크는 고쳐도 숨긴 채로 (운영자가 다시 본다)
  return { ok: true, id: linkId };
}

export async function removeLink(userId: string, linkId: string): Promise<Result> {
  if (!UUID.test(String(linkId)) || !(await linkProject(userId, linkId))) return { error: NOT_YOURS };
  await db.delete(externalLinks).where(eq(externalLinks.id, linkId));
  return { ok: true, id: linkId };
}

/** 순서 바꾸기: 이 프로젝트의 링크 전부를 새 순서로 (빠지거나 남의 것이 섞이면 거절) */
export async function reorderLinks(userId: string, projectId: string, ids: string[]): Promise<Result> {
  if (!UUID.test(String(projectId)) || !(await isOwner(userId, projectId))) return { error: NOT_YOURS };
  const have = (await db.select({ id: externalLinks.id }).from(externalLinks).where(eq(externalLinks.projectId, projectId))).map((r) => r.id);
  const want = Array.isArray(ids) ? ids.map(String) : [];
  if (want.length !== have.length || new Set(want).size !== want.length || want.some((id) => !have.includes(id))) return { error: 'The links changed while you were editing. Reload the page and try again.' };
  await db.transaction(async (tx) => { for (const [i, id] of want.entries()) await tx.update(externalLinks).set({ position: i }).where(eq(externalLinks.id, id)); });
  return { ok: true, id: projectId };
}

/** 한 번에 저장할 줄 (WE04): 있던 링크면 id, 새 줄이면 id 없이 */
export type LinkRowInput = ExternalLinkInput & { id?: unknown };
export type SaveLinksResult = { ok: true; ids: string[] } | { error: string; row?: number };

/**
 * 편집기 Links 탭의 줄 전부를 한 번에 (WE04 · WE06): 목록에 없는 링크는 지우고, 있던 것은 고치고, 새 줄은 더하고, 순서는 받은 그대로.
 * 한 줄이라도 틀리면 아무것도 바꾸지 않고 그 줄(0부터)과 이유를 돌려준다 — 화면은 고치던 값을 그대로 둔다
 */
export async function saveLinks(userId: string, projectId: string, rows: LinkRowInput[]): Promise<SaveLinksResult> {
  if (!UUID.test(String(projectId)) || !(await isOwner(userId, projectId))) return { error: NOT_YOURS };
  if (!Array.isArray(rows)) return { error: 'Bad request.' };
  if (rows.length > MAX_EXTERNAL_LINKS) return { error: `A work can have up to ${MAX_EXTERNAL_LINKS} sales and download links.` };
  const values: (ExternalLinkValues & { id: string | null })[] = [];
  const labels = new Map((await db.select({ id: externalLinks.id, label: externalLinks.label }).from(externalLinks).where(eq(externalLinks.projectId, projectId))).map((r) => [r.id, r.label]));
  for (const [i, r] of rows.entries()) {
    const c = checkExternalLink(r ?? {});
    if (!c.ok) return { error: c.error, row: i };
    const id = r?.id == null || r.id === '' ? null : String(r.id);
    if (id !== null && !UUID.test(id)) return { error: 'The links changed while you were editing. Reload the page and try again.', row: i };
    const rude = id !== null && labels.get(id) === c.value.label ? null : contentError(c.value.label); // 새 줄 · 고친 이름만 본다
    if (rude) return { error: rude, row: i };
    values.push({ id, ...c.value });
  }
  const kept = values.flatMap((v) => (v.id ? [v.id] : []));
  if (new Set(kept).size !== kept.length) return { error: 'The links changed while you were editing. Reload the page and try again.' };
  return db.transaction(async (tx) => {
    // addLink과 같이 프로젝트 줄을 잠근다 — 두 창에서 동시에 저장해도 8개를 넘지 않는다
    await tx.execute(sql`select 1 from projects where id = ${projectId} for update`);
    const have = new Set((await tx.select({ id: externalLinks.id }).from(externalLinks).where(eq(externalLinks.projectId, projectId))).map((r) => r.id));
    if (kept.some((id) => !have.has(id))) return { error: 'The links changed while you were editing. Reload the page and try again.' };
    for (const id of have) if (!kept.includes(id)) await tx.delete(externalLinks).where(eq(externalLinks.id, id));
    const ids: string[] = [];
    for (const [position, { id, ...v }] of values.entries()) {
      if (id) { await tx.update(externalLinks).set({ ...v, position }).where(eq(externalLinks.id, id)); ids.push(id); continue; } // 숨긴 링크는 고쳐도 숨긴 채로
      const [row] = await tx.insert(externalLinks).values({ projectId, ...v, position }).returning({ id: externalLinks.id });
      ids.push(row!.id);
    }
    return { ok: true as const, ids };
  });
}

/** /out/:id가 넘길 곳: 숨기지 않은 링크이고 이 사람이 프로젝트를 볼 수 있을 때만 (projectVisible — 공개 규칙은 visibility 한 곳) */
export async function outTarget(viewerId: string | null, linkId: string): Promise<{ url: string; projectId: string; ownerId: string } | null> {
  if (!UUID.test(linkId)) return null;
  const [r] = await db.execute(sql`select l.url, l.project_id, pr.owner_id from external_links l join projects pr on pr.id = l.project_id
    where l.id = ${linkId} and l.hidden_at is null and ${projectVisible(viewerId)}`) as unknown as { url: string; project_id: string; owner_id: string }[];
  return r ? { url: r.url, projectId: r.project_id, ownerId: r.owner_id } : null;
}

/** 사람이 누른 것 하나를 센다 (recordEvent가 남긴 클릭만 — 봇 · 주인 본인은 이미 걸러졌다) */
export const countClick = (linkId: string) => db.update(externalLinks).set({ clicks: sql`${externalLinks.clicks} + 1` }).where(eq(externalLinks.id, linkId));

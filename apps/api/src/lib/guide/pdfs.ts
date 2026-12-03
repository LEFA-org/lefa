// 설명서 PDF와 모델 버전 (10-06). 정책은 docs/instructions-versions.md.
//  - PDF는 버전마다 하나 (instruction_pdfs). 올릴 때 버전을 고르고, 안 고르면 현재 버전
//  - 기본으로 내주는 것은 보고 있는(없으면 현재) 버전의 PDF뿐 — 다른 버전의 PDF를 말없이 내주지 않는다. 다른 버전은 버전 목록에서 눌러야 한다
//  - 만든 사람이 한 버전의 PDF를 내릴 수 있다(retire). 내린 PDF는 목록에도 내려받기에도 없다
import { and, eq, isNull, sql } from 'drizzle-orm';
import { instructionPdfs, projects, revisions } from '@lefa/db';
import { db } from '../db';
import { savePdf, type SaveResult } from '../media';
import { projectPublished } from '../visibility';

/** 남에게 보이는 PDF media id (instruction_pdfs 별칭 ip, projects 별칭 pr) — 공개된 프로젝트는 공개본, 아니면 고치는 쪽 (사진 · 표지와 같은 규칙) */
export const livePdf = (ip = 'ip', pr = 'pr') => sql`(case when ${projectPublished(pr)} then ${sql.raw(ip)}.published_media_id else ${sql.raw(ip)}.media_id end)`;

/** 올릴 때 붙일 버전: 고른 버전(이 프로젝트의 것이어야 한다) → 현재 버전 → 가장 최근 버전 → 없음 (모델이 없는 프로젝트) */
export async function pdfTarget(projectId: string, requested?: string | null): Promise<{ ok: true; revisionId: string | null } | { ok: false; error: string }> {
  if (requested) {
    const [r] = await db.select({ id: revisions.id }).from(revisions).where(and(eq(revisions.id, requested), eq(revisions.projectId, projectId)));
    return r ? { ok: true, revisionId: r.id } : { ok: false, error: 'That version isn’t in this project.' };
  }
  const [r] = await db.execute(sql`select coalesce(pr.current_revision_id, (select rv.id from revisions rv where rv.project_id = pr.id and rv.status <> 'failed' order by rv.number desc limit 1)) as id
    from projects pr where pr.id = ${projectId}`) as unknown as { id: string | null }[];
  return { ok: true, revisionId: r?.id ?? null };
}

const forRevision = (projectId: string, revisionId: string | null) =>
  and(eq(instructionPdfs.projectId, projectId), revisionId ? eq(instructionPdfs.revisionId, revisionId) : isNull(instructionPdfs.revisionId));

/** 이 버전의 설명서 PDF 올리기 (이미 있으면 바꾼다 · 내렸던 것도 다시 낸다). 주인 확인은 부르는 쪽이 한다 */
export async function setInstructions(ownerId: string, projectId: string, file: File, revisionId?: string | null): Promise<SaveResult & { revisionId?: string | null }> {
  const target = await pdfTarget(projectId, revisionId);
  if (!target.ok) return { ok: false, error: target.error };
  const r = await savePdf(ownerId, file);
  if (!r.ok) return r;
  await db.transaction(async (t) => {
    const done = await t.update(instructionPdfs).set({ mediaId: r.id, retiredAt: null, updatedAt: new Date() }).where(forRevision(projectId, target.revisionId)).returning({ id: instructionPdfs.id });
    if (!done.length) await t.insert(instructionPdfs).values({ projectId, revisionId: target.revisionId, mediaId: r.id });
    await t.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, projectId));
  });
  return { ...r, revisionId: target.revisionId };
}

/** 이 버전의 PDF를 지운다 (공개된 프로젝트는 "Publish changes"까지 남에게는 그대로). 공개된 적 없으면 줄도 지운다 */
export async function removeInstructions(projectId: string, revisionId: string | null): Promise<boolean> {
  const rows = await db.update(instructionPdfs).set({ mediaId: null, updatedAt: new Date() }).where(forRevision(projectId, revisionId)).returning({ id: instructionPdfs.id, pub: instructionPdfs.publishedMediaId });
  for (const r of rows) if (!r.pub) await db.delete(instructionPdfs).where(eq(instructionPdfs.id, r.id));
  if (rows.length) await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, projectId));
  return rows.length > 0;
}

/** 이 버전의 PDF 내리기 · 다시 내기. 바로 적용된다 (Publish changes를 기다리지 않는다) — 틀린 설명서를 급히 거둘 때 쓴다 */
export async function retireInstructions(projectId: string, revisionId: string | null, retired: boolean): Promise<boolean> {
  const rows = await db.update(instructionPdfs).set({ retiredAt: retired ? new Date() : null, updatedAt: new Date() }).where(forRevision(projectId, revisionId)).returning({ id: instructionPdfs.id });
  return rows.length > 0;
}

export type PdfVersion = { revisionId: string | null; /** 버전 번호 — 모델이 없는 프로젝트의 PDF는 null */ number: number | null; isCurrent: boolean; bytes: number; url: string };
export type InstructionGuide = {
  /** 보고 있는 버전 번호 (없으면 현재) · 현재 버전 번호 */
  forNumber: number | null; currentNumber: number | null;
  /** 이 버전의 PDF — 기본으로 내주는 것은 이것뿐이다 */
  match: { url: string; bytes: number; name: string } | null;
  /** 남에게 보이는 모든 버전의 PDF (최신 버전부터) — 내린 것은 없다 */
  pdfs: PdfVersion[];
  /** 내려받기를 허락했는지 (아니면 열어 보기만) */
  canDownload: boolean;
};

/** PDF 주소: 버전을 늘 적는다 (적지 않으면 현재 버전의 것이다). download=1은 내려받기 허락이 있을 때만 파일로 받는다 */
export const pdfUrl = (projectId: string, number: number | null, download = false) => `/api/projects/${projectId}/instructions?v=${number ?? 'none'}${download ? '&download=1' : ''}`;

type Row = { revision_id: string | null; number: number | null; is_current: boolean; storage_key: string; bytes: number | string };

/** 남에게 보이는 PDF들: 공개된 버전(또는 내 프로젝트)의 것만, 내린 것 제외 */
export async function livePdfs(projectId: string, viewerId: string | null): Promise<Row[]> {
  return await db.execute(sql`select ip.revision_id, rv.number, (rv.id is not null and rv.id = pr.current_revision_id) as is_current, m.storage_key, m.bytes
    from instruction_pdfs ip join projects pr on pr.id = ip.project_id join media m on m.id = ${livePdf()}
    left join revisions rv on rv.id = ip.revision_id
    where ip.project_id = ${projectId} and ip.retired_at is null and (ip.revision_id is null or pr.owner_id is not distinct from ${viewerId}::uuid or rv.published_at is not null)
    order by rv.number desc nulls last`) as unknown as Row[];
}

/** 프로젝트 페이지용: 보고 있는 버전(sel)의 PDF와 버전별 목록. 모델이 없는 프로젝트(sel 없음)는 버전 없는 PDF가 이 버전의 것이다 */
export async function instructionGuide(viewerId: string | null, project: { id: string; permissions: { allowDownloads: boolean }; isOwner: boolean }, sel: { number: number } | null, currentNumber: number | null): Promise<InstructionGuide> {
  const rows = await livePdfs(project.id, viewerId);
  const forNumber = sel?.number ?? null;
  const hit = rows.find((r) => r.number === forNumber);
  return {
    forNumber, currentNumber, canDownload: project.permissions.allowDownloads || project.isOwner,
    pdfs: rows.map((r) => ({ revisionId: r.revision_id, number: r.number, isCurrent: r.is_current, bytes: Number(r.bytes), url: pdfUrl(project.id, r.number) })),
    match: hit ? { url: pdfUrl(project.id, hit.number, true), bytes: Number(hit.bytes), name: hit.storage_key.split('/').pop() ?? 'instructions.pdf' } : null,
  };
}

export type PdfLookup = { ok: true; key: string; number: number | null } | { ok: false; error: string };
/**
 * 내려받기를 한 곳에서 정한다. v를 적지 않으면 현재 버전의 PDF만 — 현재 버전에 PDF가 없으면 다른 버전의 것을 대신 내주지 않고 어느 버전에 있는지만 알린다.
 * v=<번호>는 그 버전의 PDF (사람이 목록에서 골라 누른 것), v=none은 버전 없는 PDF. 내린 PDF · 공개 안 된 버전의 PDF는 주인에게도 내주지 않는다 (Studio에서 본다)
 */
export async function lookupPdf(viewerId: string | null, project: { id: string; current: { number: number } | null }, v: string | null | undefined): Promise<PdfLookup> {
  const rows = await livePdfs(project.id, viewerId);
  const explicit = v !== undefined && v !== null && v !== '';
  const want = explicit ? (v === 'none' ? null : Number(v)) : project.current?.number ?? null;
  if (want !== null && !Number.isInteger(want)) return { ok: false, error: 'Unknown version.' };
  const hit = rows.find((r) => r.number === want);
  if (hit) return { ok: true, key: hit.storage_key, number: hit.number };
  const have = rows.filter((r) => r.number !== null).map((r) => `v${r.number}`);
  const label = want === null ? 'this project' : `v${want}${!explicit ? ' (the current model)' : ''}`;
  return { ok: false, error: `There is no instructions PDF for ${label}.${have.length && !explicit ? ` PDFs exist for ${have.join(', ')} — open one by version.` : ''}` };
}

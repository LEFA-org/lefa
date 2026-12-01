// 조립 진행 저장 (10-02) · 단계 이미지 (10-04). 진행은 사람 × 버전마다 하나 — 만든 사람의 모델 · 부품 목록은 건드리지 않는다
import { and, eq, sql } from 'drizzle-orm';
import { buildProgress, revisionStepImages } from '@lefa/db';
import { revalidatePath } from '@api/request';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { saveImage } from '@api/lib/media';
import { stepImageRows, stepIndexes } from '@api/lib/queries/build';
import { bom } from '@api/lib/queries/project';
import { revisionAccess } from '@api/lib/queries/revisions';
import { rateLimited, SLOW_DOWN } from '@api/lib/limits';

export type BuildState = { ok?: boolean; error?: string; message?: string; step?: number; total?: number } | undefined;

const toStep = (v: unknown, total: number) => Math.min(Math.max(1, Math.trunc(Number(v)) || 1), total);

/** 이 버전을 보고 단계를 읽을 수 있는 사람의 단계 수 (아니면 null) */
async function stepsFor(viewerId: string, revisionId: string): Promise<number | null> {
  const a = await revisionAccess(viewerId, String(revisionId));
  if (!a || a.status !== 'ready' || !a.canParts) return null;
  return (await stepIndexes(a.id)).length || null;
}

/** 지금 단계를 저장한다 (단계를 넘길 때마다). step은 1부터의 순서 — ?step= 과 같다 */
export async function saveBuildProgress(revisionId: string, step: number): Promise<BuildState> {
  const v = await getViewer();
  if (!v) return { error: 'Sign in to save your progress.' };
  const total = await stepsFor(v.id, revisionId);
  if (!total) return { error: 'This version has no build steps.' };
  const s = toStep(step, total);
  await db.insert(buildProgress).values({ userId: v.id, revisionId, step: s, total })
    .onConflictDoUpdate({ target: [buildProgress.userId, buildProgress.revisionId], set: { step: s, total, updatedAt: new Date() } });
  return { ok: true, step: s, total };
}

/** 로그인하기 전에 이 기기에 저장해 둔 진행을 계정으로 (10-02). 이미 계정에 있는 버전은 덮어쓰지 않는다 — 계정의 것이 먼저다 */
export async function importBuildProgress(entries: { revisionId: string; step: number }[]): Promise<BuildState & { imported?: number }> {
  const v = await getViewer();
  if (!v) return { error: 'Sign in to save your progress.' };
  if (!Array.isArray(entries)) return { error: 'Nothing to add.' };
  let imported = 0;
  for (const e of entries.slice(0, 20)) {
    const total = await stepsFor(v.id, String(e?.revisionId));
    if (!total) continue;
    const r = await db.insert(buildProgress).values({ userId: v.id, revisionId: String(e.revisionId), step: toStep(e.step, total), total }).onConflictDoNothing().returning({ r: buildProgress.revisionId });
    imported += r.length;
  }
  return { ok: true, imported };
}

// ── 단계 이미지 (10-04): 만든 사람이 단계마다 붙이는 그림. 선택 — 없으면 3D 단계가 보인다
async function ownRevision(revisionId: string) {
  const v = await getViewer();
  if (!v) return null;
  const [r] = await db.execute(sql`select rv.id, rv.project_id, rv.status from revisions rv join projects pr on pr.id = rv.project_id where rv.id = ${String(revisionId)} and pr.owner_id = ${v.id}`) as unknown as { id: string; project_id: string; status: string }[];
  return r && r.status === 'ready' ? { viewer: v, revisionId: r.id, projectId: r.project_id } : null;
}

export type StepImageList = { steps: { index: number; position: number; parts: number; url: string | null }[] };
/** 만든 사람이 이 버전의 단계마다 붙인 이미지 (Studio) */
export async function stepImageList(revisionId: string): Promise<StepImageList | { error: string }> {
  const own = await ownRevision(revisionId);
  if (!own) return { error: 'Version not found.' };
  const [b, rows] = await Promise.all([bom(own.revisionId), stepImageRows(own.revisionId)]);
  const url = new Map(rows.map((r) => [r.step, r.url]));
  return { steps: (b?.steps ?? []).map((st, n) => ({ index: st.index, position: n + 1, parts: st.added.reduce((a, x) => a + x.count, 0), url: url.get(st.index) ?? null })) };
}

export async function setStepImage(revisionId: string, step: number, form: FormData): Promise<BuildState> {
  const own = await ownRevision(revisionId);
  if (!own) return { error: 'Version not found.' };
  if (!(await stepIndexes(own.revisionId)).includes(Number(step))) return { error: 'This version has no such step.' };
  const file = form.get('image');
  if (!(file instanceof File) || !file.size) return { error: 'Choose an image.' };
  if (await rateLimited(`step-image:${own.viewer.id}`, 60, 3_600_000)) return { error: SLOW_DOWN };
  const r = await saveImage(own.viewer.id, file);
  if (!r.ok) return { error: r.error };
  await db.insert(revisionStepImages).values({ revisionId: own.revisionId, step: Number(step), mediaId: r.id })
    .onConflictDoUpdate({ target: [revisionStepImages.revisionId, revisionStepImages.step], set: { mediaId: r.id, createdAt: new Date() } });
  revalidatePath(`/projects/${own.projectId}`); revalidatePath(`/studio/projects/${own.projectId}`);
  return { ok: true, message: 'Step image saved' };
}

export async function removeStepImage(revisionId: string, step: number): Promise<BuildState> {
  const own = await ownRevision(revisionId);
  if (!own) return { error: 'Version not found.' };
  await db.delete(revisionStepImages).where(and(eq(revisionStepImages.revisionId, own.revisionId), eq(revisionStepImages.step, Number(step))));
  revalidatePath(`/projects/${own.projectId}`); revalidatePath(`/studio/projects/${own.projectId}`);
  return { ok: true, message: 'Step image removed' };
}

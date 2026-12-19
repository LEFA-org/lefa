// 샘플 모델 직접 촬영 (D30 · Try a sample): 샘플은 공식 샘플 계정의 공개 작품이라 Photo Mode(내 작품에만 묶인다)로 곧바로 찍을 수 없다.
// 그래서 "내가 만든 것처럼" 취급한다: 사람마다 샘플마다 숨은 작품(origin 'media_lab', Media Lab 업로드와 같은 종류) 하나를 만들고 샘플의 현재 버전을 그 작품의 첫 버전으로 복사한다.
// - 모델 파일은 복사하지 않는다: 버전 줄의 원본 · 패키지 위치(storage key)가 샘플의 파일을 그대로 가리킨다. 숨은 작품을 지울 때는 그 작품 id 아래 폴더만 지우므로 샘플의 파일은 안전하다
// - 표시: tags에 `sample-copy:<샘플 작품 id>`(visibility SAMPLE_COPY_TAG). Photo Mode의 촬영 대상(shootable)에 들어가고, 다른 숨은 작품(올린 모델)은 여전히 들어가지 않는다
// - 같은 샘플을 다시 누르면 처음 복사본을 쓴다 (사람 × 샘플 하나). 작품 한도 · Studio 목록에는 세지 않는다 (studioWork가 뺀다)
// - 원작자 표기(CC BY)는 복사본의 제목이 샘플 제목 그대로라서 sampleCredit이 같은 줄을 찾는다 — 촬영한 이미지 프로젝트에 붙는 것은 media-projects · photo-image-project가 sample 표시로 이어 간다
import { eq, sql } from 'drizzle-orm';
import { DEFAULT_PERMISSIONS, projects, revisions } from '@lefa/db';
import { isUuid } from './analytics-events';
import { db } from './db';
import { sampleWorks } from './media-jobs';
import { uniqueSlug } from './projects';
import { MEDIA_LAB_ORIGIN, SAMPLE_COPY_TAG } from './visibility';

export type SampleCopyOutcome = { ok: true; workId: string; created: boolean } | { error: string; code: 'NOT_FOUND' };
const GONE: SampleCopyOutcome = { error: 'That sample isn’t available.', code: 'NOT_FOUND' };

/** 이 샘플의 복사본이 숨은 작품에 있다면 그 id (내 것만) */
export async function sampleCopyOf(userId: string, sampleId: string, x: Pick<typeof db, 'execute'> = db): Promise<string | null> {
  const [r] = await x.execute(sql`select id from projects where owner_id = ${userId} and origin = ${MEDIA_LAB_ORIGIN} and ${SAMPLE_COPY_TAG + sampleId} = any(tags) order by created_at limit 1`) as unknown as { id: string }[];
  return r?.id ?? null;
}

/**
 * 샘플 하나를 촬영할 수 있게 내 숨은 작품으로 가져온다 (이미 있으면 그것). 샘플이 아니면 NOT_FOUND.
 * 사람 × 샘플을 advisory lock으로 세워 두 번 눌러도 복사본은 하나다
 */
export async function adoptSample(userId: string, sampleId: unknown): Promise<SampleCopyOutcome> {
  if (!isUuid(sampleId)) return GONE;
  const [s] = await sampleWorks(sampleId);
  if (!s) return GONE;
  return db.transaction(async (tx): Promise<SampleCopyOutcome> => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`sample-copy:${userId}:${s.id}`}, 0))`);
    const have = await sampleCopyOf(userId, s.id, tx);
    if (have) return { ok: true, workId: have, created: false };
    const [src] = await tx.select().from(revisions).where(eq(revisions.id, s.revisionId));
    if (!src) return GONE;
    const [w] = await tx.insert(projects).values({ ownerId: userId, slug: await uniqueSlug(userId, `sample ${s.title}`), title: s.title, status: 'draft', visibility: 'private', kind: 'showcase',
      tags: [SAMPLE_COPY_TAG + s.id], permissions: DEFAULT_PERMISSIONS, origin: MEDIA_LAB_ORIGIN }).returning({ id: projects.id });
    const [rv] = await tx.insert(revisions).values({ projectId: w!.id, number: 1, label: '', source: src.source, sourceFileKey: src.sourceFileKey, sourceFileName: src.sourceFileName, status: src.status,
      packageKey: src.packageKey, modelHash: src.modelHash, schemaVersion: src.schemaVersion, partCount: src.partCount, capabilities: src.capabilities, unmatched: src.unmatched, camera: src.camera }).returning({ id: revisions.id });
    await tx.update(projects).set({ currentRevisionId: rv!.id }).where(eq(projects.id, w!.id));
    return { ok: true, workId: w!.id, created: true };
  });
}

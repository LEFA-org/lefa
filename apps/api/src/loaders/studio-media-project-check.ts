import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { requireViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { getProject } from '@api/lib/media-projects';
import { mediaV2On } from '@api/lib/media-v2';
import { modelSize } from '@api/lib/queries/project';
import { storagePath } from '@api/lib/storage';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

/** 준비된 모델의 크기("42 × 18 × 30 cm")와 조립 단계 수 — 패키지(manifest · parts.json)에 있을 때만, 없으면 null (지어내지 않는다) */
async function modelFacts(revisionId: string): Promise<{ size: string | null; steps: number | null }> {
  const [r] = await db.execute(sql`select package_key from revisions where id = ${revisionId} and status = 'ready'`) as unknown as { package_key: string | null }[];
  if (!r?.package_key) return { size: null, steps: null };
  const steps = await readFile(join(storagePath(r.package_key), 'parts.json'), 'utf8')
    .then((t) => { const n = (JSON.parse(t) as { steps?: unknown[] }).steps?.length; return n ? n : null; }, () => null);
  return { size: await modelSize(r.package_key), steps };
}

// Media Lab v2 · 파일 확인 (D4 MLS03a · b · c): 고정한 모델 버전의 실제 변환 상태(기다림 · 변환 중 · 경고 · 실패)와 올린 파일. 주인만, 꺼져 있으면 404
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}/check`);
  const project = await getProject(v.id, params.id ?? '');
  if (!project) notFound();
  const facts = project!.model?.state === 'ready' && project!.model.revisionId ? await modelFacts(project!.model.revisionId) : { size: null, steps: null };
  return { project: project!, facts };
}

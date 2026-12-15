import { requireViewer } from '@api/lib/auth';
import { exportSettingsOf, exportSource, frozenSnapshot } from '@api/lib/media-export-jobs';
import { getJob } from '@api/lib/media-jobs';
import { applyView, outputSpace, savedOutputs } from '@api/lib/media-outputs';
import { mediaV2On } from '@api/lib/media-v2';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab v2 · 내보내기 작업 (D4 MLS06a 그리는 중 · b 인코딩 · c 실패 · d 다 됨 · MLM05 휴대폰). 주인만, 그 프로젝트의 v2 작업만 (아니면 404).
// 그리기는 시작한 탭이 한다 — 화면은 그 탭의 진행을 보이거나 서버 상태(fromDbJob)를 보인다.
// frozen = 이 작업에 얼린 스냅샷 (API-08 · D-06): Try again은 이것으로 이 탭에서 다시 그린다. 얼린 것이 없는 예전 작업은 null — 지금 스냅샷(source)으로
export async function load({ params }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}/exports/${params.jobId ?? ''}`);
  const job = await getJob(v.id, params.jobId ?? '');
  const settings = exportSettingsOf(job?.settings);
  if (!job || !settings || job.mediaProjectId !== params.id) notFound();
  const [src, frozen] = await Promise.all([exportSource(v.id, params.id), frozenSnapshot(v.id, job!.id)]);
  if (!src) notFound();
  // saved: 계정에 보관한 사본 (없으면 null — 기본은 이 기기에만), space: 보관 공간 (ML-027)
  const saved = (await savedOutputs(v.id, [job!.id]))[job!.id] ?? null;
  // apply: 작품에 이어진 작업의 정지 이미지 결과면 "작품에 쓰기"(Studio IA v2 S7) — 그 작품의 지금 표지 · 갤러리 · 버전과 이 결과로 이미 넣은 사진. 작품이 내 것이 아니면 null
  const work = src!.project.work;
  const apply = work && job!.kind === 'image' ? await applyView(v.id, work.id, saved?.id ?? null, job!.id) : null;
  return { job: job!, settings: settings!, source: src!, saved, space: await outputSpace(v.id), frozen, apply };
}

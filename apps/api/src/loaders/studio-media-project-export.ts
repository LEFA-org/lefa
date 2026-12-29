import { requireViewer } from '@api/lib/auth';
import { exportSource } from '@api/lib/media-export-jobs';
import { isAspect } from '@api/lib/media-config';
import { usageFor } from '@api/lib/media-jobs';
import { swapModelOf } from '@api/lib/media-model-versions';
import { mediaV2On } from '@api/lib/media-v2';
import { isPhotoTemplate } from '@api/lib/media-scene/photo-templates';
import { STILL_FRAME } from '@api/lib/media-scene/still';
import { photoDimsOf } from '@api/lib/media-scene/photo-edit';
import { runQualityCheck } from '@api/lib/media-scene/quality';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Media Lab v2 · 내보내기 (D4 MLX01 · MLX02 · MLM04). 주인만 — 남의 · 없는 프로젝트는 404. 꺼져 있으면 경로 자체가 없다(404).
// 확인 목록 · 어림 · 브라우저 능력은 화면이 순수 함수(media-export)로 계산한다 — 여기서는 스냅샷 · 파일 · 이번 달 사용량만.
// ?kind=image면 스틸로, ?kind=carousel(또는 Photo carousel 프로젝트)이면 슬라이드 묶음(실물 창작자 P3)으로 시작, ?frame=은 스틸로 쓸 프레임 (에디터의 재생 위치), ?aspect=는 처음 고른 비율 (편집기에서 보던 비율)
export async function load({ params, sp }: LoadArgs) {
  if (!mediaV2On()) notFound();
  const v = await requireViewer(`/studio/media/projects/${params.id ?? ''}/export`);
  const src = await exportSource(v.id, params.id ?? '');
  if (!src) notFound();
  const frame = sp.frame && /^\d{1,6}$/.test(sp.frame) ? Number(sp.frame) : null;
  // 모델 상자 (품질 점검의 모델 잘림 · 대비 점검이 모델 위 글자를 건너뛰는 판단 — 계획 3.1-4). 못 읽으면 null: 그 점검만 건너뛴다
  const model = src!.project.model?.state === 'ready' ? await swapModelOf(src!.project.model.revisionId ?? null) : null;
  const aspect = isAspect(sp.aspect) ? sp.aspect : null;
  const image = src!.project.kind === 'image'; // 이미지 프로젝트는 늘 스틸, 프레임은 STILL_FRAME (미리보기와 같은 프레임)
  // 품질 점검 (계획 3.4): 처음 보이는 비율 · 표본 프레임 전 · 음악 확인 전의 결과. 저장하지 않는다 — 화면은 바꿀 때마다 같은 함수로 다시 계산한다
  const quality = runQualityCheck({ snapshot: src!.snapshot, aspect: aspect ?? src!.snapshot.aspect, bounds: model?.bounds ?? null, photos: photoDimsOf(src!.assets) });
  return { ...src!, usage: await usageFor(v.id), modelBounds: model?.bounds ?? null, frame: image ? STILL_FRAME : frame, kind: image ? 'image' as const : isPhotoTemplate(src!.snapshot.templateSlug) && (sp.kind === 'carousel' || (!sp.kind && src!.snapshot.templateSlug === 'photo-carousel')) ? 'carousel' as const : sp.kind === 'image' ? 'image' as const : 'video' as const, aspect, quality };
}

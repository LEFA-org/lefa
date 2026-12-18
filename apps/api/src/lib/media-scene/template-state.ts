// 템플릿과 모델 상태 (편집기 D5 결정 9 · 갤러리 잠금): 변환 중에 만든 프로젝트 표시 · 다시 적용할지 · 어떤 템플릿을 지금 고를 수 있는지. 순수 — 웹 · 서버가 같이 쓴다
import type { OpResult } from './ops';
import type { ProjectSnapshot } from './schema';
import { findTemplate, type MediaTemplateSlug } from './templates';
import { isPhotoTemplate, photoTemplateMin } from './photo-templates';

/** 프로젝트 모델의 상태 (media-projects ModelState와 같은 값 — 서버 전용 모듈을 읽지 않으려고 여기 둔다). 모델이 없으면 null */
export type TemplateModelState = 'converting' | 'ready' | 'failed';

/** 변환 중에 템플릿으로 만들었다고 적는다 (처음 모습 — media-project-save가 모델이 변환 중일 때). 템플릿이 없는 빈 프로젝트는 그대로 */
export function markBuiltWhileConverting(s: ProjectSnapshot): ProjectSnapshot {
  if (!findTemplate(s.templateSlug ?? '')) return s;
  return { ...s, direction: { ...(s.direction ?? { frontYawDeg: null }), builtWhileConverting: true } };
}

/**
 * 모델이 준비된 뒤 "The model is ready. Apply the template again?"를 보일지 (결정 9 — 묻기만, 저절로 하지 않는다):
 * 변환 중에 템플릿으로 만들었고(direction.builtWhileConverting) 모델이 지금 준비됐을 때. 다시 적용 = previewTemplateSwitchStyled(s, s.templateSlug, { hasBuildSteps, model })
 * (그 결과에는 표시가 없다), 닫기 = dismissReapply
 */
export function needsReapplyAfterConversion(s: Pick<ProjectSnapshot, 'direction' | 'templateSlug'>, modelState: TemplateModelState | null | undefined): boolean {
  return s.direction?.builtWhileConverting === true && modelState === 'ready' && !!findTemplate(s.templateSlug ?? '');
}

/** 알림을 닫는다: 표시를 지운다 (되돌리기 한 단계). 표시만 있던 direction은 없앤다 — 예전 스냅샷과 같은 모양 */
export function dismissReapply(s: ProjectSnapshot): OpResult {
  if (!s.direction?.builtWhileConverting) return { ok: true, snapshot: s };
  const { builtWhileConverting: _gone, ...rest } = s.direction; void _gone;
  const empty = Object.keys(rest).length === 1 && rest.frontYawDeg === null;
  const { direction: _d, ...base } = s; void _d;
  return { ok: true, snapshot: empty ? base : { ...s, direction: rest } };
}

/**
 * 모델에 실제 조립 단계가 있는지: 변환이 알려 준 값(steps)이 먼저, 없으면 올릴 때 원본에서 센 값(stepsEarly — ./source-steps), 둘 다 모르면 null
 */
export const buildStepsOf = (m: { steps: boolean | null; stepsEarly?: boolean | null } | null | undefined): boolean | null => m?.steps ?? m?.stepsEarly ?? null;

/** note = 까닭 아래의 한 줄 (영어 키 + 값 — "This file has 1 step."). 단계 수를 알 때만 */
export type TemplateAvailability = { ok: true } | { ok: false; reason: TemplateLockReason; note?: { key: TemplateLockNote; params: { n: number } }; params?: { n: number } };
export const TEMPLATE_LOCK_NOTES = ['This file has {n} step.', 'This file has {n} steps.'] as const;
export type TemplateLockNote = (typeof TEMPLATE_LOCK_NOTES)[number];
/** 잠근 까닭 (영어 — 화면 키, ko · ja는 media-d5-engine 카탈로그) */
export const TEMPLATE_LOCK_REASONS = ['Needs a 3D model', 'The model is still converting', 'Needs build steps in the file', 'Needs {n} photos', 'Needs 1 photo'] as const;
export type TemplateLockReason = (typeof TEMPLATE_LOCK_REASONS)[number];

/**
 * 갤러리에서 지금 고를 수 있는 템플릿인지 (잠금 규칙은 여기 하나): Assembly Preview · Build Story만 잠근다 — 실제 단계로만 만든다 (순서를 지어내지 않는다).
 * 모델이 없거나 변환에 실패했으면 "Needs a 3D model", 단계를 아직 모르고 변환 중이면 "The model is still converting", 단계가 없으면 "Needs build steps in the file".
 * 다른 템플릿은 늘 고를 수 있다 (모델이 없으면 사진으로, 단계가 없으면 외관 몽타주로 만든다 — 템플릿 notes). stepCount를 알면 단계가 없다는 까닭 아래 "This file has 1 step."
 */
export function templateAvailability(slug: MediaTemplateSlug | string, o: { hasSteps: boolean | null; modelState: TemplateModelState | null; hasModel: boolean; stepCount?: number | null; photos?: number }): TemplateAvailability {
  // 사진 템플릿 (실물 창작자 P1): 사진이 모자라면 잠그고 "Needs {n} photos" (목록에서 사라지지 않는다). 사진 수를 모르면(photos 없음) 잠그지 않는다
  if (isPhotoTemplate(slug)) {
    if (o.photos === undefined || o.photos >= photoTemplateMin(slug)) return { ok: true };
    const need = photoTemplateMin(slug); // 한 장이면 단수 문구 ("Needs {n} photos"는 한 장에서 맞지 않는다)
    return need === 1 ? { ok: false, reason: 'Needs 1 photo' } : { ok: false, reason: 'Needs {n} photos', params: { n: need } };
  }
  if (slug !== 'assembly-preview' && slug !== 'build-story') return { ok: true };
  if (!o.hasModel || o.modelState === 'failed') return { ok: false, reason: 'Needs a 3D model' };
  if (o.hasSteps === true) return { ok: true };
  if (o.hasSteps === null && o.modelState === 'converting') return { ok: false, reason: 'The model is still converting' };
  const n = o.stepCount;
  return { ok: false, reason: 'Needs build steps in the file', ...(typeof n === 'number' && n >= 0 ? { note: { key: n === 1 ? 'This file has {n} step.' : 'This file has {n} steps.', params: { n } } } : {}) };
}

// 영상 길이 설정 (Auto · Target · Manual — media-length-config): 스냅샷의 length 필드를 읽고 · 바꾸고 · 칩으로 고른 길이를 적용한다. 순수 — 웹이 그대로 쓴다.
// 길이를 템플릿이 정하는 일(자기 Auto 산식)은 templates.ts, 산식이 없는 템플릿을 목표 길이에 맞추는 일은 media-quick setLength가 한다 (fitToTarget)
import { ASM_SLUG } from '../media-assembly-config';
import { AUTO_FORMULA_TEMPLATES, LENGTH_CONFIG, lengthCustomMaxSecondsFor, type ProjectLength } from '../media-length-config';
import { setLength, lengthSeconds } from '../media-quick';
import type { OpResult } from './ops';
import { SCENE_LIMITS, secondsToFrames, type ProjectSnapshot } from './schema';
import type { ModelInfo } from './evaluate';
import { previewTemplateSwitchStyled } from './style';
import { resolveTemplateSlug } from './templates';

/** 지금 길이 설정. 없으면 Auto와 같이 읽는다 (옛 프로젝트 — 저장된 장면 길이는 건드리지 않는다) */
export const lengthOf = (s: ProjectSnapshot): ProjectLength => s.length ?? { mode: 'auto' };

/** 장면 길이를 손으로 바꿨다: 영상 길이는 Manual (칩으로 다시 고르면 Auto · Target으로 돌아간다). Full Build 표시는 남긴다 */
export function markManual(s: ProjectSnapshot): ProjectSnapshot {
  if (s.length?.mode === 'manual') return s;
  return { ...dropAsmSpeed(s), length: { mode: 'manual', ...(s.length?.fullBuild ? { fullBuild: true } : {}) } };
}

/**
 * 조립 템플릿의 조립 속도(장면 sequence.settings.speed)는 Manual이 되는 순간 지운다: 지금 장면 길이에 이미 반영돼 있고, Manual에서 속도는 "이 길이보다 먼저 끝내기"라서 1부터 다시 센다.
 */
function dropAsmSpeed(s: ProjectSnapshot): ProjectSnapshot {
  if (s.templateSlug !== ASM_SLUG || !s.scenes.some((sc) => sc.sequence?.settings?.speed !== undefined)) return s;
  return { ...s, scenes: s.scenes.map((sc) => {
    if (sc.sequence?.settings?.speed === undefined) return sc;
    const { settings, ...meta } = sc.sequence; const { speed: _speed, ...rest } = settings; void _speed;
    return { ...sc, sequence: { ...meta, ...(Object.keys(rest).length ? { settings: rest } : {}) } };
  }) };
}

/** 조립 장면이 있는가 */
export const hasAssembly = (s: ProjectSnapshot): boolean => s.scenes.some((sc) => sc.animationTracks.some((a) => a.kind === 'assemble'));

/** Full Build 토글을 보일 프로젝트: 자기 Auto 산식을 가진 조립 템플릿만 (그 밖의 템플릿은 이 표시를 읽지 않아 켜도 달라지는 것이 없다) */
export const hasFullBuild = (s: ProjectSnapshot): boolean => !!s.templateSlug && AUTO_FORMULA_TEMPLATES.includes(s.templateSlug) && hasAssembly(s);

/** 저장된 slug가 옛 이름(별칭)인가: 별칭으로 열리지만 저장된 장면은 그 템플릿의 것이 아니므로 템플릿으로 다시 만들지 않는다 — 길이 칩은 템플릿 없는 프로젝트처럼 장면을 비례해 맞춘다 */
const isAliased = (s: ProjectSnapshot): boolean => !!s.templateSlug && resolveTemplateSlug(s.templateSlug) !== s.templateSlug;

/** 목표 길이로 고를 수 있는 초 (직접 입력): 장면 한도 · 엔딩 카드가 붙는 본편 한도 안으로 */
export const clampTargetSeconds = (n: number, templateSlug?: string | null): number => Math.min(lengthCustomMaxSecondsFor(templateSlug), Math.max(SCENE_LIMITS.minTotalSeconds, Math.round(n)));

export type LengthChoice = { mode: 'auto' } | { mode: 'target'; seconds: number };
/** 칩으로 고르는 데 필요한 것 (템플릿을 다시 만들 때 읽는 정보 — 템플릿 바꾸기와 같다) */
export type LengthContext = { model?: ModelInfo | null; hasBuildSteps?: boolean; videoSeconds?: Record<string, number>; fullBuild?: boolean };

/**
 * 길이 칩: Auto = 템플릿의 길이로 다시 적용 (사람이 고친 글자 · 배경 · 카메라는 템플릿 바꾸기와 같은 규칙으로 남는다), 목표 = 그 초에 맞춘다.
 * 템플릿이 없는(Blank) 프로젝트는 장면을 비례해 늘이고 줄이기만 한다. Full Build 표시는 칩을 바꿔도 이어 간다
 */
export function applyLengthChoice(s: ProjectSnapshot, choice: LengthChoice, o: LengthContext = {}): OpResult {
  const fullBuild = o.fullBuild ?? s.length?.fullBuild ?? false;
  const length: ProjectLength = choice.mode === 'target' ? { mode: 'target', seconds: clampTargetSeconds(choice.seconds, s.templateSlug), ...(fullBuild ? { fullBuild } : {}) } : { mode: 'auto', ...(fullBuild ? { fullBuild } : {}) };
  const slug = resolveTemplateSlug(s.templateSlug);
  if (!slug || isAliased(s)) {
    // 템플릿 없음 (옛 slug 포함): Auto는 지금 장면 그대로 (표시만), 목표는 비례해 맞춘다
    if (length.mode === 'auto') return { ok: true, snapshot: { ...s, length } };
    const r = setLength(s, length.seconds!);
    return r.ok ? { ok: true, snapshot: { ...r.snapshot, length } } : r;
  }
  const r = previewTemplateSwitchStyled(s, slug, {
    ...(o.model !== undefined ? { model: o.model } : {}), ...(o.hasBuildSteps !== undefined ? { hasBuildSteps: o.hasBuildSteps } : {}), ...(o.videoSeconds ? { videoSeconds: o.videoSeconds } : {}),
    length: { mode: length.mode as 'auto' | 'target', ...(length.seconds ? { seconds: length.seconds } : {}), ...(length.fullBuild ? { fullBuild: true } : {}) },
  });
  // 템플릿이 그대로 다시 만들어지지 않았으면(모델을 못 읽었거나 단계가 없는 등) 길이를 바꾸지 않는다
  if (r.snapshot.templateSlug !== s.templateSlug) return { ok: false, reason: 'not-found' };
  return { ok: true, snapshot: r.snapshot };
}

/** Full Build 토글: 표시만 바꾼다 (길이 설정은 그대로). 이 표시를 읽는 템플릿(조립 템플릿)은 다음에 만들 때 모든 부품을 개별로 둔다 */
export function setFullBuild(s: ProjectSnapshot, on: boolean, o: LengthContext = {}): OpResult {
  const cur = lengthOf(s);
  if (!!cur.fullBuild === on) return { ok: true, snapshot: s };
  const next: ProjectLength = { ...cur, fullBuild: on };
  if (!on) delete next.fullBuild;
  // Manual이거나 자기 Auto 산식이 없는 템플릿이면 장면은 건드리지 않고 표시만, 산식이 있는 템플릿은 같은 길이 설정으로 다시 적용 (템플릿이 읽는다).
  // 지금 스냅샷(s)은 그대로 넘긴다 — 장면은 옛 Full Build로 만들어졌고, 옛 글자(마지막 장면의 제목)는 그것으로 알아봐야 새 마지막 장면으로 간다
  const slug = s.templateSlug;
  if (cur.mode === 'manual' || !slug || !AUTO_FORMULA_TEMPLATES.includes(slug)) return { ok: true, snapshot: { ...s, length: next } };
  return applyLengthChoice(s, cur.mode === 'target' && cur.seconds ? { mode: 'target', seconds: cur.seconds } : { mode: 'auto' }, { ...o, fullBuild: on });
}

export { LENGTH_CONFIG, lengthSeconds, secondsToFrames };

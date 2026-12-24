// "조립" 템플릿의 조립 속도 슬라이더 (설계 4.1 — Make it yours · Motion). 값은 장면의 시퀀스 설정 speed에 남는다 (새 필드 없음). 순수 · 결정적 — 편집기가 그대로 쓴다.
//   Auto   : 템플릿을 다시 만든다 — 조립 구간 = 자연 길이 ÷ 속도 (영상 길이가 바뀐다). 글자 · 배경 · 카메라는 템플릿 바꾸기와 같은 규칙으로 남는다.
//   Target : 길이가 속도를 정한다 (바꾸지 않는다).
//   Manual : 장면 길이는 사람 것 — 조립 장면의 트랙 · 구도만 다시 만든다. 속도를 올리면 조립이 먼저 끝나고 완성 모습이 남는다 (1 미만은 없다).
import { ASM_PACE, ASM_SLUG, asmSpeedFrom, asmStyleFrom } from '../media-assembly-config';
import { asmSpeedOf } from './assembly';
import type { ModelInfo } from './evaluate';
import { lengthOf } from './length-mode';
import type { OpResult } from './ops';
import { assemblyTracksOf, hasSequence, setSnapshotSceneSequence } from './scene-sequence';
import type { ProjectSnapshot, Scene } from './schema';
import { previewTemplateSwitchStyled } from './style';

export type AsmPaceView = {
  mode: 'auto' | 'target' | 'manual';
  value: number; min: number; max: number; step: number;
  /** 조립이 걸리는 시간 (초): Auto = 조립 장면 길이 · Manual = 마지막 부품이 놓일 때까지 */
  seconds: number;
};
const assemblySceneOf = (s: ProjectSnapshot): Scene | undefined => s.scenes.find((x) => x.sequence && hasSequence(x));

/** 슬라이더에 보일 값. 조립 템플릿이 아니거나 조립 장면이 없으면 null */
export function asmPaceView(s: ProjectSnapshot): AsmPaceView | null {
  const sc = s.templateSlug === ASM_SLUG ? assemblySceneOf(s) : undefined;
  if (!sc) return null;
  const mode = lengthOf(s).mode; const min = mode === 'manual' ? ASM_PACE.default : ASM_PACE.min;
  const frames = mode === 'manual' ? Math.max(0, ...assemblyTracksOf(sc).map((t) => t.startFrame + t.durationFrames)) : sc.durationFrames;
  return { mode, value: Math.max(min, asmSpeedOf(s)), min, max: ASM_PACE.max, step: ASM_PACE.step, seconds: Math.max(1, Math.round(frames / s.fps)) };
}

/** 조립 속도를 바꾼 새 스냅샷 (한 번의 편집 = 되돌리기 한 단계). Target이거나 조립 템플릿이 아니면 out-of-range · 만들 수 없으면 not-found (아무것도 바꾸지 않는다) */
export function setAsmSpeed(s: ProjectSnapshot, speed: number, c: { model: ModelInfo; hasBuildSteps?: boolean }): OpResult {
  const view = asmPaceView(s);
  if (!view || view.mode === 'target') return { ok: false, reason: 'out-of-range' };
  const v = Math.max(view.min, asmSpeedFrom(speed));
  if (view.mode === 'manual') return setSnapshotSceneSequence(s, assemblySceneOf(s)!.id, { settings: { speed: v === ASM_PACE.default ? undefined : v } }, c.model);
  const r = previewTemplateSwitchStyled(s, ASM_SLUG, { model: c.model, ...(c.hasBuildSteps !== undefined ? { hasBuildSteps: c.hasBuildSteps } : {}), variant: asmStyleFrom(s.direction?.motion?.variant), asmSpeed: v });
  return r.snapshot.templateSlug === ASM_SLUG ? { ok: true, snapshot: r.snapshot } : { ok: false, reason: 'not-found' };
}

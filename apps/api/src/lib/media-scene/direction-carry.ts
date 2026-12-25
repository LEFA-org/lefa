// 템플릿을 바꿀 때 direction의 어떤 값이 남는지 (템플릿 개편 S1 — 계약서 4장). direction을 새로 짓는 곳(templates keptDirection · style previewTemplateSwitchStyled · media-quick blankSwitch)이
// 값을 하나씩 옮기던 방식은 새 키를 더하고 거기에 안 넣으면 템플릿 바꾸기에서 조용히 사라진다 — 그래서 모든 키를 여기서 분류하고, 분류 안 한 키는 컴파일 오류로 만든다.
//   carry = 사람이 고른 값. 템플릿을 바꿔도 남는다 (고른 것만 저장돼 있으니 새 템플릿 위에 다시 입힌다)
//   drop  = 템플릿이 만든 값이거나 템플릿에 묶인 표시. 템플릿을 바꾸면 새 템플릿의 것으로 다시 만든다 (새 템플릿이 정한 값은 그쪽이 채운다)
import type { ProjectDirection } from './schema';

export type DirectionCarry = 'carry' | 'drop';
/**
 * Record<keyof ProjectDirection, …> — ProjectDirection에 키를 더하면 여기에 없어서 컴파일 오류, 키를 지우면 남는 줄이 컴파일 오류.
 * (visualBuild는 이제 쓰지 않는 옛 값이지만 지금 템플릿 바꾸기가 그대로 남기고 있어서 carry — 읽기만 한다.
 *  tourLayout은 drop이지만 모델 투어로 다시 만들 때는 남는다: templates keptDirection이 그 한 줄을 따로 챙긴다. story(Build Story의 선택)도 같다.)
 */
export const DIRECTION_CARRY: Record<keyof ProjectDirection, DirectionCarry> = {
  frontYawDeg: 'carry', style: 'carry', atmosphere: 'carry', motion: 'carry', sfx: 'carry', buildFirst: 'carry', visualBuild: 'carry',
  shots: 'drop', poi: 'drop', builtWhileConverting: 'drop', tourLayout: 'drop', story: 'drop',
  asmKeep: 'drop', // 조립을 떠날 때 asmKeepOf가 새로 정한다 (assembly applyAsmKeep) — 그대로 이어 붙이지 않는다
};
export const DIRECTION_KEYS = Object.keys(DIRECTION_CARRY) as (keyof ProjectDirection)[];
const carries = (k: keyof ProjectDirection) => DIRECTION_CARRY[k] === 'carry';
/** 템플릿을 바꿔도 남는 키 */
export const CARRIED_KEYS: readonly (keyof ProjectDirection)[] = DIRECTION_KEYS.filter(carries);
/** 템플릿을 바꾸면 새로 만드는 키 */
export const DROPPED_KEYS: readonly (keyof ProjectDirection)[] = DIRECTION_KEYS.filter((k) => !carries(k));

/** 템플릿을 바꿀 때 남는 값만 (정면은 늘 있다 — 고르지 않았으면 null). 값이 없는 키는 넣지 않는다 (예전 스냅샷 모양 그대로) */
export function carriedDirection(d: ProjectDirection | undefined): ProjectDirection {
  const out: ProjectDirection = { frontYawDeg: d?.frontYawDeg ?? null };
  if (!d) return out;
  for (const k of CARRIED_KEYS) if (k !== 'frontYawDeg' && d[k] !== undefined) (out as Record<string, unknown>)[k] = d[k];
  return out;
}

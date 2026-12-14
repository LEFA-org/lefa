// 전환의 순수 규칙 (Fine-tune 슬라이스 D): 고르는 이름 ↔ 저장 모양, 방향, 옛 코드를 위한 type 대체.
// 저장 모양: type은 늘 옛 5개 중 하나이고(validateSnapshot이 모르는 값을 거절한다), 새 효과는 kind · dir를 더 가진다 — 옛 코드는 kind를 모르는 채 type으로 그린다
import { TRANSITION_CONFIG } from '../media-ft-transition-config';
import { TRANSITION_DIRS, TRANSITION_KINDS, type Transition, type TransitionDir, type TransitionKind, type TransitionType } from './schema';

/** 고르는 이름: 옛 5개 type + 새 kind 셋 */
export type TransitionChoice = TransitionType | TransitionKind;

/** 새 효과를 옛 코드가 그릴 때의 가까운 종류 (저장할 때 type에 같이 쓴다) */
export const KIND_TYPE: Record<TransitionKind, TransitionType> = { wipe: 'slide', push: 'slide', flash: 'fade' };
export const TRANSITION_DEFAULT_DIR: TransitionDir = 'right';

const isKind = (x: unknown): x is TransitionKind => (TRANSITION_KINDS as readonly unknown[]).includes(x);
const isDir = (x: unknown): x is TransitionDir => (TRANSITION_DIRS as readonly unknown[]).includes(x);

/** 이 전환의 모양 이름 — 모르는 kind(앞으로 더 늘 때)는 type으로 */
export const transitionChoiceOf = (t: Pick<Transition, 'type' | 'kind'>): TransitionChoice => (isKind(t.kind) ? t.kind : t.type);
/** 새 장면이 들어오는 쪽 — 없거나 모르면 오른쪽 */
export const transitionDirOf = (t: Pick<Transition, 'dir'>): TransitionDir => (isDir(t.dir) ? t.dir : TRANSITION_DEFAULT_DIR);
export const isDirectional = (c: TransitionChoice) => (TRANSITION_CONFIG.directional as readonly string[]).includes(c);

/** 고른 모양 → 저장 모양. cut이면 길이 0. 방향은 방향이 있는 효과에만, 기본(오른쪽)은 적지 않는다 (옛 slide와 같은 모양) */
export function makeTransition(choice: TransitionChoice, durationFrames: number, dir?: TransitionDir): Transition {
  if (choice === 'cut') return { type: 'cut', durationFrames: 0 };
  const t: Transition = { type: isKind(choice) ? KIND_TYPE[choice] : choice, durationFrames };
  if (isKind(choice)) t.kind = choice;
  if (isDirectional(choice) && dir && dir !== TRANSITION_DEFAULT_DIR) t.dir = dir;
  return t;
}

/** 같은 전환인가 (필드끼리 — JSON 문자열 비교는 jsonb가 키 순서를 바꿔서 같은 값도 다르다고 본다). 없는 방향은 기본(오른쪽) */
export const transitionEquals = (a: Transition, b: Transition) =>
  a.type === b.type && a.durationFrames === b.durationFrames && transitionChoiceOf(a) === transitionChoiceOf(b) && transitionDirOf(a) === transitionDirOf(b);

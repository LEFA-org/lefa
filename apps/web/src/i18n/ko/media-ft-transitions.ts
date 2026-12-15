// Media Lab Fine-tune 전환 고르기 (ko) — components/media/editor/TransitionPicker · TransitionLane · TransitionSheet · Rail Effects (슬라이스 D · 전환). 해요체, 변수 뒤 조사 자리표시 없음
import type { Catalog } from '..';

export const mediaFtTransitions: Catalog = {
  'Applied to the other scenes': '다른 장면에도 적용했어요',
  'Apply to all transitions': '모든 전환에 적용',
  'Flash': '번쩍임',
  'From the bottom': '아래에서',
  'How each scene comes in. Pick a scene on the timeline to set its length and direction.': '장면이 어떻게 들어오는지 정해요. 길이와 방향은 타임라인에서 장면을 눌러 바꿔요.',
  'Into {scene}': '{scene}에 들어오는 전환',
  'Plays over the first {n} s of this scene. Longest: {max} s, half of the shorter neighbouring scene.': '이 장면의 처음 {n}초 동안 재생돼요. 가장 길게는 {max}초이고, 이웃한 장면 중 짧은 쪽의 절반까지예요.',
  'Plays over the first {n} s of this scene. Longest: {max} s.': '이 장면의 처음 {n}초 동안 재생돼요. 가장 길게는 {max}초까지예요.',
  'Push': '밀기',
  'Something else changed after this, so Undo here would undo the wrong thing. Use Undo at the top to step back.': '그 뒤에 다른 편집이 있어서 여기서 되돌리면 엉뚱한 것이 되돌려져요. 위쪽의 ‘되돌리기’를 써 주세요',
  'The first scene has nothing before it, so it has no transition in.': '첫 장면은 앞에 장면이 없어서 들어오는 전환이 없어요.',
  'The new scene comes in from the bottom.': '새 장면이 아래에서 들어와요.',
  'The new scene comes in from the left.': '새 장면이 왼쪽에서 들어와요.',
  'The new scene comes in from the right.': '새 장면이 오른쪽에서 들어와요.',
  'The new scene comes in from the top.': '새 장면이 위에서 들어와요.',
  'The other scenes already have this transition': '다른 장면에도 이미 같은 전환이 있어요',
  'This is longer than the {max} s that fits. Drag it shorter.': '들어갈 수 있는 {max}초보다 길어요. 더 짧게 줄여 주세요.',
  'Transition into Scene {n}': '장면 {n}에 들어오는 전환',
  'Transition into Scene {n}: {name}, {len} seconds': '장면 {n}에 들어오는 전환 · {name} · {len}초',
  'Transition duration': '전환 길이',
  'Wipe': '닦아내기',
  '{n} of them are shorter, so they got the longest length that fits.': '그중 {n}개는 장면이 짧아서 들어갈 수 있는 가장 긴 길이로 줄였어요.',
  '{n} seconds': '{n}초',
};

// Media Lab 영상 길이 (Auto · 목표 길이 · Manual · Full Build) — 편집기 Length 칩 · 새 프로젝트 안내 · 내보내기 "오래 걸려요" 점검
import type { Catalog } from '..';

export const mediaLength: Catalog = {
  'Auto': '자동',
  'Manual': '직접',
  'Full Build': '전체 조립',
  'Custom length (seconds)': '직접 입력 (초)',
  'Set length': '길이 적용',
  'The length is set to fit the template.': '길이는 템플릿에 맞춰 자동으로 정해져요.',
  'The length is set to fit the template. You can change it in the editor.': '길이는 템플릿에 맞춰 자동으로 정해져요. 편집기에서 바꿀 수 있어요.',
  'You changed scene lengths. Pick Auto or a length to let the template set it again.': '장면 길이를 직접 바꿨어요. 자동이나 원하는 길이를 고르면 템플릿에 맞춰 길이가 다시 정해져요.',
  'The scenes are fitted to this length.': '장면을 이 길이에 맞춰 두었어요.',
  'Show every part, one after another.': '모든 부품이 하나씩 차례로 나와요.',
  'This video will take a while to make': '영상을 만드는 데 시간이 걸려요',
  'About {from} to {to} seconds on a recent laptop, and much longer on slower devices. Keep this tab open while it works. 720p is faster.': '최근 노트북에서는 약 {from}~{to}초가 걸리고, 느린 기기에서는 훨씬 더 걸려요. 만드는 동안에는 이 탭을 열어 둬야 해요. 720p로 만들면 더 빨라요.',
  'About {from} to {to} seconds on a recent laptop, and much longer on slower devices. Keep this tab open while it works. A shorter video is faster.': '최근 노트북에서는 약 {from}~{to}초가 걸리고, 느린 기기에서는 훨씬 더 걸려요. 만드는 동안에는 이 탭을 열어 둬야 해요. 영상을 더 짧게 하면 더 빨라요.',
};

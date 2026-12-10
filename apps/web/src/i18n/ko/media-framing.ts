// Media Lab · 내보내기 · 샘플 점검에서 나온 안내문 보정 (ko) — 만드는 시간 안내는 이제 범위로 말한다 (lib/media-export/estimate.ts, 실측은 config.ts ESTIMATE_HEURISTIC).
// 영어 문장이 키라 영어 화면은 그대로
import type { Catalog } from '..';

export const mediaFraming: Catalog = {
  'Keep this tab open while it works. A {seconds} second video usually takes {from} to {to} seconds on a recent laptop, and longer on slower devices.': '만드는 동안 이 탭을 열어 두세요. {seconds}초 영상은 요즘 노트북에서 보통 {from}~{to}초 걸리고, 기기에 따라 더 걸릴 수 있어요.',
  'usually {from} to {to} seconds on a recent laptop, longer on slower devices': '요즘 노트북에서 보통 {from}~{to}초, 기기에 따라 더 걸려요',
};

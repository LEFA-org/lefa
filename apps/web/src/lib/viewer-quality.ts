// 3D 뷰어 품질 (R5 · Standard / Realistic): 작품 화면 · Studio 미리보기 · 버전 비교가 모델을 불러온 뒤 한 번 정한다.
// 규칙은 @lefa/viewer/realism chooseQuality — ?quality=standard|realistic(QA) → localStorage lefa:quality → 기기 · 모델 (약한 기기 · 휴대폰 · 큰 모델은 Standard).
// 고르는 화면은 아직 없다 (주인이 정할 것)
import { isHeavyModel } from '@lefa/viewer/edge-look';
import { chooseQuality, type Quality } from '@lefa/viewer/realism';

export function viewerQuality(triangles: number): Quality {
  if (typeof window === 'undefined') return 'standard';
  let store: Storage | null = null;
  try { store = window.localStorage; } catch { /* 저장소를 못 쓰는 브라우저 */ }
  return chooseQuality({ search: window.location.search, store, nav: navigator as Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean } }, screenWidth: window.screen?.width, heavy: isHeavyModel(triangles) });
}

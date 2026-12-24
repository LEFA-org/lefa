// 템플릿 개편(MEDIA_TEMPLATES_V3, S2)의 화면 분기 한 곳. 플래그가 꺼져 있으면 둘 다 false라서 지금 화면 그대로다.
import { isPhotoProject } from './photo-parts';
import type { Shell } from './useShell';

/** 새 갤러리(3D / 사진 구역 · 목적 칩 · 움직이는 카드): 플래그가 켜진 영상 프로젝트. 이미지 모드는 지금 그대로 */
export const galleryV3 = (sh: Pick<Shell, 'templatesV3' | 'assemblyV1' | 'image'>) => (sh.templatesV3 || sh.assemblyV1) && !sh.image; // 조립 재설계(assemblyV1)도 이 화면을 쓴다 (조립 스타일 고르기가 여기 있다)
/** 새 Make it yours 5묶음(Look · Motion · Highlights · Audio · Branding): 플래그가 켜진 영상 3D 프로젝트. 이미지 모드 · 사진 프로젝트는 지금 그대로 */
export const makeV3 = (sh: Pick<Shell, 'templatesV3' | 'assemblyV1' | 'image' | 's'>) => galleryV3(sh) && !isPhotoProject(sh.s);

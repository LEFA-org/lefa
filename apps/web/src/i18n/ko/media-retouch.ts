// Media Lab 이미지 모드 보정 (FT-MI-R0~R4b · RM1): Look 자리가 Retouch가 되고, 배경 · 조명 · 로고 · 브랜드는 Details로 옮겼다. 영어 문장이 키 (영어 카탈로그는 없다)
import type { Catalog } from '..';

export const mediaRetouch: Catalog = {
  Retouch: '보정',
  'Retouch presets': '보정 프리셋',
  Original: '원본',
  Vignette: '비네팅',
  Spotlight: '스포트라이트',
  Warm: '따뜻하게',
  Cool: '차갑게',
  Vivid: '선명하게',
  Matte: '매트',
  Mono: '흑백',
  Strength: '세기',
  'Applies the same to the preview and the file you download.': '미리보기와 내려받는 파일에 똑같이 적용돼요.',
  'Pick a preset to set its strength.': '프리셋을 고르면 세기를 정할 수 있어요.',
  'Background · lighting': '배경 · 조명',
  'Logo · brand': '로고 · 브랜드',
  'Your logo sits over the image. Add one, or apply a brand preset.': '로고는 이미지 위에 얹혀요. 로고를 올리거나 브랜드 프리셋을 적용해 보세요.',
};

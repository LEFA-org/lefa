// Media Lab 실물 레고 창작자 지원 P0 · 사진 · 영상 입력 안정화 (ko) — media-physical-config의 HEIC 안내, 올린 HEVC 영상 안내 (components/media/{NewProject,AssetUpload})
import type { Catalog } from '..';

export const mediaPhysical: Catalog = {
  '{name} is a HEIC photo, which browsers can’t read. On iPhone, open Settings › Camera › Formats and choose Most Compatible, then take the photo again. Or save a copy as JPEG and add that.':
    '{name} 파일은 HEIC 사진이라 브라우저에서 읽을 수 없어요. 아이폰에서는 설정 › 카메라 › 포맷에서 호환성 우선을 고른 뒤 사진을 다시 찍어 주세요. 또는 JPEG 사본을 만들어 그 파일을 더해 주세요.',
  '{name} uses HEVC (H.265), which many browsers can’t play. It was added, but it may not export. On iPhone, open Settings › Camera › Formats and choose Most Compatible, then record again. Or save a copy as H.264 MP4.':
    '{name} 동영상은 HEVC(H.265)라 많은 브라우저에서 재생되지 않아요. 파일은 더했지만 내보내기가 안 될 수 있어요. 아이폰에서는 설정 › 카메라 › 포맷에서 호환성 우선을 고른 뒤 다시 찍어 주세요. 또는 H.264 MP4 사본을 만들어 더해 주세요.',
  '{name} looks like a video, but we can’t read it. Save or export it again as MP4 or MOV, then add that file.':
    '{name} 파일은 동영상처럼 보이지만 읽을 수 없어요. MP4나 MOV로 다시 저장하거나 내보낸 뒤 그 파일을 더해 주세요.',
};

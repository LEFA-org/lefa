// Media Lab v2 음원 비트 (ML-109): 편집기 Audio 패널이 브라우저에서 찾은 비트를 그 음원 파일에 저장 · 지우기. 규칙은 lib/media-beats — 주인만.
// MEDIA_LAB_V2가 꺼져 있으면 server.ts가 이 모듈을 열지 않는다 (액션도 404)
import { getViewer } from '@api/lib/auth';
import { setAudioBeats } from '@api/lib/media-beats';

/** beats: AudioBeats (lib/media-scene/beats) 또는 null(지우기). 프로젝트 revision은 그대로 */
export async function setMediaAudioBeats(id: string, assetId: string, beats: unknown) {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'NOT_FOUND' as const };
  return setAudioBeats(v.id, id, assetId, beats);
}

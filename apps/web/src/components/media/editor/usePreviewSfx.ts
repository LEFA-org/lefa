// 편집기 미리보기의 이벤트 효과음 (S8): 재생하면 재생 헤드 이후의 이벤트만 같은 일정(audioEvents)으로 건다 — 내보내기와 같은 일정 · 같은 합성기(sfx-synth).
// 스크럽 중에는 재생이 멈춰 있어 소리가 나지 않는다. 멈추기 · 끝 · 편집이 오면 걸어 둔 소리를 모두 끄고, 재생 중이면 그 자리부터 다시 잡는다 (usePreviewAudio와 같은 규칙)
import { useEffect, useMemo, useRef } from 'react';
import { audioEvents } from '@api/lib/media-scene/audio-events';
import type { ModelInfo, ProjectSnapshot } from '@api/lib/media-scene';
import { scheduleSfx } from '@/lib/media/sfx-synth';
import { previewAudioContext } from './usePreviewAudio';

export function usePreviewSfx(snapshot: ProjectSnapshot, frame: number, playing: boolean, models: Record<string, ModelInfo> | undefined): void {
  const frameRef = useRef(frame); frameRef.current = frame;
  // 일정은 재생이 아닐 때는 만들지 않는다 (편집 중 매번 장면을 훑지 않게)
  const events = useMemo(() => (playing ? audioEvents(snapshot, models ? { models } : {}) : []), [playing, snapshot, models]);
  useEffect(() => {
    if (!playing || !events.length) return;
    const ac = previewAudioContext(); void ac.resume();
    const from = frameRef.current >= snapshot.durationFrames - 1 ? 0 : frameRef.current;
    const h = scheduleSfx(ac, ac.destination, events, { at: ac.currentTime + 0.03, fromS: from / snapshot.fps });
    return () => h.stop();
  }, [playing, events]); // eslint-disable-line react-hooks/exhaustive-deps
}

// 편집기 미리보기의 소리 (MLE05): 재생하면 재생 헤드 자리부터 음원을 튼다 — 일정 · 페이드 · 되풀이는 내보내기와 같은 projectAudioSchedule.
// 멈추기 · 스크럽(재생이 멈춘다) · 끝 · 편집(소리 크기 등)이 오면 지금 소리를 모두 끄고, 재생 중이면 그 자리부터 다시 잡는다
import { useEffect, useRef, useState } from 'react';
import type { ProjectAsset } from '@api/lib/media-projects';
import type { ProjectSnapshot } from '@api/lib/media-scene';
import { projectAudioSchedule } from '@api/lib/media-scene/audio-edit';

let shared: AudioContext | null = null;
const ctx = () => (shared ??= new AudioContext());
/** 같은 AudioContext를 효과음(usePreviewSfx)도 쓴다 */
export const previewAudioContext = ctx;
/** 주소 → 풀어 둔 소리 (한 번만 받는다). 패널의 파일 길이도 여기서 */
const buffers = new Map<string, Promise<AudioBuffer | null>>();
export function loadAudio(url: string): Promise<AudioBuffer | null> {
  let p = buffers.get(url);
  if (!p) {
    p = fetch(url, { credentials: 'same-origin' }).then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((b) => (b ? ctx().decodeAudioData(b) : null)).catch(() => null);
    buffers.set(url, p);
  }
  return p;
}

/** 올리기 전에 이 브라우저에서 풀어 본다: 길이(초). 풀지 못하면 null (이 브라우저에서 들을 수 없는 파일) */
export async function decodeAudioFile(file: Blob): Promise<number | null> {
  try { const b = await ctx().decodeAudioData(await file.arrayBuffer()); return b.duration > 0 ? b.duration : null; } catch { return null; }
}

/** 재생 중이면 frame부터 소리를 낸다. 반환: 음원을 아직 받는 중인지 */
export function usePreviewAudio(snapshot: ProjectSnapshot, frame: number, playing: boolean, assets: Pick<ProjectAsset, 'id' | 'url'>[]): { loading: boolean } {
  const [loaded, setLoaded] = useState<Map<string, AudioBuffer>>(() => new Map());
  const [loading, setLoading] = useState(false);
  const frameRef = useRef(frame); frameRef.current = frame;
  const used = [...new Set(snapshot.tracks.filter((t) => t.type === 'audio' && !t.hidden).flatMap((t) => t.clips.map((c) => c.assetId)).filter((a): a is string => !!a))];
  const urls = used.map((id) => [id, assets.find((a) => a.id === id)?.url ?? null] as const).filter((x): x is readonly [string, string] => !!x[1]);
  const key = urls.map(([id, u]) => `${id}=${u}`).join('|');

  // 쓰는 음원만 받아 둔다 (재생 전에 — 누르자마자 소리가 나게)
  useEffect(() => {
    if (!urls.length) return;
    let gone = false; setLoading(true);
    void Promise.all(urls.map(async ([id, u]) => [id, await loadAudio(u)] as const)).then((list) => {
      if (gone) return;
      setLoaded(new Map(list.filter((x): x is readonly [string, AudioBuffer] => !!x[1])));
      setLoading(false);
    });
    return () => { gone = true; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // 재생 · 편집이 바뀔 때마다 일정을 새로 (재생 헤드는 그 순간의 것)
  useEffect(() => {
    if (!playing || !loaded.size) return;
    const ac = ctx(); void ac.resume();
    const from = frameRef.current >= snapshot.durationFrames - 1 ? 0 : frameRef.current;
    const plan = projectAudioSchedule(snapshot, from / snapshot.fps, (id) => loaded.get(id)?.duration).filter((p) => loaded.has(p.assetId));
    const t0 = ac.currentTime + 0.03;
    const nodes = plan.map((p) => {
      const src = ac.createBufferSource(); src.buffer = loaded.get(p.assetId)!; src.loop = p.loop;
      const g = ac.createGain(); src.connect(g).connect(ac.destination);
      for (const k of p.gains) { if (k.ramp) g.gain.linearRampToValueAtTime(k.value, t0 + k.at); else g.gain.setValueAtTime(k.value, t0 + k.at); }
      src.start(t0 + p.when, p.offset, p.duration);
      return { src, g };
    });
    return () => { for (const n of nodes) { try { n.src.stop(); } catch { /* 이미 끝남 */ } n.src.disconnect(); n.g.disconnect(); } };
  }, [playing, snapshot, loaded]);

  return { loading: loading && playing };
}

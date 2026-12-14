// Scene 패널 "Source" 아래: 사진 · 영상 장면을 놓는 법 (N4.5d — Fill · Fit)과 영상 자르기 · 짧을 때(되풀이 · 멈춤) · 소리 (ML-004).
// 바꾸는 것은 media-clip setMediaClip (원본 길이 안으로) → update-scene 한 번 = 되돌리기 한 단계. 숫자 칸은 초 (프레임으로 바꿔 저장)
import { useId } from 'react';
import { Button, NativeSelect, SegmentedControl, Switch } from '@/ui';
import { useT } from '@/lib/i18n';
import { P2_CONFIG } from '@api/lib/media-physical-p2-config';
import { clipRateOf, mediaClipOf, setClipRate, setMediaClip, trimmedFrames, type MediaClip, type MediaEnd, type MediaFit, type Scene } from '@api/lib/media-scene';
import { NumberField } from './fields';
import type { EditorOp, EditorPanelProps } from './panels';
import '@/styles/media-w1b.css';

const FIT_NAME: Record<MediaFit, string> = { fill: 'Fill the frame', fit: 'Show all of it' };
const END_NAME: Record<MediaEnd, string> = { loop: 'Play it again', hold: 'Hold the last frame' };

export function MediaClipFields({ snapshot: s, scene: sc, video, durationS, dispatch }: Pick<EditorPanelProps, 'snapshot' | 'dispatch'> & { scene: Scene; video: boolean; durationS: number | null }) {
  const t = useT(); const uid = useId(); const id = (k: string) => `${uid}-${k}`;
  const clip = mediaClipOf(sc);
  const sourceFrames = durationS ? durationS * s.fps : null;
  const set = (patch: Partial<MediaClip>, key?: string) => {
    const r = setMediaClip(s, sc.id, patch, sourceFrames);
    if (!r.ok) return false;
    dispatch({ type: 'replace', snapshot: r.snapshot, ...(key ? { coalesceKey: key } : {}) } as EditorOp);
    return true;
  };
  // 배속: 클립의 배속과 장면 길이(자른 길이 ÷ 배속)를 한 번에 — 되돌리기 한 단계 (P2)
  const rate = clipRateOf(clip);
  const setRate = (n: number, key?: string) => {
    const r = setClipRate(s, sc.id, n, sourceFrames);
    if (!r.ok) return false;
    dispatch({ type: 'replace', snapshot: r.snapshot, ...(key ? { coalesceKey: key } : {}) } as EditorOp);
    return true;
  };
  const secs = (f: number) => Number((f / s.fps).toFixed(2));
  const len = trimmedFrames(clip, sourceFrames);
  const max = durationS ?? 600;
  return (
    <div className="lf-mw1b-clip" data-testid="media-clip">
      <div className="lf-mle-scn-row"><label htmlFor={id('fit')}>{t('Fit')}</label>
        <NativeSelect id={id('fit')} value={clip.fit} onChange={(e) => set({ fit: e.currentTarget.value as MediaFit })} data-testid="media-fit">
          {(Object.keys(FIT_NAME) as MediaFit[]).map((k) => <option key={k} value={k}>{t(FIT_NAME[k])}</option>)}
        </NativeSelect>
      </div>
      {video && <>
        <div className="lf-mle-scn-row"><label htmlFor={id('in')}>{t('Trim start')}</label>
          <NumberField id={id('in')} value={secs(clip.inFrame)} min={0} max={Math.max(0, max - 0.1)} step={0.1} unit="s" testId="media-trim-in"
            onCommit={(v) => set({ inFrame: Math.round(v * s.fps) }, `trim-in:${sc.id}`)} />
        </div>
        <div className="lf-mle-scn-row"><label htmlFor={id('out')}>{t('Trim end')}</label>
          <span className="lf-mle-scn-pair">
            <NumberField id={id('out')} value={clip.outFrame === null ? (durationS ?? secs(clip.inFrame + sc.durationFrames)) : secs(clip.outFrame)} min={0.1} max={max} step={0.1} unit="s" testId="media-trim-out"
              onCommit={(v) => set({ outFrame: Math.round(v * s.fps) }, `trim-out:${sc.id}`)} />
            {clip.outFrame !== null && <Button size="sm" variant="ghost" onClick={() => set({ outFrame: null })}>{t('To the end')}</Button>}
          </span>
        </div>
        <div className="lf-mle-scn-row lf-mle-scn-row--stack" data-testid="media-speed"><span className="lf-mi-label" id={id('speed')}>{t('Speed')}</span>
          <SegmentedControl<string> aria-label={t('Speed')} size="md" fullWidth value={P2_CONFIG.speed.quick.includes(rate) ? String(rate) : ''}
            options={P2_CONFIG.speed.quick.map((n) => ({ value: String(n), label: t('{n}×', { n }) }))}
            onValueChange={(v) => { if (Number(v) !== rate) setRate(Number(v)); }} />
        </div>
        <div className="lf-mle-scn-row"><label htmlFor={id('rate')}>{t('Exact speed')}</label>
          <NumberField id={id('rate')} value={rate} min={P2_CONFIG.speed.fine.min} max={P2_CONFIG.speed.fine.max} step={0.25} unit="×" testId="media-rate" onCommit={(v) => setRate(v, `rate:${sc.id}`)} />
        </div>
        <p className="lf-caption lf-mle-scn-note">
          {len !== null ? t('The clip plays {clip} s. The scene is {scene} s.', { clip: secs(len), scene: secs(sc.durationFrames) }) : t('The scene is {scene} s.', { scene: secs(sc.durationFrames) })}
        </p>
        <div className="lf-mle-scn-row"><label htmlFor={id('end')}>{t('When the clip is shorter')}</label>
          <NativeSelect id={id('end')} value={clip.end} onChange={(e) => set({ end: e.currentTarget.value as MediaEnd })} data-testid="media-end">
            {(Object.keys(END_NAME) as MediaEnd[]).map((k) => <option key={k} value={k}>{t(END_NAME[k])}</option>)}
          </NativeSelect>
        </div>
        <Switch label={t('Play the clip’s own sound')} checked={!clip.muted} disabled={rate !== 1} onChange={(e) => set({ muted: !e.currentTarget.checked })} data-testid="media-sound" />
        <p className="lf-caption lf-mle-scn-note" data-testid="media-sound-note">{rate !== 1 ? t('Sound is muted when the video is sped up or slowed down.') : clip.muted ? t('The clip is muted, so your music plays alone.') : t('The clip’s sound plays with your music.')}</p>
      </>}
    </div>
  );
}

// 음악 비트 (ML-109) · Audio 패널의 "Beats" 칸: 고른 음원에서 비트 찾기(브라우저, 진행률 · 취소) → 파일에 저장(setMediaAudioBeats) → 타임라인 Audio 줄의 표시 ·
// "Snap to beats"(Timeline) · "Cut scenes to the beat"(장면 끝을 가까운 비트로 — replace 한 번 = 되돌리기 한 단계, 미리보기와 내보내기가 같은 장면 길이를 쓴다)
import { Activity, Scissors, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Progress } from 'ultima-ds';
import { setMediaAudioBeats } from '@/actions/media-beats';
import { useT } from '@/lib/i18n';
import { findBeats } from '@/lib/media/beats';
import { countText } from '@/lib/media/count-text';
import { useRouter } from '@/lib/navigation';
import { BEAT_CONFIG, beatSnapFrames, clipBeatFrames, cutToBeat, type AudioBeats } from '@api/lib/media-scene/beats';
import type { ProjectAsset } from '@api/lib/media-projects';
import type { Clip, ProjectSnapshot } from '@api/lib/media-scene';
import { Section } from './fields';
import type { EditorOp } from './panels';
import '@/styles/media-w3e.css';

/** 프로젝트 파일 → 음원 id별 비트 (타임라인 · 자르기가 같이 쓴다) */
export function beatsByAsset(assets: readonly Pick<ProjectAsset, 'id' | 'beats'>[]): Record<string, AudioBeats> {
  const out: Record<string, AudioBeats> = {};
  for (const a of assets) if (a.beats) out[a.id] = a.beats;
  return out;
}

const FAIL: Record<'unreadable' | 'no-beat' | 'too-slow', string> = {
  unreadable: 'This browser couldn’t read the music file.',
  'no-beat': 'We couldn’t find a steady beat in this music.',
  'too-slow': 'Finding the beat took too long on this device. Try again, or use a shorter file.',
};

export function BeatSection({ s, clip, asset, projectId, run, locked, compact }: {
  s: ProjectSnapshot; clip: Clip; asset: ProjectAsset | null; projectId: string; run: (op: EditorOp) => boolean; locked: boolean;
  /** 휴대폰 시트 (44px 단추) */
  compact: boolean;
}) {
  const t = useT(); const router = useRouter();
  const [pct, setPct] = useState<number | null>(null);
  const [note, setNote] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);
  const beats = asset?.beats ?? null;
  const id = `beats-${clip.id}`;

  const find = async () => {
    if (!asset?.url || pct !== null) return;
    stop.current = false; setPct(0); setNote(null);
    const r = await findBeats(asset.url, (f) => setPct(Math.round(f * 100)), () => stop.current);
    if (!r.ok) { setPct(null); if (r.reason !== 'cancelled') setNote({ text: t(FAIL[r.reason]), tone: 'error' }); return; }
    const saved = await setMediaAudioBeats(projectId, asset.id, r.beats);
    setPct(null);
    if ('error' in saved) { setNote({ text: t(saved.error), tone: 'error' }); return; }
    setNote({ text: t('Found {n} beats.', { n: r.beats.beats.length }), tone: 'info' });
    router.refresh();
  };
  const clear = async () => {
    if (!asset) return;
    const saved = await setMediaAudioBeats(projectId, asset.id, null);
    if ('error' in saved) { setNote({ text: t(saved.error), tone: 'error' }); return; }
    setNote(null); router.refresh();
  };
  const cut = () => {
    const r = cutToBeat(s, beatSnapFrames(clipBeatFrames(s, beatsByAsset(asset ? [asset] : []))));
    if (!r.ok) { setNote({ text: t('No scene ends close enough to a beat. Scene ends move at most {n} s.', { n: BEAT_CONFIG.cutMaxShiftSeconds }), tone: 'info' }); return; }
    if (run({ type: 'replace', snapshot: r.snapshot })) setNote({ text: countText(t, r.moved, 'Moved {n} scene end to the beat. Undo puts them back.', 'Moved {n} scene ends to the beat. Undo puts them back.'), tone: 'info' });
  };
  const size = compact ? 'lg' : 'sm';
  const partial = beats && beats.fileSeconds !== null && beats.analysedSeconds < beats.fileSeconds - 0.01;

  return (
    <Section id={id} title={t('Beats')}>
      <div className="lf-mw3e-beats" data-testid="audio-beats">
        {pct !== null ? (
          <div className="lf-mw3e-beats__busy" role="status">
            <span className="lf-caption">{t('Finding the beat… {pct}%', { pct })}</span>
            <Progress value={pct} label={t('Beat finding progress')} />
            <Button size={size} variant="ghost" leadingIcon={<X size={14} />} onClick={() => { stop.current = true; }}>{t('Cancel')}</Button>
          </div>
        ) : beats ? (<>
          <p className="lf-caption" style={{ margin: 0 }} data-testid="audio-beats-summary">
            {partial ? t('{n} beats · about {bpm} BPM · from the first {s} seconds of the file', { n: beats.beats.length, bpm: Math.round(beats.bpm), s: Math.round(beats.analysedSeconds) }) : t('{n} beats · about {bpm} BPM', { n: beats.beats.length, bpm: Math.round(beats.bpm) })}
          </p>
          <p className="lf-caption" style={{ margin: 0 }}>{t('Beats show as marks on the music row of the timeline. Scene and clip edges snap to them while Snap is on.')}</p>
          <div className="lf-mw3e-beats__acts">
            <Button size={size} variant="secondary" leadingIcon={<Scissors size={14} />} onClick={cut} disabled={locked} data-testid="audio-cut-beat">{t('Cut scenes to the beat')}</Button>
            <Button size={size} variant="ghost" onClick={() => void find()} disabled={!asset?.url}>{t('Find again')}</Button>
            <Button size={size} variant="ghost" onClick={() => void clear()}>{t('Remove beats')}</Button>
          </div>
        </>) : (<>
          <p className="lf-caption" style={{ margin: 0 }}>{t('Find the beat to see it on the timeline, snap edits to it and cut scenes on the beat. The music stays on this device while we listen.')}</p>
          <div className="lf-mw3e-beats__acts">
            <Button size={size} variant="secondary" leadingIcon={<Activity size={14} />} onClick={() => void find()} disabled={!asset?.url} data-testid="audio-find-beats">{t('Find beats')}</Button>
          </div>
        </>)}
        {note && <p className={note.tone === 'error' ? 'lf-mle-txt-error' : 'lf-caption'} role={note.tone === 'error' ? 'alert' : 'status'} style={{ margin: 0 }} data-testid="audio-beats-note">{note.text}</p>}
      </div>
    </Section>
  );
}

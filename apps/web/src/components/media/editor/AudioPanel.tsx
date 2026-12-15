// Media Lab v2 편집기 · Audio 패널 (D4 MLE05). 프로젝트의 음원 파일(올리기: Add a music file — 개요의 Add files와 같은 액션) → 재생 헤드부터 영상에 깔기 ·
// "No sound" · 이 영상의 음원 목록 · 고른 음원의 Level(소리 크기 · 끄기) · Fade · Trim(파일 안의 시작점 · 영상 안의 자리 · 길이 · 되풀이) · About this file.
// 소리 일정은 내보내기와 같은 audioSchedule (미리보기 재생은 Preview의 usePreviewAudio). 음악 권리 확인은 내보내기 화면에 있다 — 여기서는 규칙만 알린다
import { Music, Trash2, Upload, VolumeX, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, IconButton, Switch } from 'ultima-ds';
import Link from '@/components/Link';
import { AUDIO_EDIT_CONFIG } from '@api/lib/media-editor-text-config';
import { AUDIO_ACCEPT, AUDIO_FULL, AUDIO_MAX_MB, AUDIO_NOTE, AUDIO_PER_PROJECT } from '@api/lib/media-project-config';
import type { ProjectAsset } from '@api/lib/media-projects';
import { secondsToFrames, type Clip, type ProjectSnapshot, type Track } from '@api/lib/media-scene';
import { addAudioAsset, audibleSeconds, removeAllAudio, setSourceIn } from '@api/lib/media-scene/audio-edit';
import { clampFades } from '@api/lib/media-scene/text-edit';
import { useT, type T } from '@/lib/i18n';
import { useAssetUpload } from '../AssetUpload';
import { BeatSection } from './BeatMarkers';
import { MusicBar } from './MusicBar';
import { Stepper } from './Stepper';
import { VolumeShape } from './VolumeShape';
import { useWaveform } from './waveform-state';
import { AUDIO_KEY_CONFIG } from '@api/lib/media-ft-audio-config';
import { NumberField, Row, Section } from './fields';
import type { EditorOp, EditorPanelProps, EditorSelection, OpOutcome } from './panels';
import { clock } from './time';
import { loadAudio } from './usePreviewAudio';
import '@/styles/media-editor-text.css';

const audioClips = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'audio').flatMap((t) => t.clips.map((c) => ({ c, t })));
const sec = (f: number, fps: number) => Number((f / fps).toFixed(1));
/** 파일 길이 (초): 서버가 아는 값, 없으면 받아서 풀어 본 값 */
function useFileSeconds(asset: Pick<ProjectAsset, 'url' | 'durationS'> | null): number | null {
  const [d, setD] = useState<number | null>(asset?.durationS ?? null);
  useEffect(() => {
    if (!asset) { setD(null); return; }
    if (asset.durationS) { setD(asset.durationS); return; }
    if (!asset.url) return;
    let gone = false; void loadAudio(asset.url).then((b) => { if (!gone && b) setD(b.duration); });
    return () => { gone = true; };
  }, [asset?.url, asset?.durationS]); // eslint-disable-line react-hooks/exhaustive-deps
  return d;
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const mb = (n: number | null) => (n ? `${(n / 1024 / 1024).toFixed(1)} MB` : null);

export function AudioPanel({ snapshot: s, dispatch, selection, select, frame, project, compact }: EditorPanelProps) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const files = project.assets.filter((a) => a.kind === 'audio' && a.status === 'ready');
  const { busy, upload } = useAssetUpload(project.id, { only: 'audio' });
  const picker = useRef<HTMLInputElement>(null);
  const full = files.length >= AUDIO_PER_PROJECT;
  const uploadButton = (
    <>
      <Button size="sm" variant="secondary" leadingIcon={<Upload size={16} />} loading={busy} disabled={full} onClick={() => picker.current?.click()} data-testid="audio-upload">{t('Add a music file')}</Button>
      <input ref={picker} type="file" accept={AUDIO_ACCEPT} multiple hidden data-testid="audio-file" onChange={(e) => { const l = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; void upload(l.slice(0, AUDIO_PER_PROJECT - files.length)); }} />
    </>
  );
  const note = full ? t(AUDIO_FULL, { n: AUDIO_PER_PROJECT }) : t(AUDIO_NOTE, { mb: AUDIO_MAX_MB, n: AUDIO_PER_PROJECT });
  const list = audioClips(s);
  const sel = selection?.kind === 'clip' ? list.find((x) => x.c.id === selection.id) ?? null : null;
  // 거절된 편집은 편집기가 알린다 (dispatch가 알림을 띄운다) — 여기서는 dispatch 밖에서 계산한 것(더하기)만 알린다
  const run = (op: EditorOp): boolean => { const r = dispatch(op); if (r.ok) setError(null); return r.ok; };
  const nameOf = (id: string | null) => project.assets.find((a) => a.id === id)?.name || t('Music');

  const add = (assetId: string) => {
    const r = addAudioAsset(s, assetId, frame);
    if (!r.ok || !r.clipId || !r.trackId) { setError(reason(t, r as OpOutcome)); return; }
    if (run({ type: 'replace', snapshot: r.snapshot })) select({ kind: 'clip', id: r.clipId, trackId: r.trackId });
  };
  const silence = () => { const r = removeAllAudio(s); if (r.ok) run({ type: 'replace', snapshot: r.snapshot }); else setError(reason(t, r)); };

  return (
    <div className="lf-mle-txt" data-testid="panel-audio" data-compact={compact || undefined}>
      {error && <p className="lf-mle-txt-error" role="alert">{error}</p>}
      {sel && <AudioInspector key={sel.c.id} s={s} clip={sel.c} track={sel.t} run={run} dispatch={dispatch} select={select} t={t} frame={frame} compact={compact} asset={project.assets.find((a) => a.id === sel.c.assetId) ?? null} onClose={() => select(null)}
        beats={<BeatSection s={s} clip={sel.c} asset={project.assets.find((a) => a.id === sel.c.assetId) ?? null} projectId={project.id} run={run} locked={sel.t.locked || sel.c.locked} compact={compact} />} />}
      <Section id="aud-files" title={t('Music files')}>
        {files.length ? (<>
          <ul className="lf-mle-txt-items">
            {files.map((f) => (
              <li key={f.id} className="lf-mle-txt-file" data-testid="audio-file-item">
                <Music size={18} aria-hidden />
                <span className="lf-stack" style={{ gap: 2, minWidth: 0, flex: 1 }}>
                  <b className="lf-clamp1">{f.name || t('Music')}</b>
                  <span className="lf-caption">{[f.durationS ? mmss(f.durationS) : null, mb(f.bytes)].filter(Boolean).join(' · ')}</span>
                </span>
                <Button size="sm" variant="secondary" onClick={() => add(f.id)} aria-label={t('Add {name} to the video', { name: f.name || t('Music') })} data-testid="audio-add">{t('Add')}</Button>
              </li>
            ))}
          </ul>
          <p className="lf-caption lf-mle-txt-hint">{t('Music you add starts at the playhead.')}</p>
          <div className="lf-mle-aud-upload">{uploadButton}<span className="lf-caption">{note}</span></div>
        </>) : (
          <div className="lf-mle-txt-empty" data-testid="audio-empty">
            <Music size={20} aria-hidden />
            <b>{t('No audio yet')}</b>
            <span className="lf-caption">{note}</span>
            {uploadButton}
          </div>
        )}
        <p className="lf-caption lf-mle-txt-hint">
          {t('Only use music you own or have permission to use. You confirm this when you export.')}{' '}
          <Link href="/terms">{t('Read the rules')}</Link>
        </p>
      </Section>
      <button type="button" className="lf-mle-txt-preset" aria-pressed={!list.length} disabled={!list.length} onClick={silence} data-testid="audio-none">
        <VolumeX size={18} aria-hidden />
        <span className="lf-stack" style={{ gap: 2 }}><b>{t('No sound')}</b><span className="lf-caption">{list.length ? t('Take all music out of this video') : t('This video has no sound')}</span></span>
      </button>
      <Section id="aud-list" title={t('In this video')}>
        {list.length ? (
          <ul className="lf-mle-txt-items">
            {list.map(({ c, t: tr }) => (
              <li key={c.id}><button type="button" className="lf-mle-txt-item" aria-pressed={sel?.c.id === c.id} onClick={() => select({ kind: 'clip', id: c.id, trackId: tr.id })} data-testid="audio-item">
                <span className="lf-clamp1">{c.muted ? t('{name} · Muted', { name: nameOf(c.assetId) }) : nameOf(c.assetId)}</span>
                <span className="lf-caption">{clock(c.startFrame, s.fps)} – {clock(c.startFrame + c.durationFrames, s.fps)}</span>
              </button></li>
            ))}
          </ul>
        ) : <p className="lf-caption" style={{ margin: 0 }}>{t('No sound in this video.')}</p>}
      </Section>
    </div>
  );
}

/** 파형이 파일 앞부분만 그린 것 · 읽지 못한 것 (재생과 내보내기는 그대로) */
function WaveNote({ asset, t }: { asset: ProjectAsset | null; t: T }) {
  const { wave } = useWaveform(asset?.url ?? null);
  if (wave.state === 'none') return <p className="lf-caption" style={{ margin: 0 }} data-testid="wave-note">{t('No waveform for this file. It still plays and exports.')}</p>;
  if (wave.state === 'ready' && wave.peaks.analysedSeconds < wave.peaks.fileSeconds - 0.01) return <p className="lf-caption" style={{ margin: 0 }} data-testid="wave-note">{t('The waveform shows the first {n} seconds of the file.', { n: Math.round(wave.peaks.analysedSeconds) })}</p>;
  return null;
}

function reason(t: T, r: OpOutcome): string | null {
  if (r.ok) return null;
  const m: Record<string, string> = {
    overlap: 'That would overlap other music on the same row. Move it or make it shorter first.',
    'out-of-range': 'That doesn’t fit inside the video.', locked: 'That music is locked.', 'too-short': 'Music needs to play for at least one frame.',
  };
  return t(m[r.reason] ?? 'That change didn’t work. Try again.');
}

function AudioInspector({ s, clip: c, track, run, dispatch, select, t, frame, compact, asset, onClose, beats }: {
  s: ProjectSnapshot; clip: Clip; track: Track; run: (op: EditorOp) => boolean; dispatch: (op: EditorOp) => OpOutcome; select: (sel: EditorSelection) => void; t: T; frame: number; compact: boolean; asset: ProjectAsset | null; onClose: () => void;
  /** 비트 칸 (ML-109 — BeatMarkers) */
  beats?: ReactNode;
}) {
  const fileS = useFileSeconds(asset);
  const locked = track.locked || c.locked;
  const id = (k: string) => `aud-${c.id}-${k}`;
  const k = (f: string) => ({ coalesceKey: `audio:${c.id}:${f}` });
  const patch = (p: Partial<Clip>, f?: string) => run({ type: 'update-clip', clipId: c.id, patch: p, ...(f ? k(f) : {}) });
  const name = asset?.name || t('Music');
  const lenS = c.durationFrames / s.fps; const inS = c.inFrame / s.fps;
  const loop = c.loop !== false;
  // 파일이 클립보다 짧은지 (되풀이를 켜면 채우고, 끄면 파일 끝에서 멈춘다 — 일정과 같은 audibleSeconds)
  const short = fileS !== null && inS + lenS > fileS + 0.05;
  const playsS = audibleSeconds({ durationS: lenS, offsetS: inS, loop }, fileS ?? Infinity);
  const replace = (r: ReturnType<typeof setSourceIn>, f: string) => (r.ok ? run({ type: 'replace', snapshot: r.snapshot, ...k(f) }) : false);
  return (
    <div className="lf-mle-txt-inspector" data-testid="audio-inspector">
      <div className="lf-mle-txt-head">
        <div className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
          <h3 className="lf-mle-txt-title lf-clamp1">{name}</h3>
          <span className="lf-caption">{t('Audio · {from} – {to}', { from: clock(c.startFrame, s.fps), to: clock(c.startFrame + c.durationFrames, s.fps) })}</span>
        </div>
        <IconButton size="sm" variant="ghost" aria-label={t('Take this music out')} icon={<Trash2 size={16} />} disabled={locked} onClick={() => run({ type: 'remove-clip', clipId: c.id })} data-testid="audio-delete" />
        <IconButton size="sm" variant="ghost" aria-label={t('Done with this music')} icon={<X size={16} />} onClick={onClose} />
      </div>
      {compact && <MusicBar s={s} track={track} clip={c} asset={asset} dispatch={dispatch} select={select} />}
      <fieldset className="lf-mle-txt-fields" disabled={locked}>
        <Section id={id('level')} title={t('Level')}>
          {compact ? (
            <Stepper label={t('Volume')} testId="audio-volume-step" valueText={t('{n} %', { n: Math.round(c.audioGain * 100) })}
              decDisabled={c.audioGain <= 0} incDisabled={c.audioGain * 100 >= AUDIO_EDIT_CONFIG.maxVolumePct}
              onDec={() => patch({ audioGain: Math.max(0, Math.round(c.audioGain * 100 - AUDIO_KEY_CONFIG.phone.volumePct) / 100) }, 'volume')}
              onInc={() => patch({ audioGain: Math.min(AUDIO_EDIT_CONFIG.maxVolumePct, Math.round(c.audioGain * 100 + AUDIO_KEY_CONFIG.phone.volumePct)) / 100 }, 'volume')} />
          ) : (
          <Row id={id('volume')} label={t('Volume')}>
            <NumberField id={id('volume')} value={Math.round(c.audioGain * 100)} min={0} max={AUDIO_EDIT_CONFIG.maxVolumePct} step={5} unit="%" testId="audio-volume"
              onCommit={(n) => patch({ audioGain: n / 100 }, 'volume')} />
          </Row>)}
          <div className="lf-mle-txt-row">
            <span id={id('mute-l')}>{t('Mute')}</span>
            <div className="lf-mle-txt-row__value"><Switch checked={c.muted} onChange={(e) => patch({ muted: e.currentTarget.checked })} aria-labelledby={id('mute-l')} data-testid="audio-mute" /></div>
          </div>
        </Section>
        <Section id={id('shape')} title={t('Volume shape')}>
          <VolumeShape s={s} clip={c} locked={locked} frame={frame} run={run} compact={compact} />
        </Section>
        <Section id={id('fade')} title={t('Fade')}>
          {compact ? (<>
            <Stepper label={t('Fade in')} testId="fade-in-step" valueText={t('{n} s', { n: sec(c.fadeInFrames, s.fps) })} decDisabled={c.fadeInFrames <= 0} incDisabled={c.fadeInFrames >= c.durationFrames}
              onDec={() => patch(clampFades(c.durationFrames, Math.max(0, c.fadeInFrames - secondsToFrames(AUDIO_KEY_CONFIG.phone.fadeSeconds, s.fps)), c.fadeOutFrames, 'in'), 'fade-in')}
              onInc={() => patch(clampFades(c.durationFrames, c.fadeInFrames + secondsToFrames(AUDIO_KEY_CONFIG.phone.fadeSeconds, s.fps), c.fadeOutFrames, 'in'), 'fade-in')} />
            <Stepper label={t('Fade out')} testId="fade-out-step" valueText={t('{n} s', { n: sec(c.fadeOutFrames, s.fps) })} decDisabled={c.fadeOutFrames <= 0} incDisabled={c.fadeOutFrames >= c.durationFrames}
              onDec={() => patch(clampFades(c.durationFrames, c.fadeInFrames, Math.max(0, c.fadeOutFrames - secondsToFrames(AUDIO_KEY_CONFIG.phone.fadeSeconds, s.fps)), 'out'), 'fade-out')}
              onInc={() => patch(clampFades(c.durationFrames, c.fadeInFrames, c.fadeOutFrames + secondsToFrames(AUDIO_KEY_CONFIG.phone.fadeSeconds, s.fps), 'out'), 'fade-out')} />
          </>) : (<>
          <Row id={id('fade-in')} label={t('Fade in')}>
            <NumberField id={id('fade-in')} value={sec(c.fadeInFrames, s.fps)} min={0} max={sec(c.durationFrames, s.fps)} step={0.1} unit="s"
              onCommit={(n) => patch(clampFades(c.durationFrames, secondsToFrames(n, s.fps), c.fadeOutFrames, 'in'), 'fade-in')} />
          </Row>
          <Row id={id('fade-out')} label={t('Fade out')}>
            <NumberField id={id('fade-out')} value={sec(c.fadeOutFrames, s.fps)} min={0} max={sec(c.durationFrames, s.fps)} step={0.1} unit="s"
              onCommit={(n) => patch(clampFades(c.durationFrames, c.fadeInFrames, secondsToFrames(n, s.fps), 'out'), 'fade-out')} />
          </Row></>)}
          <div className="lf-ftv-presets" role="radiogroup" aria-label={t('Fade presets')}>
            {AUDIO_KEY_CONFIG.fadePresets.map((pr) => {
              const frames = Math.min(secondsToFrames(pr.seconds, s.fps), Math.floor(c.durationFrames / 2));
              const on = c.fadeInFrames === frames && c.fadeOutFrames === frames;
              return (
                <button key={pr.id} type="button" role="radio" aria-checked={on} className="lf-ftv-preset" data-testid={`fade-preset-${pr.id}`}
                  onClick={() => patch({ fadeInFrames: frames, fadeOutFrames: frames })}>
                  {pr.id === 'none' ? t('None') : t(pr.id === 'short' ? 'Short · {n} s' : 'Long · {n} s', { n: pr.seconds })}
                </button>
              );
            })}
          </div>
          <p className="lf-caption" style={{ margin: 0 }}>{t('The fades are the first and last points of the line. Dragging the round handles on the music row changes them too.')}</p>
        </Section>
        <Section id={id('trim')} title={t('Trim')}>
          <Row id={id('in')} label={t('Start at')}>
            <NumberField id={id('in')} value={sec(c.inFrame, s.fps)} min={0} max={fileS ?? 3600} step={0.1} unit={t('s in the file')} testId="audio-in"
              onCommit={(n) => replace(setSourceIn(s, c.id, secondsToFrames(n, s.fps)), 'in')} />
          </Row>
          <Row id={id('offset')} label={t('Starts in the video')}>
            <NumberField id={id('offset')} value={sec(c.startFrame, s.fps)} min={0} max={sec(s.durationFrames - 1, s.fps)} step={0.1} unit="s" testId="audio-offset"
              onCommit={(n) => run({ type: 'move-clip', clipId: c.id, startFrame: secondsToFrames(n, s.fps), ...k('offset') })} />
          </Row>
          <Row id={id('length')} label={t('Length')}>
            <NumberField id={id('length')} value={sec(c.durationFrames, s.fps)} min={0.1} max={sec(s.durationFrames, s.fps)} step={0.1} unit="s"
              onCommit={(n) => run({ type: 'trim-clip', clipId: c.id, edge: 'end', frame: c.startFrame + Math.max(1, secondsToFrames(n, s.fps)), ...k('length') })} />
          </Row>
          <div className="lf-mle-txt-row">
            <span id={id('loop-l')}>{t('Repeat to fill the clip')}</span>
            <div className="lf-mle-txt-row__value"><Switch checked={loop} onChange={(e) => patch({ loop: e.currentTarget.checked })} aria-labelledby={id('loop-l')} data-testid="audio-loop" /></div>
          </div>
        </Section>
        <Section id={id('about')} title={t('About this file')}>
          <p className="lf-caption" style={{ margin: 0 }} data-testid="audio-about">
            {[name, fileS !== null ? mmss(fileS) : null, asset?.bytes ? t('{n} MB', { n: (asset.bytes / 1_000_000).toFixed(1) }) : null].filter(Boolean).join(' · ')}.{' '}
            {!short ? t('It plays from {from} for {n} seconds.', { from: mmss(inS), n: lenS.toFixed(1) })
              : loop ? t('It plays from {from} and repeats to fill {n} seconds.', { from: mmss(inS), n: lenS.toFixed(1) })
              : playsS > 0 ? t('It plays once from {from} for {n} seconds, then stays quiet.', { from: mmss(inS), n: playsS.toFixed(1) })
              : t('The file ends before {from}, so nothing plays. Move “Start at” earlier or turn on repeat.', { from: mmss(inS) })}
          </p>
          <WaveNote asset={asset} t={t} />
        </Section>
      </fieldset>
      {beats}
    </div>
  );
}

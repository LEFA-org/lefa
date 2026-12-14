// Audio 패널의 "Volume shape" (Fine-tune 슬라이스 D · FT-D04 · DM02): 타임라인 음악 줄의 볼륨 선을 같은 점으로 숫자로 보여 주고 고친다 — 점 고르기 · 시간 · 크기 · 지우기 · Add at playhead · Flatten.
// 맨 위와 맨 아래 줄은 읽기만 한다: 선의 양 끝은 Fade in · Fade out에서 나오는 값이라 (저장하는 점이 아니다) 아래 Fade 칸이 같은 데이터다.
// 점의 크기(%)는 지금 클립 볼륨에 대한 실제 소리 크기로 보여 준다 — Volume 칸을 바꾸면 모양이 그대로 따라 커지고 작아진다. 한 줄을 고치는 것은 되돌리기 한 단계(끌기와 같은 coalesceKey)
import { Circle, CircleDot, Plus, RotateCcw, X } from 'lucide-react';
import { useState } from 'react';
import { Button, IconButton } from 'ultima-ds';
import { AUDIO_KEY_CONFIG } from '@api/lib/media-ft-audio-config';
import { addGainKey, flattenGainKeys, gainKeysOf, levelAtFrame, moveGainKey, removeGainKey, type Clip, type OpResult, type ProjectSnapshot } from '@api/lib/media-scene';
import { useT } from '@/lib/i18n';
import { NumberField } from './fields';
import { Stepper } from './Stepper';
import { useGainSelection } from './gain-selection';
import { clockTenths } from './motion-ui';
import type { EditorOp } from './panels';

export function VolumeShape({ s, clip: c, locked, frame, run, compact }: {
  s: ProjectSnapshot; clip: Clip; locked: boolean;
  /** 재생 헤드 (프로젝트 전역 프레임) */
  frame: number;
  run: (op: EditorOp) => boolean; compact?: boolean;
}) {
  const t = useT(); const [sel, select] = useGainSelection();
  const [note, setNote] = useState<string | null>(null);
  const keys = gainKeysOf(c); const max = AUDIO_KEY_CONFIG.maxPoints; const atLimit = keys.length >= max;
  const base = c.audioGain; const pct = (g: number) => Math.round(base * g * 100);
  const tAbs = (f: number) => clockTenths(c.startFrame + f, s.fps);
  const secs = (f: number) => Number(((c.startFrame + f) / s.fps).toFixed(2));
  // 양 끝 줄의 크기는 실제 선의 높이 (페이드 · 0프레임 · 끝 프레임의 점까지) — 같은 자리에 저장한 점이 있으면 그 점이 그 줄이라 끝 줄을 따로 그리지 않는다
  const startKey = keys[0]?.frame === 0; const endKey = keys.at(-1)?.frame === c.durationFrames;
  const sid = (i: number) => (sel?.clipId === c.id && sel.index === i ? i : null);
  const put = (r: OpResult, key?: string) => { if (r.ok) { setNote(null); return run({ type: 'replace', snapshot: r.snapshot, ...(key ? { coalesceKey: key } : {}) }); } return false; };

  const addHere = () => {
    const rel = frame - c.startFrame;
    const r = addGainKey(s, c.id, rel);
    if (!r.ok) { setNote(r.reason === 'overlap' ? t('There’s already a point here.') : r.reason === 'too-long' ? t('You’ve reached the limit of {n} volume points. Delete one to add another.', { n: max }) : t('Put the playhead inside the music, away from its ends.')); return; }
    if (put(r) && r.index !== undefined) select({ clipId: c.id, index: r.index });
  };
  const flat = () => { const r = flattenGainKeys(s, c.id); if (put(r)) select(null); };

  // 휴대폰 (DM02 · DM03): 막대(MusicBar)에서 점을 누르면 그 점의 Time · Level 스테퍼 + Delete. 목록은 컴퓨터에만
  if (compact) {
    const i = sid(sel?.clipId === c.id ? sel.index : -1) ?? -1; const k = keys[i];
    const secStep = AUDIO_KEY_CONFIG.phone.pointSeconds; const lvlStep = AUDIO_KEY_CONFIG.phone.pointLevelPct;
    return (
      <div className="lf-ftv" data-testid="volume-shape" data-compact>
        <p className="lf-caption lf-ftv-note">{t('Drag the dots to shape the volume. Tap the line twice to add a point. The round handles at the top are the fades.')}</p>
        {k ? (<div data-testid="volume-point-sheet">
          <p className="lf-caption lf-ftv-note">{t('Volume point {n} of {count}', { n: i + 1, count: keys.length })}</p>
          <Stepper label={t('Time')} testId="volume-time-step" valueText={tAbs(k.frame)}
            decDisabled={locked} incDisabled={locked}
            onDec={() => put(moveGainKey(s, c.id, i, { frame: k.frame - Math.max(1, Math.round(secStep * s.fps)) }), `audio:${c.id}:key-${i}-time`)}
            onInc={() => put(moveGainKey(s, c.id, i, { frame: k.frame + Math.max(1, Math.round(secStep * s.fps)) }), `audio:${c.id}:key-${i}-time`)} />
          <Stepper label={t('Level')} testId="volume-level-step" valueText={t('{n} %', { n: pct(k.gain) })}
            decDisabled={locked || base <= 0 || k.gain <= 0} incDisabled={locked || base <= 0 || k.gain >= 1}
            onDec={() => put(moveGainKey(s, c.id, i, { gain: k.gain - lvlStep / (base * 100) }), `audio:${c.id}:key-${i}-level`)}
            onInc={() => put(moveGainKey(s, c.id, i, { gain: k.gain + lvlStep / (base * 100) }), `audio:${c.id}:key-${i}-level`)} />
        </div>) : null}
        <div className="lf-ftv-acts">
          <Button size="lg" variant="secondary" leadingIcon={<Plus size={14} />} disabled={locked || atLimit} onClick={addHere} data-testid="volume-add">{t('Add point')}</Button>
          {k && <Button size="lg" variant="secondary" leadingIcon={<X size={14} />} disabled={locked} onClick={() => { if (put(removeGainKey(s, c.id, i))) select(null); }} data-testid="volume-point-delete">{t('Delete')}</Button>}
          <Button size="lg" variant="ghost" leadingIcon={<RotateCcw size={14} />} disabled={locked || !keys.length} onClick={flat} data-testid="volume-flatten">{t('Flatten')}</Button>
        </div>
        <p className="lf-caption lf-ftv-note" data-testid="volume-count">{t('{n} of {max} points', { n: keys.length, max })}</p>
        {note && <p className="lf-mle-txt-error" role="alert" data-testid="volume-note">{note}</p>}
      </div>
    );
  }

  const edge = (label: string, frameAt: number, level: number, testId: string) => (
    <li className="lf-ftv-row lf-ftv-row--edge" data-testid={testId}>
      <span className="lf-ftv-dot" aria-hidden><Circle size={14} /></span>
      <span className="lf-ftv-time">{tAbs(frameAt)}</span>
      <span className="lf-ftv-level" aria-label={label}>{t('{n} %', { n: Math.round(level * 100) })}</span>
      <span className="lf-ftv-spacer" aria-hidden />
    </li>
  );
  return (
    <div className="lf-ftv" data-testid="volume-shape" data-compact={compact || undefined}>
      <p className="lf-caption lf-ftv-note">{t('Drag the line on the music row. Double-click the line to add a point. Select a point and press Delete to remove it.')}</p>
      <ol className="lf-ftv-list" aria-label={t('Volume points')}>
        {!startKey && edge(t('Start of the line, set by Fade in'), 0, levelAtFrame(c, 0), 'volume-edge-start')}
        {keys.map((k, i) => {
          const prev = keys[i - 1]?.frame ?? 0; const next = keys[i + 1]?.frame ?? c.durationFrames;
          const on = sid(i) === i; const name = t('Volume point {n} of {count}', { n: i + 1, count: keys.length });
          return (
            <li key={i} className="lf-ftv-row" data-testid="volume-point" data-index={i} data-selected={on || undefined} aria-current={on ? 'true' : undefined}>
              <button type="button" className="lf-ftv-dot" aria-pressed={on} aria-label={`${name}, ${tAbs(k.frame)}`} onClick={() => select(on ? null : { clipId: c.id, index: i })} data-testid="volume-point-pick">
                {on ? <CircleDot size={14} aria-hidden /> : <Circle size={14} aria-hidden />}
              </button>
              <NumberField id={`vp-${c.id}-${i}-t`} value={secs(k.frame)} min={secs(i === 0 ? 0 : prev + 1)} max={secs(i === keys.length - 1 ? c.durationFrames : Math.max(prev + 1, next - 1))} step={0.1} unit="s" testId="volume-point-time" label={t('Time of {name}', { name })}
                onCommit={(n) => put(moveGainKey(s, c.id, i, { frame: Math.round(n * s.fps) - c.startFrame }), `audio:${c.id}:key-${i}-time`)} />
              <NumberField id={`vp-${c.id}-${i}-l`} value={pct(k.gain)} min={0} max={Math.max(1, pct(1))} step={5} unit="%" testId="volume-point-level" label={t('Level of {name}', { name })}
                onCommit={(n) => (base > 0 ? put(moveGainKey(s, c.id, i, { gain: n / (base * 100) }), `audio:${c.id}:key-${i}-level`) : false)} />
              <IconButton size="sm" variant="ghost" icon={<X size={14} />} aria-label={t('Delete point at {time}', { time: tAbs(k.frame) })} disabled={locked}
                onClick={() => { if (put(removeGainKey(s, c.id, i))) select(null); }} data-testid="volume-point-delete" />
            </li>
          );
        })}
        {!endKey && edge(t('End of the line, set by Fade out'), c.durationFrames, levelAtFrame(c, c.durationFrames), 'volume-edge-end')}
      </ol>
      <div className="lf-ftv-acts">
        <Button size={compact ? 'lg' : 'sm'} variant="secondary" leadingIcon={<Plus size={14} />} disabled={locked || atLimit} onClick={addHere} data-testid="volume-add">{t('Add at playhead')}</Button>
        <Button size={compact ? 'lg' : 'sm'} variant="ghost" leadingIcon={<RotateCcw size={14} />} disabled={locked || !keys.length} onClick={flat} data-testid="volume-flatten">{t('Flatten')}</Button>
      </div>
      <p className="lf-caption lf-ftv-note" data-testid="volume-count">{t('{n} of {max} points', { n: keys.length, max })}</p>
      {atLimit && <p className="lf-caption lf-ftv-note lf-ftv-note--warn" role="status">{t('You’ve reached the limit of {n} volume points. Delete one to add another.', { n: max })}</p>}
      {note && <p className="lf-mle-txt-error" role="alert" data-testid="volume-note">{note}</p>}
    </div>
  );
}

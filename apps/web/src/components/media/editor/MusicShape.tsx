// 타임라인 음악 줄의 볼륨 선 편집 층 (Fine-tune 슬라이스 D · FT-D04 · D05): 파형 위의 흰 선 + 점 + 위쪽 모서리의 둥근 페이드 손잡이.
// 점을 끌어 시간 · 크기를 바꾸고(이웃 점을 넘지 못한다 · "Snap to beats"가 켜져 있으면 비트에 붙는다, Alt로 끈다), 선을 두 번 누르면 그 자리에 점이 더해지고(터치는 두 번 톡톡),
// 점을 고르고 Delete로 지우며, 손잡이를 끌면 Fade in · Fade out 길이가 바뀐다. 끄는 동안은 읽기값 · 끌기 전 선(점선)을 보이고, 한 번 끄는 것은 되돌리기 한 단계.
// 같은 점을 패널의 Volume shape(VolumeShape)가 숫자로 보여 준다 — 선택은 gain-selection 하나를 같이 쓴다. 잠긴 클립은 선만 보이고 끌 수 없다
import { useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { AUDIO_KEY_CONFIG, WAVEFORM_CONFIG } from '@api/lib/media-ft-audio-config';
import { addGainKey, gainKeysOf, levelAtFrame, moveGainKey, removeGainKey, volumeEnvelope, type Clip, type OpResult, type ProjectSnapshot, type Track } from '@api/lib/media-scene';
import { clampFades } from '@api/lib/media-scene/text-edit';
import { useT } from '@/lib/i18n';
import { useGainSelection } from './gain-selection';
import { clockTenths } from './motion-ui';
import type { EditorOp, EditorSelection, OpOutcome } from './panels';
import '@/styles/media-ft-audio.css';

const PAD = 6;
type Drag = {
  kind: 'dot' | 'fade-in' | 'fade-out'; index: number; from: ProjectSnapshot; key: string; x0: number; y0: number; frame0: number; moved: boolean;
};
type Live = { text: string; x: number; y: number; ghost: string; beat: number | null };

export function MusicShape({ s, track, clip: c, fpx, snapBeat, dispatch, select, report, height, inline, inset = 0 }: {
  s: ProjectSnapshot; track: Track; clip: Clip;
  /** 픽셀 / 프레임 */
  fpx: number;
  /** 프로젝트 프레임 → 비트에 붙은 프레임 (붙지 않으면 그대로). 비트 붙기가 꺼져 있으면 그대로 돌려준다 */
  snapBeat: (frame: number) => number;
  dispatch: (op: EditorOp) => OpOutcome; select: (sel: EditorSelection) => void; report: (r: OpOutcome) => void;
  /** 휴대폰 시트의 막대: 높이를 따로 주고(112) 클립이 막대 왼쪽 끝에서 시작한다 (타임라인에서는 줄 높이 − 8 · 클립 시작 자리) */
  height?: number; inline?: boolean;
  /** 막대 안쪽 여백 (px) — 양 끝의 손잡이 · 점의 누르는 칸이 막대 밖(시트 가로 스크롤)으로 나가지 않게 */
  inset?: number;
}) {
  const t = useT(); const [sel, setSel] = useGainSelection();
  const root = useRef<HTMLDivElement>(null); const drag = useRef<Drag | null>(null); const lastTap = useRef(0);
  const [live, setLive] = useState<Live | null>(null);
  const locked = track.locked || c.locked;
  const keys = gainKeysOf(c); const W = Math.max(1, c.durationFrames * fpx); const H = height ?? WAVEFORM_CONFIG.laneHeight - 8;
  const x = (f: number) => f * fpx; const y = (level: number) => PAD + (1 - Math.max(0, Math.min(1, level))) * (H - 2 * PAD);
  const line = (env: { frame: number; level: number }[]) => env.map((p) => `${x(p.frame).toFixed(1)},${y(p.level).toFixed(1)}`).join(' ');
  const base = c.audioGain; const dur = c.durationFrames;
  const time = (f: number) => clockTenths(c.startFrame + f, s.fps);
  const pct = (g: number) => Math.round(base * g * 100);
  const secs = (f: number) => (f / s.fps).toFixed(1);
  const pick = () => select({ kind: 'clip', id: c.id, trackId: track.id });
  const put = (r: OpResult, key?: string) => {
    if (!r.ok) { report({ ok: false, reason: r.reason }); return null; }
    const out = dispatch({ type: 'replace', snapshot: r.snapshot, ...(key ? { coalesceKey: key } : {}) });
    if (!out.ok) { report(out); return null; }
    return out;
  };
  const patchFades = (p: ReturnType<typeof clampFades>, key: string) => { const o = dispatch({ type: 'update-clip', clipId: c.id, patch: p, coalesceKey: key }); if (!o.ok) report(o); };

  // ── 끌기 ──
  const down = (e: RPointerEvent, kind: Drag['kind'], index: number, frame0: number) => {
    if (e.button !== 0 || locked) return;
    e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pick(); if (kind === 'dot') setSel({ clipId: c.id, index });
    drag.current = { kind, index, from: s, key: `audio:${c.id}:${kind}-${index}:${Date.now()}`, x0: e.clientX, y0: e.clientY, frame0, moved: false };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current; const el = root.current; if (!d || !el) return;
    if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 3) return;
    d.moved = true;
    const rect = el.getBoundingClientRect();
    const wantFrame = d.frame0 + Math.round((e.clientX - d.x0) / fpx);
    const snapped = e.altKey ? wantFrame : snapBeat(c.startFrame + wantFrame) - c.startFrame;
    const beat = !e.altKey && snapped !== wantFrame ? snapped : null;
    const ghost = line(volumeEnvelope(d.from.tracks.flatMap((tr) => tr.clips).find((k) => k.id === c.id)!));
    if (d.kind === 'dot') {
      // 높이 → 클립 볼륨에 대한 비율 (선은 클립 볼륨 위로 올라가지 않는다)
      const level = 1 - (e.clientY - rect.top - PAD) / (H - 2 * PAD);
      const gain = base > 0 ? Math.max(0, Math.min(1, level / base)) : undefined;
      const r = moveGainKey(d.from, c.id, d.index, { frame: snapped, ...(gain !== undefined ? { gain } : {}) });
      const out = put(r, d.key); if (!out) return;
      const k = gainKeysOf(out.snapshot.tracks.flatMap((tr) => tr.clips).find((q) => q.id === c.id)!)[d.index]!;
      setLive({ text: `${time(k.frame)} · ${pct(k.gain)} %`, x: x(k.frame), y: y(base * k.gain), ghost, beat: beat !== null ? x(k.frame) : null });
    } else {
      const f = Math.max(0, Math.min(dur, d.kind === 'fade-in' ? snapped : dur - snapped));
      const p = d.kind === 'fade-in' ? clampFades(dur, f, c.fadeOutFrames, 'in') : clampFades(dur, c.fadeInFrames, f, 'out');
      patchFades(p, d.key);
      const fr = d.kind === 'fade-in' ? p.fadeInFrames : p.fadeOutFrames;
      setLive({ text: t('{n} s', { n: secs(fr) }), x: d.kind === 'fade-in' ? x(fr) : x(dur - fr), y: y(base), ghost, beat: beat !== null ? (d.kind === 'fade-in' ? x(fr) : x(dur - fr)) : null });
    }
  };
  const up = () => { drag.current = null; setLive(null); };

  // ── 선을 두 번 눌러 점 더하기 (터치는 두 번 톡톡) ──
  const addAt = (clientX: number) => {
    const el = root.current; if (!el || locked) return;
    const f = Math.round((clientX - el.getBoundingClientRect().left) / fpx);
    const r = addGainKey(s, c.id, f); if (!r.ok) { report({ ok: false, reason: r.reason }); return; }
    pick(); if (put(r) && r.index !== undefined) setSel({ clipId: c.id, index: r.index });
  };
  const tap = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse') return;
    const now = performance.now(); if (now - lastTap.current < AUDIO_KEY_CONFIG.doubleTapMs) { lastTap.current = 0; addAt(e.clientX); } else lastTap.current = now;
  };

  // ── 키보드: 점 하나를 고른 채 ←/→ 시간 · ↑/↓ 크기 · Delete로 지우기 ──
  const keyDot = (e: KeyboardEvent, i: number) => {
    if (locked) return;
    const big = e.shiftKey ? AUDIO_KEY_CONFIG.nudge.shiftFactor : 1; const k = keys[i]!;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); if (put(removeGainKey(s, c.id, i))) setSel(null); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault(); e.stopPropagation();
      put(moveGainKey(s, c.id, i, { frame: k.frame + (e.key === 'ArrowRight' ? 1 : -1) * Math.max(1, Math.round(AUDIO_KEY_CONFIG.nudge.seconds * s.fps * big)) }), `audio:${c.id}:dot-${i}`);
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && base > 0) {
      e.preventDefault(); e.stopPropagation();
      put(moveGainKey(s, c.id, i, { gain: k.gain + (e.key === 'ArrowUp' ? 1 : -1) * (AUDIO_KEY_CONFIG.nudge.levelPct * big) / (base * 100) }), `audio:${c.id}:dot-${i}`);
    }
  };
  const keyFade = (e: KeyboardEvent, which: 'in' | 'out') => {
    if (locked || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault(); e.stopPropagation();
    // ←/→는 손잡이가 움직이는 쪽으로: 페이드 인은 오른쪽이 길게, 페이드 아웃은 왼쪽이 길게
    const sign = (e.key === 'ArrowRight' ? 1 : -1) * (which === 'in' ? 1 : -1);
    const step = Math.max(1, Math.round(AUDIO_KEY_CONFIG.nudge.seconds * s.fps * (e.shiftKey ? AUDIO_KEY_CONFIG.nudge.shiftFactor : 1)));
    patchFades(which === 'in' ? clampFades(dur, Math.max(0, c.fadeInFrames + sign * step), c.fadeOutFrames, 'in') : clampFades(dur, c.fadeInFrames, Math.max(0, c.fadeOutFrames + sign * step), 'out'), `audio:${c.id}:fade-${which}`);
  };

  const env = volumeEnvelope(c); const shown = sel?.clipId === c.id ? sel.index : null;
  const fadeIn = c.fadeInFrames, fadeOut = c.fadeOutFrames;
  const hit = AUDIO_KEY_CONFIG.dot.hitPx; const hh = inline ? hit : AUDIO_KEY_CONFIG.handle.hitPx;
  return (
    <div ref={root} className="lf-ftw-shape" style={{ left: inline ? inset : x(c.startFrame), width: W, ...(inline ? { top: 0, bottom: 'auto', height: H } : {}) }} data-testid="music-shape" data-clip={c.id} data-locked={locked || undefined}
      onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <svg className="lf-ftw-line" width={W} height={H} aria-hidden>
        {fadeIn > 0 && <polygon className="lf-ftw-shade" points={`0,${PAD} ${x(fadeIn)},${PAD} ${x(fadeIn)},${y(levelAtFrame(c, fadeIn))} 0,${y(0)}`} />}
        {fadeOut > 0 && <polygon className="lf-ftw-shade" points={`${x(dur - fadeOut)},${PAD} ${W},${PAD} ${W},${y(0)} ${x(dur - fadeOut)},${y(levelAtFrame(c, dur - fadeOut))}`} />}
        {live && <polyline className="lf-ftw-ghost" points={live.ghost} />}
        <polyline className="lf-ftw-path" points={line(env)} />
        {!locked && <polyline className="lf-ftw-hit" points={line(env)} onDoubleClick={(e) => addAt(e.clientX)} onPointerUp={tap} data-testid="volume-line" />}
      </svg>
      {live?.beat != null && <span className="lf-ftw-beatmark" aria-hidden style={{ left: live.beat }} data-testid="volume-beat-mark" />}
      {keys.map((k, i) => {
        const on = shown === i;
        return (
          <button key={i} type="button" className="lf-ftw-dot" data-testid="volume-dot" data-index={i} data-selected={on || undefined} disabled={locked}
            style={{ left: x(k.frame) - hit / 2, top: y(base * k.gain) - hit / 2, width: hit, height: hit }}
            aria-pressed={on} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Delete"
            aria-label={t('Volume point {n} of {count}, at {time} seconds, {pct} percent', { n: i + 1, count: keys.length, time: ((c.startFrame + k.frame) / s.fps).toFixed(1), pct: pct(k.gain) })}
            onPointerDown={(e) => down(e, 'dot', i, k.frame)} onClick={() => { pick(); setSel({ clipId: c.id, index: i }); }} onKeyDown={(e) => keyDot(e, i)}>
            <span className="lf-ftw-dot__core" aria-hidden />
          </button>
        );
      })}
      {([['in', fadeIn, x(fadeIn), 'Fade in', levelAtFrame(c, fadeIn)], ['out', fadeOut, x(dur - fadeOut), 'Fade out', levelAtFrame(c, dur - fadeOut)]] as const).map(([which, fr, left, name, lvl]) => (
        <button key={which} type="button" role="slider" className="lf-ftw-handle" data-testid={`fade-handle-${which}`} disabled={locked}
          style={{ left: left - hh / 2, top: y(lvl) - hh / 2, width: hh, height: hh }}
          aria-label={t(name)} aria-valuemin={0} aria-valuemax={Number(secs(Math.floor(dur)))} aria-valuenow={Number(secs(fr))} aria-valuetext={t('{n} seconds', { n: secs(fr) })} aria-keyshortcuts="ArrowLeft ArrowRight"
          onPointerDown={(e) => down(e, which === 'in' ? 'fade-in' : 'fade-out', 0, which === 'in' ? fr : dur - fr)} onKeyDown={(e) => keyFade(e, which)}>
          <span className="lf-ftw-handle__core" aria-hidden />
        </button>
      ))}
      {live && <span className="lf-ftw-readout" aria-hidden data-testid="volume-readout" style={{ left: live.x, top: Math.max(0, live.y - 30) }}>{live.text}</span>}
    </div>
  );
}

// Camera · Model 패널과 타임라인 Camera · Model 줄이 같이 쓰는 것 (MLE02 · MLE03): 지금 장면 · 0:08.5 시계 · 이름표 · 거절 알림 · 숫자 칸
import { useCallback, type KeyboardEvent } from 'react';
import { Input, useToast } from 'ultima-ds';
import { sortedScenes, type CameraPreset, type CameraTrack, type Easing, type OpError, type ProjectSnapshot, type Scene } from '@api/lib/media-scene';
import { useT, type T } from '@/lib/i18n';
import type { EditorSelection } from './panels';

/** 프레임 → "0:08.5" (초 소수 한 자리) */
export const clockTenths = (frame: number, fps: number) => {
  const tenths = Math.round((frame / fps) * 10);
  const s = Math.floor(tenths / 10);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${tenths % 10}`;
};

/** 패널이 다루는 장면: 고른 장면 · 고른 애니메이션의 장면 · 재생 헤드의 장면 (편집기 Inspector 머리와 같은 규칙) */
export function currentScene(s: ProjectSnapshot, selection: EditorSelection, frame: number): Scene {
  const scenes = sortedScenes(s.scenes);
  const id = selection?.kind === 'scene' ? selection.id : selection?.kind === 'animation' ? selection.sceneId : null;
  return scenes.find((x) => x.id === id) ?? scenes.find((x) => frame >= x.startFrame && frame < x.startFrame + x.durationFrames) ?? scenes[0]!;
}

export const PRESET_LABEL: Record<CameraPreset, string> = { orbit: 'Orbit', zoom: 'Zoom', dolly: 'Dolly', pan: 'Pan', top: 'Top', 'fly-through': 'Fly-through', focus: 'Focus shot' };
export const EASING_LABEL: Record<Easing, string> = { linear: 'Linear', 'ease-in': 'Ease in', 'ease-out': 'Ease out', 'ease-in-out': 'Ease in-out' };

/** 타임라인 Camera 줄의 이름 ("Orbit 360°") */
export function cameraLabel(t: T, c: CameraTrack): string {
  if (!c.preset) return t('Camera');
  const name = t(PRESET_LABEL[c.preset]);
  // 턴테이블 장면의 각도는 초당 각도 × 길이라 소수가 나온다 — 한 자리까지
  return c.preset === 'orbit' || c.preset === 'top' ? `${name} ${Math.round(Math.abs(c.preset === 'top' ? c.options.turnDeg / 2 : c.options.turnDeg) * 10) / 10}°` : name;
}

const REASON: Partial<Record<OpError, string>> = {
  'not-found': 'That item is gone. It may have been undone.',
  locked: 'That item is locked.',
  'out-of-range': 'That doesn’t fit inside this scene.',
};
/** 거절된 편집을 알린다. message가 있으면 그 문장으로 */
export function useMotionReport() {
  const t = useT(); const { toast } = useToast();
  return useCallback((r: { ok: boolean; reason?: OpError }, message?: string, vars?: Record<string, string | number>) => {
    if (r.ok || !r.reason) return;
    toast({ title: t(message ?? REASON[r.reason] ?? 'That doesn’t fit there.', vars), tone: 'info' });
  }, [t, toast]);
}

/** 숫자 칸: 다 쓰고(Enter · 칸을 떠날 때) 한 번만 바꾼다 — 글자마다 되돌리기 단계가 생기지 않게. 값이 바뀌면 새로 그린다. onCommit이 false면 거절 */
export function NumberField({ id, value, onCommit, min, max, step = 1, suffix, compact, describedBy }: {
  id: string; value: number; onCommit: (v: number) => boolean; min?: number; max?: number; step?: number; suffix?: string; compact: boolean; describedBy?: string;
}) {
  // 거절되면(규칙 · 빈 칸) 원래 값으로 되돌린다
  const commit = (el: HTMLInputElement) => {
    const v = Number(el.value);
    if (el.value.trim() !== '' && Number.isFinite(v) && v === value) return;
    if (el.value.trim() === '' || !Number.isFinite(v) || !onCommit(v)) el.value = String(value);
  };
  return (
    <Input key={`${id}:${value}`} id={id} type="number" inputMode="decimal" defaultValue={String(value)} min={min} max={max} step={step} size={compact ? 'lg' : 'md'}
      className="lf-mle-cam__num" {...(suffix ? { trailing: <span className="lf-caption">{suffix}</span> } : {})} {...(describedBy ? { 'aria-describedby': describedBy } : {})}
      onBlur={(e) => commit(e.currentTarget)}
      onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') { e.preventDefault(); commit(e.currentTarget); } }} />
  );
}

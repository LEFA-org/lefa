// 휴대폰 Music 시트의 막대 (Fine-tune 슬라이스 D · DM02): 타임라인이 없어서 시트 안에 한 클립의 파형 + 볼륨 선 + 점 + 페이드 손잡이를 112px 막대로 그린다 — 컴퓨터의 음악 줄(MusicWave · MusicShape)을 그대로 쓴다.
// 점의 눈에 보이는 크기는 작아도 누르는 칸은 44px (MusicShape inline). 가로는 막대 전체가 클립 길이
import { useEffect, useRef, useState } from 'react';
import { AUDIO_KEY_CONFIG } from '@api/lib/media-ft-audio-config';
import type { ProjectAsset } from '@api/lib/media-projects';
import type { Clip, ProjectSnapshot, Track } from '@api/lib/media-scene';
import { useT } from '@/lib/i18n';
import { MusicShape } from './MusicShape';
import { MusicStatus, MusicWave } from './MusicWave';
import type { EditorOp, EditorSelection, OpOutcome } from './panels';
import { clock } from './time';

export function MusicBar({ s, track, clip: c, asset, dispatch, select }: {
  s: ProjectSnapshot; track: Track; clip: Clip; asset: Pick<ProjectAsset, 'url' | 'name'> | null;
  dispatch: (op: EditorOp) => OpOutcome; select: (sel: EditorSelection) => void;
}) {
  const t = useT(); const box = useRef<HTMLDivElement>(null); const [w, setW] = useState(300);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => setW(Math.max(120, el.clientWidth)); fit();
    const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, []);
  const h = AUDIO_KEY_CONFIG.phone.barHeight; const inset = AUDIO_KEY_CONFIG.phone.barInset; const inner = Math.max(1, w - 2 * inset); const fpx = inner / c.durationFrames;
  const loop = c.loop !== false; const place = { url: asset?.url ?? null, left: inset, width: inner, clip: { inS: c.inFrame / s.fps, durS: c.durationFrames / s.fps, loop } };
  // 눈금: 처음 · 1/3 · 2/3 · 끝 (프로젝트 시각)
  const marks = [0, 1 / 3, 2 / 3, 1].map((k) => clock(c.startFrame + Math.round(c.durationFrames * k), s.fps));
  return (
    <div>
      <div ref={box} className="lf-ftv-bar" data-testid="music-bar" role="group" aria-label={t('Volume line of {name}', { name: asset?.name || t('Music') })}>
        <MusicWave {...place} height={h} />
        <MusicShape s={s} track={track} clip={c} fpx={fpx} snapBeat={(f) => f} dispatch={dispatch} select={select} report={() => undefined} height={h} inline inset={inset} />
        <MusicStatus url={place.url} left={inset} width={inner} name={asset?.name || t('Music')} height={h} />
      </div>
      <p className="lf-ftv-axis" aria-hidden>{marks.map((m, i) => <span key={i}>{m}</span>)}</p>
    </div>
  );
}

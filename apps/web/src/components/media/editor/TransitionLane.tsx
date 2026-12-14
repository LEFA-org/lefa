// 타임라인 Effects 줄 (Fine-tune 슬라이스 D · FT-D02): 장면 경계에서 시작해 전환 길이만큼 늘어나는 블록. 오른쪽 끝을 끌어 길이를 바꾸고(0.05초 눈금 · "Snap to beats"가 켜져 있으면 비트에 붙는다),
// 눌러서 Scene 탭과 같은 고르기(TransitionPicker)를 팝오버로 연다. 키보드: ←/→ 0.05초 · Shift+←/→ 0.25초 · Backspace는 Cut으로 · Enter는 고르기 열기.
// 길이는 Scene 탭의 슬라이더와 같은 retimeTransition(한도 · 아래 끝)이 정한다 — 끄는 동안은 같은 coalesceKey로 되돌리기 한 단계
import { Blend } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { Popover } from 'ultima-ds';
import { TRANSITION_CONFIG } from '@api/lib/media-ft-transition-config';
import { retimeTransition, transitionFor, transitionLimit } from '@api/lib/media-editor-scene';
import { sortedScenes, transitionChoiceOf, type ProjectSnapshot } from '@api/lib/media-scene';
import { useT } from '@/lib/i18n';
import type { EditorOp, EditorSelection, OpOutcome } from './panels';
import { TRANSITION_NAME, TransitionPicker } from './TransitionPicker';
import '@/styles/media-ft-transitions.css';

type Drag = { sceneId: string; x0: number; frames0: number; key: string; moved: boolean; at: number };

export function TransitionLane({ snapshot: s, selection, select, dispatch, report, seek, undo, fpx, snapEnd }: {
  snapshot: ProjectSnapshot; selection: EditorSelection; select: (sel: EditorSelection) => void; dispatch: (op: EditorOp) => OpOutcome; report: (r: OpOutcome) => void;
  seek: (frame: number) => void;
  /** 되돌리기 한 단계 ("Apply to all" 토스트의 Undo — 지금 스냅샷이 그 편집이 만든 것 그대로일 때만) */
  undo: () => void;
  /** 픽셀 / 프레임 */
  fpx: number;
  /** 프로젝트 프레임 → 비트에 붙은 프레임 (붙지 않으면 그대로) */
  snapEnd: (frame: number) => number;
}) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  const [live, setLive] = useState<{ id: string; text: string; left: number } | null>(null);
  const drag = useRef<Drag | null>(null);
  const latest = useRef(s); latest.current = s;
  const undoIf = (expected: ProjectSnapshot) => { if (latest.current !== expected) return false; undo(); return true; };
  const scenes = sortedScenes(s.scenes);
  const secs = (f: number) => (f / s.fps).toFixed(1);

  const set = (sceneId: string, tr: ReturnType<typeof transitionFor>, key?: string) => {
    if (!tr) return;
    const out = dispatch({ type: 'update-scene', sceneId, patch: { transition: tr }, ...(key ? { coalesceKey: key } : {}) });
    if (!out.ok) report(out);
  };
  const step = (e: KeyboardEvent, sceneId: string) => {
    const sc = s.scenes.find((x) => x.id === sceneId); if (!sc) return;
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault(); e.stopPropagation(); set(sceneId, transitionFor(s, sceneId, 'cut'));
      // 블록이 사라지니 초점은 그 장면 클립으로 (body로 떨어지지 않게)
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-testid="tl-scene"][data-scene="${sceneId}"]`)?.focus());
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); e.stopPropagation();
    const d = (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? TRANSITION_CONFIG.keyBigStepSeconds : TRANSITION_CONFIG.keyStepSeconds);
    set(sceneId, retimeTransition(s, sceneId, sc.transition.durationFrames + Math.round(d * s.fps)));
  };

  const down = (e: RPointerEvent, sceneId: string, frames0: number) => {
    if (e.button !== 0) return;
    e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { sceneId, x0: e.clientX, frames0, key: `transition-length:${sceneId}:${Date.now()}`, moved: false, at: frames0 };
    select({ kind: 'scene', id: sceneId });
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.x0) < 3) return;
    d.moved = true;
    const sc = s.scenes.find((x) => x.id === d.sceneId); if (!sc) return;
    // 끝 자리를 비트에 붙이고, 길이로 되돌려 한도 안으로 (retimeTransition이 한도 · 아래 끝을 지킨다)
    const want = d.frames0 + Math.round((e.clientX - d.x0) / fpx);
    const end = snapEnd(sc.startFrame + want);
    const tr = retimeTransition(s, d.sceneId, end - sc.startFrame); if (!tr) return;
    d.at = tr.durationFrames;
    set(d.sceneId, tr, d.key);
    setLive({ id: d.sceneId, text: t('{n} s', { n: (tr.durationFrames / s.fps).toFixed(2) }), left: (sc.startFrame + tr.durationFrames) * fpx });
  };
  const up = () => { drag.current = null; setLive(null); };

  const blocks = scenes.map((sc, i) => ({ sc, i })).filter(({ sc }) => sc.transition.type !== 'cut' && sc.transition.durationFrames > 0);
  return (
    <>
      {blocks.map(({ sc, i }) => {
        const choice = transitionChoiceOf(sc.transition); const name = t(TRANSITION_NAME[choice]);
        const selected = selection?.kind === 'scene' && selection.id === sc.id;
        return (
          <Popover key={sc.id} open={open === sc.id} onOpenChange={(o) => { setOpen(o ? sc.id : null); if (o) select({ kind: 'scene', id: sc.id }); }} placement="top-start" width={320} aria-label={t('Transition into Scene {n}', { n: i + 1 })}
            trigger={
              <button type="button" className="lf-ftt-block" data-testid="tl-transition" data-scene={sc.id} data-choice={choice} {...(selected ? { 'data-selected': '' } : {})}
                style={{ left: sc.startFrame * fpx, width: Math.max(22, sc.transition.durationFrames * fpx) }}
                aria-label={t('Transition into Scene {n}: {name}, {len} seconds', { n: i + 1, name, len: secs(sc.transition.durationFrames) })}
                aria-keyshortcuts="ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight Backspace" aria-haspopup="dialog"
                onKeyDown={(e) => step(e, sc.id)}>
                <Blend size={12} aria-hidden /><span className="lf-ftt-block__label">{name}</span>
                <span className="lf-ftt-block__grip" aria-hidden data-testid="tl-transition-grip" onPointerDown={(e) => down(e, sc.id, sc.transition.durationFrames)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={(e) => e.stopPropagation()} />
              </button>
            }>
            <TransitionPicker snapshot={s} sceneId={sc.id} dispatch={dispatch} seek={seek} undoIf={undoIf} />
          </Popover>
        );
      })}
      {live && (() => {
        const sc = s.scenes.find((x) => x.id === live.id)!;
        return (<>
          <span className="lf-ftt-limit" aria-hidden style={{ left: (sc.startFrame + transitionLimit(s, sc.id)) * fpx }} />
          <span className="lf-ftt-readout" aria-hidden data-testid="tl-transition-readout" style={{ left: live.left }}>{live.text}</span>
        </>);
      })()}
    </>
  );
}

// 휴대폰의 전환 시트 (Fine-tune 슬라이스 D · FT-DM01): 아래에서 올라오는 시트 안에 TransitionPicker(칩 3열 · 방향 · 48px 슬라이더 · Preview · Apply to all).
// Esc · 바깥 누르기 · 닫기 단추로 닫고, 열려 있는 동안 Tab은 시트 안에서만 돌며, 닫으면 연 버튼으로 초점을 돌린다 (PhoneSheet와 같은 규칙)
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import type { ProjectSnapshot } from '@api/lib/media-scene';
import type { EditorOp, OpOutcome } from './panels';
import { TransitionPicker } from './TransitionPicker';

export function TransitionSheet({ snapshot, sceneId, sceneLabel, dispatch, seek, undoIf, onClose }: {
  snapshot: ProjectSnapshot; sceneId: string; sceneLabel: string; dispatch: (op: EditorOp) => OpOutcome; seek?: (f: number) => void; undoIf?: (e: ProjectSnapshot) => boolean; onClose: () => void;
}) {
  const t = useT(); const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const focusable = () => [...(panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [href], select, [tabindex]:not([tabindex="-1"])') ?? [])].filter((e) => e.offsetParent !== null);
    (panel.current?.querySelector<HTMLElement>('[aria-checked="true"]:not([disabled])') ?? focusable()[0])?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'Tab') return;
      // 가둠: 시트의 처음 · 끝에서 Tab이 시트 밖(뒤의 화면)으로 나가지 않게 돌린다
      const list = focusable(); if (!list.length) return;
      const first = list[0]!, last = list.at(-1)!; const at = document.activeElement;
      if (!panel.current?.contains(at)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && at === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    addEventListener('keydown', k);
    return () => { removeEventListener('keydown', k); if (opener?.isConnected) opener.focus(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 카드 안의 쌓임 맥락에 갇히면 아래 선택 툴바 뒤로 가므로 편집기 뿌리(--ed-* 값이 있는 곳)에 붙인다
  const root = document.querySelector('.lf-mle') ?? document.body;
  return createPortal(
    <div className="lf-mle-sheet lf-ftt-sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid="transition-sheet">
      <div className="lf-mle-sheet__panel" role="dialog" aria-modal="true" aria-labelledby="ph-transition" ref={panel}>
        <div className="lf-row lf-row--between"><h2 id="ph-transition" className="lf-mle-h2">{t('Transition')}</h2>
          <IconButton variant="ghost" aria-label={t('Close')} icon={<X size={20} />} onClick={onClose} /></div>
        <p className="lf-caption" style={{ margin: 0 }}>{t('Into {scene}', { scene: sceneLabel })}</p>
        <TransitionPicker snapshot={snapshot} sceneId={sceneId} dispatch={dispatch} {...(seek ? { seek } : {})} {...(undoIf ? { undoIf } : {})} compact />
      </div>
    </div>,
    root,
  );
}

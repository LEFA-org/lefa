import { ChevronLeft, ChevronRight, Minimize2, Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, IconButton } from 'ultima-ds';
import { useT } from '@/lib/i18n';

// 전시 모드 (X01): 공개한 작품만 차례로 돌려 보인다. 일시 정지 · 수동 넘김 · 전체 화면 끝내기(단추 · Esc).
// 읽지 못한 사진은 건너뛰고, 보여 줄 것이 하나도 남지 않으면 넘기기를 멈춘다

export type Slide = { id: string; title: string; meta: string; imageUrl: string };

export function ShowMode({ title, slides, seconds, onClose, onLap }: { title: string; slides: Slide[]; seconds: number; onClose: () => void; /** 한 바퀴를 돌 때마다 (공개 상태를 다시 읽는다) */ onLap: () => void }) {
  const t = useT(); const ref = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState(0); const [paused, setPaused] = useState(false); const [broken, setBroken] = useState<string[]>([]);
  const items = slides.filter((s) => !broken.includes(s.id));
  const index = items.length ? at % items.length : 0; const cur = items[index];
  const step = (d: number) => {
    if (!items.length) return;
    const next = (index + d + items.length) % items.length;
    setAt(next);
    if (d > 0 && next === 0) onLap();
  };
  const close = useRef(onClose); close.current = onClose;

  useEffect(() => {
    ref.current?.showModal();
    let entered = false;
    const changed = () => { if (document.fullscreenElement) entered = true; else if (entered) close.current(); };
    document.addEventListener('fullscreenchange', changed);
    // 전체 화면을 못 쓰는 곳(iPhone 등)에서는 창 전체를 덮는 대화상자로 본다
    document.documentElement.requestFullscreen?.().catch(() => {});
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (paused || items.length < 2) return;
    const id = setTimeout(() => step(1), seconds * 1000);
    return () => clearTimeout(id);
  }, [paused, index, items.length, seconds]); // eslint-disable-line react-hooks/exhaustive-deps

  const two = (n: number) => String(n).padStart(2, '0');
  return (
    <dialog ref={ref} className="lf-show" aria-label={t('Exhibition mode')} data-testid="show-mode" onCancel={(e) => { e.preventDefault(); onClose(); }}
      onKeyDown={(e) => { if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); }}>
      <header className="lf-show__head">
        <b className="lf-clamp1">{title}</b>
        <Button variant="secondary" leadingIcon={<Minimize2 size={16} />} onClick={onClose}>{t('Exit exhibition mode')}</Button>
      </header>
      {cur ? (
        <>
          <div className="lf-show__stage"><img key={cur.id} src={cur.imageUrl} alt={cur.title} onError={() => setBroken((b) => [...b, cur.id])} /></div>
          <div className="lf-show__progress" role="presentation"><span style={{ width: `${((index + 1) / items.length) * 100}%` }} /></div>
          <footer className="lf-show__foot">
            <div className="lf-show__about">
              <span className="lf-caption" data-testid="show-count">{two(index + 1)} / {two(items.length)}</span>
              <h2>{cur.title}</h2>
              <span className="lf-caption">{cur.meta}</span>
            </div>
            <div className="lf-row" style={{ gap: 8 }}>
              <IconButton variant="secondary" icon={<ChevronLeft size={20} />} aria-label={t('Previous work')} onClick={() => step(-1)} />
              <Button variant="secondary" leadingIcon={paused ? <Play size={16} /> : <Pause size={16} />} aria-pressed={paused} onClick={() => setPaused((p) => !p)}>{paused ? t('Play') : t('Pause')}</Button>
              <IconButton variant="secondary" icon={<ChevronRight size={20} />} aria-label={t('Next work')} onClick={() => step(1)} />
            </div>
          </footer>
        </>
      ) : <p className="lf-show__none">{t('There’s nothing to show right now.')}</p>}
    </dialog>
  );
}

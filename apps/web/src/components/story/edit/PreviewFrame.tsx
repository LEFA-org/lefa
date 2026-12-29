// 방문자 미리보기의 화면 크기 (S03): 데스크톱 · 휴대폰. 그 화면의 폭으로 그리고 칸에 맞게 줄인다 (본문 배치는 container query라 폭만 맞으면 된다)
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SegmentedControl } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { STORY_PREVIEW } from '@api/lib/story-edit-config';
import '@/styles/story-edit.css';

export type PreviewSize = 'desktop' | 'phone';

export function PreviewSizePicker({ value, onChange, narrow }: { value: PreviewSize; onChange: (v: PreviewSize) => void; narrow: boolean }) {
  const t = useT();
  const options = [{ value: 'desktop', label: t('Desktop') }, { value: 'phone', label: t('Phone') }];
  return <SegmentedControl aria-label={t('Screen size')} value={value} onValueChange={(v) => onChange(v as PreviewSize)} options={narrow ? options.reverse() : options} />;
}

/**
 * focus: 고른 블록이 바뀌면 미리보기 칸만 그 자리로 굴린다 (페이지는 그대로).
 * head: 넓은 화면은 "방문자 미리보기" 제목 + 전환, 휴대폰은 "화면 크기" + 전환 + 안내
 */
export function PreviewFrame({ size, onSize, narrow, focus, children }: { size: PreviewSize; onSize: (v: PreviewSize) => void; narrow: boolean; focus: string | null; children: ReactNode }) {
  const t = useT();
  const frame = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const el = frame.current; if (!el) return;
    const measure = () => { const s = getComputedStyle(el); setRoom(el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)); };
    measure();
    const watch = new ResizeObserver(measure); watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    const el = frame.current; const target = el?.querySelector<HTMLElement>('[data-selected]');
    if (!el || !target || el.scrollHeight <= el.clientHeight) return;
    el.scrollTop += target.getBoundingClientRect().top - el.getBoundingClientRect().top - 24;
  }, [focus, size]);
  const width = size === 'phone' ? STORY_PREVIEW.phone
    : narrow ? STORY_PREVIEW.desktop : Math.min(STORY_PREVIEW.desktop, Math.max(STORY_PREVIEW.desktopMin, room));
  const zoom = room ? Math.min(1, room / width) : 1;
  return (
    <div className="lf-se-preview">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}>
        <h2 className="lf-h2">{narrow ? t('Screen size') : t('Visitor preview')}</h2>
        <PreviewSizePicker value={size} onChange={onSize} narrow={narrow} />
      </div>
      {narrow && size === 'desktop' && <p className="lf-caption">{t('Shows the desktop screen (1440) scaled down. Spread two fingers to zoom in.')}</p>}
      <div ref={frame} className="lf-se-story__frame" role="region" aria-label={t('Visitor preview')} tabIndex={0}>
        <div className="lf-se-preview__screen" data-size={size} style={{ width, zoom }}>{children}</div>
      </div>
    </div>
  );
}

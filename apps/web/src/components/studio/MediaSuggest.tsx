// Studio 작품 화면의 Media Lab 제안 (IA v3.1 2절): 사진을 올린 직후 · 3D 모델이 준비된 뒤 · 게시 직전(대표 사진이 비었을 때). 모두 건너뛸 수 있고, 건너뛰면 화면 위치 · 적던 글은 그대로다.
// 모양은 시안 08 · M06. 가는 길은 작품 화면의 openMedia — 고친 칸을 먼저 저장하고 돌아올 자리를 남긴다. dismissKey가 있으면 "건너뛰기"를 이 브라우저에 기억한다
import { Sparkles } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import '@/styles/media-v31-entry.css';

const KEY = (k: string) => `lefa:media-suggest:${k}`;

export function MediaSuggest({ title, body, narrowBody, dismissKey, onDismiss, testid, children }: { title: string; body: string; narrowBody?: string; dismissKey?: string; onDismiss?: () => void; testid: string; children: ReactNode }) {
  const t = useT();
  const [hidden, setHidden] = useState(false);
  useEffect(() => { if (dismissKey) { try { setHidden(!!localStorage.getItem(KEY(dismissKey))); } catch { /* 막힌 저장소 — 그냥 보인다 */ } } }, [dismissKey]);
  if (hidden) return null;
  const skip = () => {
    if (dismissKey) { try { localStorage.setItem(KEY(dismissKey), '1'); } catch { /* 이 화면에서만 닫는다 */ } }
    setHidden(true); onDismiss?.();
  };
  return (
    <section className="lf-msuggest" aria-label={title} data-testid={testid}>
      <div className="lf-msuggest__head">
        <Sparkles className="lf-msuggest__icon" size={20} aria-hidden />
        <div className="lf-msuggest__text">
          <b>{title}</b>
          {narrowBody ? <><span className="lf-caption lf-msuggest__wide">{body}</span><span className="lf-caption lf-msuggest__narrow">{narrowBody}</span></> : <span className="lf-caption">{body}</span>}
        </div>
      </div>
      <div className="lf-msuggest__actions">{children}<Button variant="ghost" onClick={skip}>{t('Skip')}</Button></div>
    </section>
  );
}

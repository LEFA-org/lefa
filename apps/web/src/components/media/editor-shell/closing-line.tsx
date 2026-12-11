// Words › Closing line (D5 ED18 · ED19 · ED20 · EDM08): 접히는 한 줄 + 글자 수 카운터(`50 / 80`) + 안전영역 한 줄 + "Use the address".
// 상태: 접힘 · 비어 있음(공개 작품 — 주소로 돌아간다 / 비공개 — 주소를 보이지 않는다) · 입력됨(통과) · 안전영역 경고 · 한도 초과(빨간 테두리, 내보내기 막힘) · 엔딩 없음.
// 값 · 판단은 모두 media-scene/closing-line의 순수 함수 (closingLineState) — 타이핑할 때마다 같은 스냅샷에서 다시 구해 미리보기 · 내보내기와 한 곳에서 같다.
import { ChevronDown, CircleAlert, CircleCheck, Info, Link2, Lock, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Textarea } from '@/ui';
import { ENDING_CONFIG } from '@api/lib/media-direction-config';
import { MEDIA_CONFIG } from '@api/lib/media-config';
import { closingLineState, endingLineOf, setEndingLine } from '@api/lib/media-quick';
import { CTA_TRACK } from '@api/lib/media-scene/ending';
import type { Shell } from './useShell';
import '@/styles/media-conform.css';

const reveal = (_c: unknown, tr: { id: string }) => tr.id === CTA_TRACK;
/** 안전영역의 아래 · 위 가리는 비율 (%) — 설정(MEDIA_CONFIG.safeZone)에서 읽는다 */
const coverPct = (aspect: Shell['s']['aspect'], edge: 'top' | 'bottom') => Math.round((MEDIA_CONFIG.safeZone[aspect][edge] / MEDIA_CONFIG.image.size[aspect][1]) * 100);

export function ClosingLine({ sh }: { sh: Shell }) {
  const { t, s, p, edit } = sh;
  const id = useId(); const st = closingLineState(s, !p.model?.sample && !p.model?.uploaded); const text = endingLineOf(s);
  const [open, setOpen] = useState(() => !!text || s.templateSlug === 'instructions-promo-light');
  const set = (v: string, key?: string) => edit((x) => setEndingLine(x, v), key, reveal);
  const state = !st.ending ? 'none' : st.over ? 'over' : st.zone ? (st.zone.fits ? 'fits' : 'warn') : 'empty';
  const vertical = s.aspect === '9:16';
  const lineWord = (n: number) => (n === 1 ? t('Fits the safe zone in 1 line.') : t('Fits the safe zone in {n} lines.', { n }));

  // 머리글 오른쪽: 펼치면 글자 수 · 접혔을 땐 비어 있으면 엔딩이 보일 것, 쓴 글이 있으면 글자 수
  const side = !st.ending ? null : open || text ? `${st.chars} / ${st.max}` : st.fallback === 'address' ? t('Work address') : t('Nothing shown');
  const note = st.fallback === 'address' ? t('The last line of the ending card. Empty shows your work’s address.') : t('The last line of the ending card. Empty shows no line.');

  const message = (() => {
    if (state === 'none') return { icon: <Info size={16} aria-hidden />, text: t('This template has no ending card, so there is no closing line. Pick {template} or another template with an ending.', { template: t('Instructions Promo Light') }) };
    if (state === 'over') return { icon: <CircleAlert size={16} aria-hidden />, text: st.chars - st.max === 1 ? t('1 character too many. Shorten it to {max} or fewer.', { max: st.max }) : t('{n} characters too many. Shorten it to {max} or fewer.', { n: st.chars - st.max, max: st.max }) };
    if (state === 'fits') return { icon: <CircleCheck size={16} aria-hidden />, text: lineWord(st.lines) };
    if (state === 'warn') {
      const z = st.zone!;
      if (z.tooTall) return { icon: <TriangleAlert size={16} aria-hidden />, text: t('Wraps to {n} lines and doesn’t fit the safe zone. Shorten it to keep it visible.', { n: st.lines }) };
      const bottom = vertical && z.edges.includes('bottom');
      // "Move up" 띠는 9:16에서만 나온다 — 다른 비율은 세부 편집에서 옮기라고 안내
      const text = !vertical ? t('Runs outside the safe zone. Shorten it, or move the text in Fine-tune.')
        : bottom ? t('Runs into the bottom {pct}%, where Reels covers the video. Use Move up in the preview, or shorten it.', { pct: coverPct(s.aspect, 'bottom') })
        : t('Runs outside the safe zone. Use Move in in the preview, or shorten it.');
      return { icon: <TriangleAlert size={16} aria-hidden />, text };
    }
    if (st.fallback === 'address') return { icon: <Link2 size={16} aria-hidden />, text: t('Empty, so the ending shows the work’s address: {address}. Public works only.', { address: st.address ?? '' }) };
    if (st.fallback === 'private') return { icon: <Lock size={16} aria-hidden />, text: t('This work is private, so no address is shown. Leave it empty for no closing line, or type your own.') };
    return { icon: <Info size={16} aria-hidden />, text: t('Left empty, the ending has no closing line.') };
  })();

  // 스크린리더: 글자를 칠 때마다 읽지 않고, 상태가 바뀔 때(한도를 넘기 시작 · 안전영역 경고 · 통과)만 한 번 알린다
  const [announce, setAnnounce] = useState(''); const was = useRef(state);
  useEffect(() => { if (was.current !== state) { was.current = state; setAnnounce(state === 'over' || state === 'warn' || state === 'fits' ? message.text : ''); } }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter') e.preventDefault(); }; // 엔딩 문구는 한 문단 (줄은 알아서 나뉜다)
  return (
    <div className="lf-mi-closing" data-state={state} data-open={open || undefined} data-testid="mi-closing">
      <button type="button" className="lf-mi-closing__head" aria-expanded={open} aria-controls={`${id}-body`} data-testid="mi-closing-toggle" onClick={() => setOpen((v) => !v)}>
        <span className="lf-mi-closing__chev" aria-hidden><ChevronDown size={16} /></span>
        <span className="lf-mi-label">{t('Closing line')}</span>
        {side && <span className="lf-mi-closing__side" data-over={st.over || undefined} data-testid="mi-closing-count">{side}</span>}
      </button>
      {!open && <p className="lf-caption" id={`${id}-note`}>{state === 'none' ? message.text : note}</p>}
      {open && (
        <div className="lf-mi-closing__body" id={`${id}-body`}>
          <Textarea aria-label={t('Closing line')} rows={3} value={text} maxLength={ENDING_CONFIG.lineInputMaxChars} disabled={!st.ending} invalid={st.over} data-testid="mi-closing-line"
            placeholder={st.fallback === 'address' && st.address ? st.address : t('Nothing shown')} aria-describedby={`${id}-msg`} onKeyDown={onKey}
            onChange={(e) => set(e.currentTarget.value, 'ending-line')} />
          <p className="lf-mi-closing__msg lf-caption" id={`${id}-msg`} data-tone={state} data-testid="mi-closing-msg">{message.icon}<span>{message.text}</span></p>
          <span className="lf-visually-hidden" role="status" aria-live="polite" data-testid="mi-closing-announce">{announce}</span>
          {text && st.ending && (
            <div className="lf-mi-closing__use">
              <button type="button" className="lf-mi-closing__btn" data-testid="mi-closing-clear" onClick={() => set('')}>
                <Link2 size={16} aria-hidden />{st.fallback === 'address' ? t('Use the address') : t('Clear this line')}
              </button>
              {st.fallback === 'address' && <span className="lf-caption">{t('Clears this line')}</span>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

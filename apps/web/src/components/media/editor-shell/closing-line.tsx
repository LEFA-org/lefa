// Words › Closing line (D5 ED19 · ED20 · 템플릿 통합 C — 설계 TPL04 · TPL04b · TPLM03): 영상의 마지막 글. Words 목록의 보통 글 항목 하나 — 이름 · 글자 수(`43 / 80`) · 스위치(끄면 뺀다 —
// 미리보기에서 그 글자를 지운 것과 같다) · 칸 · 안전영역 한 줄 · "Add my instructions link"(작품 주소를 칸에 채운다 — 쓴 글이 있으면 뒤에 붙인다. 주소가 없으면 꺼지고 까닭을 보인다).
// 미리보기에서 이 글을 누르면 고치기(여기로 포커스) · 위로 · 아래로 · 지우기 (QuickTextEdit). 폰은 미리보기가 작아서 위로 · 아래로 · 지우기를 이 칸 아래에 둔다 (TPLM03).
// 값 · 판단은 모두 media-scene/closing-line의 순수 함수 (closingLineState · instructionsLinkState) — 타이핑할 때마다 같은 스냅샷에서 다시 구해 미리보기 · 내보내기와 한 곳에서 같다.
import { ArrowDown, ArrowUp, CircleAlert, CircleCheck, Info, Link2, Lock, Trash2, TriangleAlert, Unlink } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Chip, IconButton, Switch, Tag, Textarea, useToast } from '@/ui';
import { INSTRUCTIONS_CTA_PRESETS, INSTRUCTIONS_SLUG } from '@api/lib/media-instructions-config';
import { ENDING_CONFIG } from '@api/lib/media-direction-config';
import { MEDIA_CONFIG } from '@api/lib/media-config';
import { addInstructionsLink, closingLineState, endingLineOf, instructionsLinkState, removeInstructionsLink, removeText, setEndingLine, setEndingLineShown, type InstructionsLinkState } from '@api/lib/media-quick';
import { CTA_TRACK } from '@api/lib/media-scene/ending';
import { endingLineClip } from '@api/lib/media-scene/closing-line';
import { moveTextLine } from '@api/lib/media-scene/text-move';
import type { Shell } from './useShell';
import { undoRemovedText } from './undo-removed';
import '@/styles/media-conform.css';
import '@/styles/media-link.css';

const reveal = (_c: unknown, tr: { id: string }) => tr.id === CTA_TRACK;
/** 안전영역의 아래 · 위 가리는 비율 (%) — 설정(MEDIA_CONFIG.safeZone)에서 읽는다 */
const coverPct = (aspect: Shell['s']['aspect'], edge: 'top' | 'bottom') => Math.round((MEDIA_CONFIG.safeZone[aspect][edge] / MEDIA_CONFIG.image.size[aspect][1]) * 100);
/** 설명서 링크를 못 넣는 까닭 (TPL04b) */
const WHY: Partial<Record<InstructionsLinkState, string>> = {
  private: 'This work is private, so it has no page address to link. Publish it first, or type your own link.',
  uploaded: 'A model you uploaded has no work page yet, so there is no link to add. Publish the work first.',
  sample: 'This is a sample model, so there is no work page of yours to link. Type your own words instead.',
  'no-model': 'There is no 3D model from your works here, so there is no work page to link.',
};

export function ClosingLine({ sh }: { sh: Shell }) {
  const { t, s, p, edit } = sh;
  const { toast } = useToast();
  const id = useId(); const st = closingLineState(s, !p.model?.sample && !p.model?.uploaded); const text = endingLineOf(s);
  const link = instructionsLinkState(s, p.model);
  const line = s.work.link ? t('Instructions: {address}', { address: s.work.link }) : '';
  const set = (v: string, key?: string) => edit((x) => setEndingLine(x, v), key, reveal);
  const state = !st.ending ? 'none' : st.over ? 'over' : st.zone ? (st.zone.fits ? 'fits' : 'warn') : 'empty';
  const vertical = s.aspect === '9:16';
  const lineWord = (n: number) => (n === 1 ? t('Fits the safe zone in 1 line.') : t('Fits the safe zone in {n} lines.', { n }));
  const why = WHY[link] ? t(WHY[link]) : null;

  // 미리보기의 "고치기" (useShell.closingAsk): 이 칸에 포커스하고 내린다
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!sh.closingAsk) return;
    sh.setClosingAsk(false);
    // 폰은 방금 열린 Words 시트가 처음 포커스를 가져간 뒤에 (시트의 포커스 잡기는 이 칸의 효과보다 늦다)
    // 내리기(setClosingAsk(false))가 이 효과를 다시 부르므로 정리 함수로 지우지 않는다 — 칸이 사라졌으면 ?.가 아무것도 하지 않는다
    window.setTimeout(() => { box.current?.scrollIntoView({ block: 'center' }); box.current?.focus({ preventScroll: true }); }, 60);
  }, [sh.closingAsk]); // eslint-disable-line react-hooks/exhaustive-deps

  const message = (() => {
    if (state === 'none') return { icon: <Info size={16} aria-hidden />, text: t('This template has no ending card, so there is no closing line. Pick {template} or another template with an ending.', { template: t('Instructions Promo') }) };
    if (state === 'over') return { icon: <CircleAlert size={16} aria-hidden />, text: st.chars - st.max === 1 ? t('1 character too many. Shorten it to {max} or fewer.', { max: st.max }) : t('{n} characters too many. Shorten it to {max} or fewer.', { n: st.chars - st.max, max: st.max }) };
    // 설계 TPL04b: 링크가 들어 있으면 "마지막 글"이라는 것까지, 내가 쓴 글만이면 안전영역 한 줄만
    if (state === 'fits') return { icon: <CircleCheck size={16} aria-hidden />, text: link === 'added' ? `${lineWord(st.lines)} ${t('This is the last line of the video.')}` : lineWord(st.lines) };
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
    if (!st.on && st.fallback === 'address') return { icon: <Info size={16} aria-hidden />, text: t('Off, so the video ends without a closing line.') };
    if (st.fallback === 'address') return { icon: <Link2 size={16} aria-hidden />, text: t('Empty, so the video ends with “View on Lefa” and your work’s address. Public works only.') };
    if (why) return { icon: <Lock size={16} aria-hidden />, text: why };
    return { icon: <Info size={16} aria-hidden />, text: t('Left empty, the ending has no closing line.') };
  })();

  // 스크린리더: 글자를 칠 때마다 읽지 않고, 상태가 바뀔 때(한도를 넘기 시작 · 안전영역 경고 · 통과)만 한 번 알린다
  const [announce, setAnnounce] = useState(''); const was = useRef(state);
  useEffect(() => { if (was.current !== state) { was.current = state; setAnnounce(state === 'over' || state === 'warn' || state === 'fits' ? message.text : ''); } }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter') e.preventDefault(); }; // 엔딩 문구는 한 문단 (줄은 알아서 나뉜다)
  const addLink = () => {
    const r = sh.ed.apply((x) => addInstructionsLink(x, line));
    if (!r.ok) { toast({ title: r.reason === 'too-long' ? t('There is no room for the link. Shorten your text first.') : t('Couldn’t add the link.'), tone: 'danger' }); return; }
    sh.reveal(r.snapshot, reveal);
  };
  // 폰의 "This line in the video" 줄 (TPLM03): 위로 · 아래로 · 지우기 — 미리보기의 도구 줄과 같은 연산
  const clip = endingLineClip(s)?.clip ?? null;
  const removeLine = () => {
    if (!clip) return;
    const before = s; const r = sh.ed.apply((x) => removeText(x, clip.id));
    if (!r.ok) { toast({ title: t('Couldn’t remove that text.'), tone: 'danger' }); return; }
    // 지운 뒤 다른 편집이 있었으면 지운 글자만 다시 넣는다 (미리보기에서 지운 것과 같은 되돌리기 — EditorShell)
    toast({ title: t('Text removed'), tone: 'success', action: { label: t('Undo'), onClick: () => undoRemovedText(sh.ed, before, r.snapshot, () => toast({ title: t('Couldn’t bring that text back. Use Undo at the top.'), tone: 'info' })) } });
  };

  let linkRow: ReactNode = null;
  if (link === 'added') {
    linkRow = (
      <div className="lf-mi-closing__use">
        <Tag color="success" dot data-testid="mi-closing-link-added">{t('Link added')}</Tag>
        <button type="button" className="lf-mi-closing__btn" data-testid="mi-closing-link-remove" onClick={() => edit((x) => removeInstructionsLink(x), undefined, reveal)}>
          <Unlink size={16} aria-hidden />{t('Remove the link')}
        </button>
      </div>
    );
  } else if (link !== 'no-ending') {
    const off = link !== 'ready';
    linkRow = (
      <div className="lf-stack" style={{ gap: 4 }}>
        <div className="lf-mi-closing__use">
          <button type="button" className="lf-mi-closing__btn lf-mi-link__add" disabled={off} aria-describedby={!off ? `${id}-adds` : state === 'empty' ? `${id}-msg` : `${id}-why`} data-testid="mi-closing-link" onClick={addLink}>
            <Link2 size={16} aria-hidden />{t('Add my instructions link')}
          </button>
        </div>
        {!off && <span className="lf-caption" id={`${id}-adds`} data-testid="mi-closing-link-adds">{text.trim() ? t('Adds “{line}” after your text.', { line }) : t('Adds “{line}”.', { line })}</span>}
        {/* 비었을 때는 위 안내 줄이 이미 까닭이다 — 글을 쓴 뒤에도 단추가 왜 꺼졌는지 보이게 */}
        {off && state !== 'empty' && why && <span className="lf-caption lf-mi-link__why" id={`${id}-why`} data-testid="mi-closing-link-why"><Lock size={14} aria-hidden />{why}</span>}
      </div>
    );
  }

  return (
    <div className="lf-mi-closing" data-state={state} data-on={st.on || undefined} data-testid="mi-closing">
      <div className="lf-mi-closing__head">
        <label className="lf-mi-label" htmlFor={`${id}-line`}>{t('Closing line')}</label>
        {st.ending && <span className="lf-mi-closing__side" data-over={st.over || undefined} data-testid="mi-closing-count">{`${st.chars} / ${st.max}`}</span>}
        {st.ending && <Switch aria-label={t('Show the closing line')} checked={st.on} disabled={!st.on && st.fallback === 'none' && !text.trim()} data-testid="mi-closing-switch"
          onChange={(e) => { const on = e.currentTarget.checked; edit((x) => setEndingLineShown(x, on), undefined, on ? reveal : undefined); }} />}
      </div>
      <Textarea ref={box} id={`${id}-line`} rows={3} value={text} maxLength={ENDING_CONFIG.lineInputMaxChars} disabled={!st.ending} invalid={st.over} data-testid="mi-closing-line"
        placeholder={st.on && st.fallback === 'address' && st.address ? `${t('View on Lefa')} · ${st.address}` : t('Nothing shown')} aria-describedby={`${id}-msg`} onKeyDown={onKey}
        onChange={(e) => set(e.currentTarget.value, 'ending-line')} />
      {/* Instructions Promo (S13): 끝맺는 문구 후보 — 누르면 칸에 그 문구가 들어간다 (직접 쓴 글이 우선이라 칸을 고치면 그대로 따라간다). 목록에 없는 문구는 칸에 쓴다 */}
      {st.ending && s.templateSlug === INSTRUCTIONS_SLUG && (
        <div className="lf-stack" style={{ gap: 4 }} data-testid="mi-cta-presets">
          <span className="lf-mi-label" id={`${id}-presets`}>{t('Quick lines')}</span>
          <div className="lf-style__chips" role="group" aria-labelledby={`${id}-presets`}>
            {INSTRUCTIONS_CTA_PRESETS.map((p) => (
              <Chip key={p} selected={text.trim() === t(p) || text.trim() === p} onClick={() => set(t(p), 'ending-line')} data-cta={p}>{t(p)}</Chip>
            ))}
          </div>
        </div>
      )}
      <p className="lf-mi-closing__msg lf-caption" id={`${id}-msg`} data-tone={state} data-testid="mi-closing-msg">{message.icon}<span>{message.text}</span></p>
      <span className="lf-visually-hidden" role="status" aria-live="polite" data-testid="mi-closing-announce">{announce}</span>
      {st.staleLink && (
        <div className="lf-stack" style={{ gap: 4 }} data-testid="mi-closing-stale">
          <p className="lf-mi-closing__msg lf-caption" data-tone="warn"><TriangleAlert size={16} aria-hidden /><span>{t('The link in your closing line no longer opens a public page.')}</span></p>
          {link !== 'added' && (
            <div className="lf-mi-closing__use">
              <button type="button" className="lf-mi-closing__btn" data-testid="mi-closing-stale-remove" onClick={() => edit((x) => removeInstructionsLink(x), undefined, reveal)}>
                <Unlink size={16} aria-hidden />{t('Remove the link')}
              </button>
            </div>
          )}
        </div>
      )}
      {linkRow}
      {sh.phone && clip?.box && st.on && (
        <div className="lf-mi-link__tools" role="group" aria-label={t('This line in the video')} data-testid="mi-closing-tools">
          <span className="lf-mi-label">{t('This line in the video')}</span>
          <span className="lf-row" style={{ gap: 8 }}>
            <IconButton size="lg" variant="secondary" aria-label={t('Move up')} icon={<ArrowUp size={18} />} onClick={() => edit((x) => moveTextLine(x, clip.id, -1), `closing-up:${clip.id}`, reveal)} data-testid="mi-closing-up" />
            <IconButton size="lg" variant="secondary" aria-label={t('Move down')} icon={<ArrowDown size={18} />} onClick={() => edit((x) => moveTextLine(x, clip.id, 1), `closing-down:${clip.id}`, reveal)} data-testid="mi-closing-down" />
            <IconButton size="lg" variant="secondary" aria-label={t('Remove text')} icon={<Trash2 size={18} />} onClick={removeLine} data-testid="mi-closing-remove" />
          </span>
        </div>
      )}
    </div>
  );
}

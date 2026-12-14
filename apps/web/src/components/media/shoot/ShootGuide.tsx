// "How to shoot" 안내 (실물 창작자 D19): 데스크톱은 대화상자, 폰은 아래 시트 (같은 부품 — 640px 이하에서 CSS가 시트로). 문은 둘이지만 안내는 이 하나다:
// Media New의 한 줄 팁(ShootTip)과 Quick 편집기의 Shooting tips 단추(ShootTipsEntry). 칩으로 템플릿을 바꿔 보는 것은 보기만 한다 — 편집기의 템플릿은 그대로.
// 안내는 규칙이 아니라 팁이다 — 업로드 · 내보내기를 막지 않고, 숫자로 경고하지 않는다. 포커스 가두기 · Esc · 닫은 뒤 포커스 복귀는 Dialog가 한다
import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, Dialog } from '@/ui';
import { useT } from '@/lib/i18n';
import { HOWTO_CONFIG as H } from '@api/lib/media-physical-howto-config';
import { SHOOT_COMMON, SHOOT_DIAGRAM_TEXT, SHOOT_GUIDE, SHOOT_NAMES, SHOOT_SLUGS, splitShot, type Line, type ShootSlug } from '@/lib/media/shoot-guide';
import { writeLastGuide } from '@/lib/media/shoot-tip';
import { ShootDiagram } from './ShootDiagram';
import '@/styles/media-physical-howto.css';

export function ShootGuide({ initial, onClose, onSlug }: { initial: ShootSlug; onClose: () => void; onSlug?: (s: ShootSlug) => void }) {
  const t = useT();
  const [slug, setSlug] = useState<ShootSlug>(initial);
  const row = useRef<HTMLDivElement>(null);
  const g = SHOOT_GUIDE[slug];
  const tl = (l: Line) => t(l.key, l.vars);
  // 폰의 칩 줄은 옆으로 밀려서 고른 칩이 보이게 (페이지는 움직이지 않는다)
  useEffect(() => {
    const r = row.current; const chip = r?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (r && chip && r.scrollWidth > r.clientWidth) r.scrollLeft = Math.max(0, chip.offsetLeft - (r.clientWidth - chip.offsetWidth) / 2);
  }, [slug]);
  // 폰에서는 Make it yours 시트 위에 겹쳐 열린다. Dialog의 Esc는 document에서 열린 대화상자 모두가 듣기 때문에 시트까지 같이 닫힌다 — 맨 위인 이 안내만 닫게 먼저 가로챈다
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [onClose]);
  const pick = (s: ShootSlug) => { setSlug(s); writeLastGuide(s); onSlug?.(s); };
  const text = { before: t('Before'), after: t('After'), parts: t.ctx(SHOOT_DIAGRAM_TEXT.parts, 'howto'), step: t.ctx(SHOOT_DIAGRAM_TEXT.step, 'howto'), base: t(SHOOT_DIAGRAM_TEXT.base),
    lead: `${H.finalBrick.beforeS[0]}–${H.finalBrick.beforeS[1]} s`, tail: `${H.finalBrick.afterS} s`, cover: H.carousel.cover };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} title={tl(SHOOT_COMMON.title)} closeLabel={t.ctx('Close', 'howto')} className="lf-howto"
      footer={<div className="lf-howto__foot"><span className="lf-caption" data-testid="shoot-hint">{tl(SHOOT_COMMON.hint)}</span><Button variant="primary" onClick={onClose} data-testid="shoot-done">{tl(SHOOT_COMMON.done)}</Button></div>}>
      <div ref={row} className="lf-howto__chips" role="group" aria-label={t('Templates')} data-testid="shoot-chips">
        {SHOOT_SLUGS.map((s) => (
          <button key={s} type="button" className="lf-howto__chip" aria-pressed={s === slug} data-testid={`shoot-chip-${s}`} onClick={() => pick(s)}>
            {s === slug ? <Check size={16} aria-hidden /> : null}<span>{t(SHOOT_NAMES[s])}</span>
          </button>
        ))}
      </div>
      <div className="lf-howto__body" data-testid="shoot-guide" data-slug={slug}>
        <div className="lf-howto__left">
          <ShootDiagram slug={slug} labelledBy="howto-caption" text={text} />
          <p id="howto-caption" className="lf-caption lf-howto__caption">{tl(g.caption)}</p>
          {g.extra.kind === 'table' ? (
            <section className="lf-howto__extra" aria-labelledby="howto-extra">
              <h3 id="howto-extra">{tl(g.extra.title)}</h3>
              <ul className="lf-howto__table" role="list" data-testid="shoot-table">
                {g.extra.rows.map((r, i) => <li key={i}><span>{tl(r.left)}</span><span>{tl(r.right)}</span></li>)}
              </ul>
              <p className="lf-caption">{tl(g.extra.note)}</p>
            </section>
          ) : (
            <section className="lf-howto__extra" aria-labelledby="howto-extra">
              <h3 id="howto-extra">{tl(g.extra.title)}</h3>
              <ol className="lf-howto__shots" role="list" data-testid="shoot-shots">
                {g.extra.rows.map((r, i) => { const x = splitShot(tl(r)); return <li key={i}><b>{i + 1} · {x.title}</b>{x.desc ? <span>{x.desc}</span> : null}</li>; })}
              </ol>
            </section>
          )}
        </div>
        <section className="lf-howto__right" aria-labelledby="howto-tips">
          <h3 id="howto-tips">{tl(SHOOT_COMMON.checklist)}</h3>
          <ol className="lf-howto__tips" role="list" data-testid="shoot-tips">
            {g.tips.map((l, i) => <li key={i}>{tl(l)}</li>)}
          </ol>
        </section>
      </div>
    </Dialog>
  );
}

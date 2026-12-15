// 사진 템플릿 P3의 편집기 부분 (실물 창작자 · D18): Make it yours의 "Steps" 묶음(단계 목록 · 고른 단계 · 설명 · 부품 줄 · 번호 모양 · 시간 · Ending · 크레딧 바로가기) · 캐러셀 슬라이드 이동줄.
// 편집은 모두 껍데기의 edit 하나 (되돌리기 한 단계 · 자동 저장) — 규칙은 media-scene/photo-p3의 순수 함수. 숫자는 media-physical-p3-config (TBD)
import { ArrowLeft, ArrowRight, GripVertical, Info, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, IconButton, SegmentedControl, Textarea } from '@/ui';
import { P3_CONFIG } from '@api/lib/media-physical-p3-config';
import {
  addPhotoAssets, addSteps, resolveTemplateSlug, captionOver, carouselSlides, cleanCaption, moveItem, moveStep, partsChips, removeStep, setEnding, setNumberStyle, setStepCaption, setStepParts, setStepPhotos, setTimePerStep, sortedScenes, techniqueOf,
  type ProjectSnapshot, type StepNumberStyle,
} from '@api/lib/media-scene';
import { ShootTipsEntry } from '@/components/media/shoot/ShootEntries';
import { rich } from '@/components/DocPage';
import { ChoosePhotosDialog, useReorder, useRun } from './photo-parts';
import { useShellContext } from './useShell';
import '@/styles/media-physical-p3.css';

const C = P3_CONFIG;
/** 그 단계를 보여 주는 프레임 (글자가 다 나온 뒤 — 캐러셀 슬라이드의 프레임과 같은 시점) */
const stepFrame = (index: number) => (x: ProjectSnapshot): number | null => {
  const sc = techniqueOf(x)?.stepScenes[index]; return sc ? sc.startFrame + Math.min(sc.durationFrames - 1, Math.floor(sc.durationFrames * C.carousel.frameAt)) : null;
};
const urlOf = (files: Record<string, { url: string | null }>, id: string | null | undefined) => (id ? files[id]?.url ?? null : null);

/** 부품 칩 미리보기 (누르지 않는다): 그림에 나오는 앞의 4개는 채워서, 넘친 것은 점선으로 */
function ChipPreview({ raw }: { raw: string }) {
  const { t } = useShellContext();
  const { all, over } = partsChips(raw);
  if (!all.length) return null;
  return (
    <ul className="lf-p3-chips" aria-label={t('Parts used')} data-testid="p3-chips">
      {all.map((x, i) => <li key={i} className="lf-p3-chip" data-over={i >= C.parts.maxChips || undefined} data-testid="p3-chip">{Array.from(x).length > C.parts.maxChars ? `${Array.from(x).slice(0, C.parts.maxChars - 1).join('')}…` : x}</li>)}
      {over > 0 && <li className="lf-visually-hidden">{t('Only the first {max} parts appear in the picture. The rest are left out.', { max: C.parts.maxChips })}</li>}
    </ul>
  );
}

/** Steps 묶음 (B1 · B2 · BM1 · BM2): 데스크톱 오른쪽 360과 폰 시트가 같이 쓴다 */
export function StepsBody() {
  const sh = useShellContext(); const { t, s, files, play } = sh;
  const run = useRun(); const [sel, setSel] = useState(0); const [add, setAdd] = useState(false); const [choose, setChoose] = useState(false); const [say, setSay] = useState('');
  const tech = techniqueOf(s);
  const steps = tech?.steps ?? [];
  useEffect(() => { if (sel > steps.length - 1) setSel(Math.max(0, steps.length - 1)); }, [steps.length, sel]);
  const drop = (from: number, to: number) => { run((x) => moveStep(x, from, to), stepFrame(to)); setSel(to); setSay(t('Step {n} moved to place {to}', { n: from + 1, to: to + 1 })); };
  const ro = useReorder(steps.length, 'y', drop, (from, to) => setSay(t('Step {n} moved to place {to}', { n: from + 1, to: to + 1 })));
  if (!tech) return null;
  const full = steps.length >= C.steps.max; const room = C.steps.max - steps.length;
  const cur = steps[sel]; const shown = ro.over ? moveItem(steps.map((_, i) => i), ro.over.from, ro.over.to) : steps.map((_, i) => i);
  const over = cur ? captionOver(cur.caption) : 0; const chars = cur ? Array.from(cur.caption.trim()).length : 0;
  const parts = cur ? partsChips(cur.parts) : null;
  const total = tech.steps.length * tech.timeS + C.titleS + C.resultS;
  const linkOk = !!s.work.link;
  const NUMBER_NAME: Record<StepNumberStyle, string> = { step: t('Step {n}', { n: 1 }), plain: '1', of: '1 / 5' };
  return (
    <div className="lf-p1 lf-p3" data-testid="steps-body">
      <div className="lf-p1-head">
        <span className="lf-p1-acts--howto">
          <span className="lf-mi-label" data-testid="steps-count">{t('Steps · {n} of {max}', { n: steps.length, max: C.steps.max })}</span>
          <ShootTipsEntry slug={resolveTemplateSlug(s.templateSlug)} variant="head" />
        </span>
        <span className="lf-p1-acts">
        <Button size="md" variant="ghost" onClick={() => setChoose(true)} data-testid="steps-choose">{t('Choose photos')}</Button>
        <Button size="md" variant="secondary" leadingIcon={<Plus size={16} />} disabled={full} aria-describedby={full ? 'p3-full' : undefined} onClick={() => setAdd(true)} data-testid="steps-add">{t('Add step')}</Button>
        </span>
      </div>
      <ShootTipsEntry slug={resolveTemplateSlug(s.templateSlug)} variant="row" />
      {full && <p className="lf-caption" id="p3-full" data-testid="steps-full">{t('{max} steps is the most. Remove one to add another.', { max: C.steps.max })}</p>}
      <ol className="lf-p3-rows" aria-label={t('Steps')} data-testid="steps-list">
        {shown.map((idx, pos) => {
          const st = steps[idx]!; const pc = partsChips(st.parts);
          return (
            <li key={st.id} className="lf-p3-row" data-lifted={ro.over && idx === ro.over.from ? '' : undefined} data-sel={idx === sel || undefined} data-testid="step-row">
              <button type="button" className="lf-p1-row__grip lf-p3-grip" aria-label={t('Drag to reorder')} data-testid="step-grip" {...ro.props(idx, pos)}><GripVertical size={16} aria-hidden /></button>
              <button type="button" className="lf-p3-pick" aria-pressed={idx === sel} aria-label={t('Step {n}', { n: idx + 1 })} data-testid="step-pick" onClick={() => { setSel(idx); const f = stepFrame(idx)(s); if (f !== null) play.seek(f); }}>
                <span className="lf-p3-thumb" aria-hidden>{urlOf(files, st.photo) ? <img src={urlOf(files, st.photo)!} alt="" draggable={false} /> : null}<span className="lf-p3-num">{idx + 1}</span></span>
                <span className="lf-stack" style={{ gap: 0, minWidth: 0 }}>
                  <b className="lf-clamp1" data-empty={!st.caption.trim() || undefined}>{st.caption.trim() || t('Add a caption')}</b>
                  <span className="lf-caption lf-clamp1">{pc.all.length ? pc.all.join(', ') : t('No parts')}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <span className="lf-caption">{t('Drag a step to reorder it. The numbers follow the order.')}</span>
      <span className="lf-visually-hidden" role="status" aria-live="polite">{say}</span>

      {cur && (
        <section className="lf-p3-sel" aria-label={t('Step {n}', { n: sel + 1 })} data-testid="step-selected">
          <div className="lf-p1-sel">
            <b>{t('Step {n}', { n: sel + 1 })}</b>
            <span className="lf-p1-acts">
              <IconButton size="lg" variant="secondary" aria-label={t('Move earlier')} icon={<ArrowLeft size={16} />} disabled={sel <= 0} data-testid="step-earlier"
                onClick={() => { run((x) => moveStep(x, sel, sel - 1), stepFrame(sel - 1)); setSel(sel - 1); }} />
              <IconButton size="lg" variant="secondary" aria-label={t('Move later')} icon={<ArrowRight size={16} />} disabled={sel >= steps.length - 1} data-testid="step-later"
                onClick={() => { run((x) => moveStep(x, sel, sel + 1), stepFrame(sel + 1)); setSel(sel + 1); }} />
              <IconButton size="lg" variant="secondary" aria-label={t('Remove step')} icon={<Trash2 size={16} />} disabled={steps.length <= C.steps.min} data-testid="step-remove"
                onClick={() => run((x) => removeStep(x, sel), stepFrame(Math.min(sel, steps.length - 2)))} />
            </span>
          </div>

          <div className="lf-p1-sec">
            <span className="lf-p1-head"><label className="lf-mi-label" htmlFor="p3-caption">{t('Caption')}</label>
              <span className="lf-caption" data-over={over > 0 || undefined} data-testid="step-caption-count" aria-live="off">{t('{n} / {max}', { n: chars, max: C.caption.maxChars })}</span></span>
            <Textarea id="p3-caption" value={cur.caption} rows={3} placeholder={t('A short sentence for this step')} invalid={over > 0} aria-describedby={over > 0 ? 'p3-caption-over' : undefined} data-over={over > 0 || undefined} data-testid="step-caption"
              onChange={(e) => { const v = cleanCaption(e.currentTarget.value); run((x) => setStepCaption(x, sel, v), undefined, `step-caption:${cur.id}`); }}
              onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
            {over > 0 && <p className="lf-caption lf-p3-warn" id="p3-caption-over" role="status" data-testid="step-caption-over">{over === 1 ? t('1 character too many. The picture cuts the caption after two lines.') : t('{n} characters too many. The picture cuts the caption after two lines.', { n: over })}</p>}
          </div>

          <div className="lf-p1-sec">
            <span className="lf-p1-head"><label className="lf-mi-label" htmlFor="p3-parts">{t('Parts used')}</label>
              <span className="lf-caption" data-testid="step-parts-count">{t('{n} · up to {max}', { n: parts!.all.length, max: C.parts.maxChips })}</span></span>
            <input id="p3-parts" className="lf-p3-input" type="text" value={cur.parts} placeholder={t('2× 1×2 plate, 4× 1×1 round tile')} data-testid="step-parts" autoComplete="off"
              onChange={(e) => { const v = e.currentTarget.value; run((x) => setStepParts(x, sel, v), undefined, `step-parts:${cur.id}`); }} />
            <ChipPreview raw={cur.parts} />
            <span className="lf-caption">{t('Separate parts with commas, like 2× 1×2 plate.')}</span>
            {parts!.over > 0 && <p className="lf-caption lf-p3-warn" role="status" data-testid="step-parts-over">{t('Only the first {max} parts appear in the picture. The rest are left out.', { max: C.parts.maxChips })}</p>}
          </div>
        </section>
      )}

      <div className="lf-p1-sec">
        <span className="lf-mi-label" id="p3-numstyle">{t('Number style')}</span>
        <SegmentedControl<StepNumberStyle> aria-label={t('Number style')} size="md" fullWidth className="lf-p3-seg" value={tech.numberStyle}
          options={(['step', 'plain', 'of'] as const).map((k) => ({ value: k, label: NUMBER_NAME[k] }))}
          onValueChange={(v) => { if (v !== tech.numberStyle) run((x) => setNumberStyle(x, v), stepFrame(sel)); }} />
      </div>

      {!tech.carousel && (
        <div className="lf-p1-sec">
          <span className="lf-mi-label">{t('Time per step')}</span>
          <SegmentedControl<string> aria-label={t('Time per step')} size="md" fullWidth className="lf-p3-seg" value={String(tech.timeS)}
            options={C.time.options.map((n) => ({ value: String(n), label: t('{n} s', { n }) }))}
            onValueChange={(v) => { if (Number(v) !== tech.timeS) run((x) => setTimePerStep(x, Number(v)), stepFrame(sel)); }} />
          <span className="lf-caption" data-testid="steps-time-line">{t('{n} steps · {s} s each · {total} s in all', { n: steps.length, s: tech.timeS, total })}</span>
        </div>
      )}

      <div className="lf-p1-sec">
        <span className="lf-mi-label">{t.ctx('Ending', 'segment')}</span>
        <SegmentedControl<'free' | 'instructions'> aria-label={t.ctx('Ending', 'segment')} size="md" fullWidth className="lf-p3-seg" value={(tech.ending === 'custom' ? '' : tech.ending) as 'free'}
          options={[{ value: 'free', label: t('Free technique') }, { value: 'instructions', label: t('Full instructions'), disabled: !linkOk && tech.ending !== 'instructions' }]}
          onValueChange={(v) => { if (v !== tech.ending) run((x) => setEnding(x, v), (x) => { const r = techniqueOf(x)?.result; return r ? r.startFrame + Math.floor(r.durationFrames * C.carousel.frameAt) : null; }); }} />
        <span className="lf-caption" data-testid="steps-ending-line">{tech.ending === 'custom' ? t('Your own closing line is in Words. Pick an Ending to use it instead.')
          : tech.ending === 'instructions' ? (linkOk ? t('The last scene ends with a link to this work’s instructions.') : t('This work is private, so there is no link to show.')) : t('The last scene shows the title and the credit.')}</span>
        {!linkOk && tech.ending !== 'instructions' && <span className="lf-caption" data-testid="steps-ending-private"><Info size={14} aria-hidden /> {t('This work is private, so there is no link to show.')}</span>}
      </div>
      {choose && <ChoosePhotosDialog current={steps.flatMap((x) => (x.photo ? [x.photo] : []))} cap={C.steps.max} onClose={() => setChoose(false)} onDone={(ids, fresh) => run((x) => { const a = addPhotoAssets(x, fresh); return a.ok ? setStepPhotos(a.snapshot, ids.slice(0, C.steps.max)) : a; }, (x) => stepFrame(0)(x))} />}
      {add && <ChoosePhotosDialog onClose={() => setAdd(false)} current={[]} add={{ have: steps.length, room }} onDone={(ids, fresh) => {
        run((x) => { const a = addPhotoAssets(x, fresh); return a.ok ? addSteps(a.snapshot, ids.slice(0, room)) : a; }, (x) => { const n = techniqueOf(x)?.steps.length ?? 1; return stepFrame(n - 1)(x); });
        setSel(steps.length);
      }} />}
    </div>
  );
}

/**
 * Credit line의 시작 칩 ("Model by" · "Technique by"): 누르면 줄이 비었으면 그 틀("Model by Name")로 시작하고, 쓴 글이 있으면 " · "로 이어 붙인다.
 * 틀의 이름 자리("Name")는 글자 칸에서 선택된 채로 두어, 바로 쓰면 그 자리가 바뀐다. 틀은 언어마다 어순이 달라 키 하나("Model by {name}")로 둔다
 */
const CREDIT_STARTS = [['Model by', 'Model by {name}'], ['Technique by', 'Technique by {name}']] as const;
export function CreditStarts({ text, set }: { text: string; set: (v: string) => void }) {
  const { t } = useShellContext();
  const group = useRef<HTMLSpanElement>(null);
  const pending = useRef<{ from: number; to: number } | null>(null);
  // 값이 칸에 들어간 다음(다음 text 반영)에 이름 자리를 한 번만 고르고 비운다. 값이 다듬어져 달라져도 남지 않는다. 값이 안 바뀌어 반영이 없으면 잠시 뒤에 비운다
  useEffect(() => {
    const p = pending.current; if (!p) return;
    pending.current = null;
    const input = group.current?.closest('[data-testid="mi-credit"]')?.querySelector('input');
    if (input) { const end = input.value.length; input.focus(); input.setSelectionRange(Math.min(p.from, end), Math.min(p.to, end)); }
  }, [text]);
  const start = (tpl: string) => {
    const MARK = '\u0000'; const name = t('Name');
    const filled = t(tpl, { name: MARK }); const at = filled.indexOf(MARK);
    const prefix = text.trim() ? `${text.trim()} · ` : '';
    const mine = { from: prefix.length + at, to: prefix.length + at + name.length };
    pending.current = mine;
    set(`${prefix}${filled.replace(MARK, name)}`);
    window.setTimeout(() => { if (pending.current === mine) pending.current = null; }, 1000);
  };
  return (
    <span ref={group} className="lf-p3-starts" role="group" aria-label={t('Credit starts')} data-testid="mi-credit-starts">
      {CREDIT_STARTS.map(([label, tpl]) => (
        <button key={label} type="button" className="lf-p3-start" data-testid="mi-credit-start" onClick={() => start(tpl)}>{t(label)}</button>
      ))}
    </span>
  );
}

/** 캐러셀 미리보기 아래 줄 (A2): "Slide 3 of 7 · Step 2" + 이전 · 다음 슬라이드. 슬라이드 = 장면 (그 장면의 글자가 다 나온 프레임으로 간다) */
export function SlideNav() {
  const { t, s, play } = useShellContext();
  const { slides } = carouselSlides(s); const list = sortedScenes(s.scenes);
  const at = Math.max(0, list.findIndex((x) => play.frame >= x.startFrame && play.frame < x.startFrame + x.durationFrames));
  const go = (i: number) => { const sl = slides[Math.max(0, Math.min(slides.length - 1, i))]; if (sl) play.seek(sl.frame); };
  const name = list[at]?.name ?? '';
  const step = /^Step (\d+)$/.exec(name);
  return (
    <span className="lf-p3-slidenav" data-testid="slide-nav">
      <span className="lf-p3-slidenav__text">{rich(t('<0>Slide {n}</0> <1>of {total} · {name}</1>', { n: at + 1, total: slides.length, name: step ? t('Step {n}', { n: Number(step[1]) }) : t(name) }), [(x) => <b data-testid="slide-nav-label">{x}</b>, (x) => <span className="lf-caption">{x}</span>])}</span>
      <span className="lf-p1-acts">
        <IconButton size="lg" variant="secondary" aria-label={t('Previous slide')} icon={<ArrowLeft size={16} />} disabled={at <= 0} onClick={() => go(at - 1)} data-testid="slide-prev" />
        <IconButton size="lg" variant="secondary" aria-label={t('Next slide')} icon={<ArrowRight size={16} />} disabled={at >= slides.length - 1} onClick={() => go(at + 1)} data-testid="slide-next" />
      </span>
    </span>
  );
}

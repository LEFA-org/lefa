import { Download, ExternalLink, Info, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button, Checkbox, Dialog, Drawer, Input, NativeSelect, Radio, Tooltip } from 'ultima-ds';
import { createWantedFromProject } from '@/actions/parts';
import { checkPart, undoPart } from '@/actions/part-checks';
import { money, rateText, stamp } from '@/components/plan/format';
import { ActionButton } from '@/components/studio/ActionButton';
import { useRouter } from '@/lib/navigation';
import { useT, type T } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { Tag, useToast } from '@/ui';
import type { CheckReason } from '@api/lib/parts/check';
import type { CostEstimate, EditorLine, HistoryItem, PartsEditor } from '@api/lib/queries/part-checks';
import '@/styles/parts-check.css';

// 부품 확인 (S3 · PT02 · PT03 · PT04 · PT07)에서 같이 쓰는 조각: 이유 문구 · 확인 패널 · 내보내기 대화상자 · 어림값 패널

const PART_REASONS: CheckReason[] = ['no-number', 'renamed'];
/** 표 · 카드의 짧은 이유 (ID: 3648a or 3648b · Colour unsure …) */
export function reasonShort(t: T, reasons: CheckReason[], options: string[]): string {
  if (reasons.some((r) => PART_REASONS.includes(r))) return options.length > 1 ? t('ID: {a} or {b}', { a: options[0]!, b: options[1]! }) : t('ID unsure');
  if (reasons.includes('colour-unknown')) return t('Colour unsure');
  if (reasons.includes('colour-nomatch')) return t('No BrickLink colour');
  return reasons.includes('not-in-library') ? t('No BrickLink match') : '';
}
/** 확인 패널의 "Why it needs a check" */
const reasonLong = (t: T, r: CheckReason) => ({
  renamed: t('LDraw renamed this part, so its BrickLink number may have changed too. Your model file doesn’t say which one, so Lefa can’t be sure.'),
  'no-number': t('LDraw doesn’t give a BrickLink number for this part, so Lefa can’t be sure which one it is.'),
  'colour-unknown': t('The model doesn’t say which colour this part is — it takes the colour of wherever it’s placed.'),
  'colour-nomatch': t('This colour has no BrickLink match. Pick the BrickLink colour to buy.'),
  'not-in-library': t('This part isn’t in the LDraw library, so Lefa can’t find its BrickLink number. Enter it if you know it.'),
})[r];

/** "Fix in Litor" · "Open in Litor": Litor가 Lefa 작품 id로 열어 주는 딥링크가 아직 없다 — 자리만, 끈 채로 이유를 말한다 (docs/litor-api.md › Wishlist) */
export function LitorSoon({ label }: { label: string }) {
  const t = useT(); const ui = useRoot().litor;
  if (!ui) return null; // Litor를 내놓기 전까지는 숨긴다 (LITOR_UI_ENABLED)
  return (
    <Tooltip content={t('Coming with Litor')}>
      <button type="button" className="ult-button" data-variant="ghost" data-size="sm" aria-disabled="true" onClick={(e) => e.preventDefault()}>
        <span className="ult-button__icon" aria-hidden><ExternalLink size={14} /></span><span className="ult-button__label">{label}</span>
      </button>
    </Tooltip>
  );
}

function historyText(t: T, h: HistoryItem): { title: string; sub?: string } {
  if (h.kind === 'version') return { title: t(h.source === 'litor' ? 'Version {v} synced from Litor' : 'Version {v} uploaded', { v: h.version }), sub: t('Your earlier choices were kept for parts that are still in the model.') };
  const was = h.fromItem ? `${h.fromItem}${h.fromColour ? ` · ${h.fromColour}` : ''}` : null;
  if (h.kind === 'undo') return { title: t('You undid your choice for {name}', { name: h.name }), sub: was ? t('Was {was}.', { was }) : undefined };
  return { title: t('You chose {item} for {name}', { item: `${h.toItem}${h.toColour ? ` · ${h.toColour}` : ''}`, name: h.name }), sub: was ? t('Was {was}. Undo any time.', { was }) : undefined };
}
export function History({ items }: { items: HistoryItem[] }) {
  const t = useT();
  if (!items.length) return <p className="lf-caption">{t('No changes yet. Your choices show up here with the date.')}</p>;
  return (
    <ul className="lf-pc__history">
      {items.map((h, i) => { const x = historyText(t, h); return (
        <li key={i} data-kind={h.kind}><span className="lf-pc__dot" aria-hidden /><span className="lf-grow"><span>{x.title}</span>{x.sub && <span className="lf-caption">{x.sub}</span>}</span><time className="lf-caption" dateTime={h.at}>{t.date(h.at)}</time></li>
      ); })}
    </ul>
  );
}

const OTHER = '__other'; const LEAVE = '__leave';
/**
 * 부품 하나 확인 (PT02): 옆 패널. 어느 부품인지(카탈로그의 후보 · 직접 입력 · 그대로 두기)와 BrickLink 색을 고른다.
 * Drawer가 포커스를 가두고 Esc로 닫고 연 단추로 포커스를 돌려준다. 저장하면 다음 확인할 줄로
 */
export function CheckPanel({ projectId, line, position, colours, history, onClose, onNext }: {
  projectId: string; line: EditorLine | null; position: { at: number; of: number } | null; colours: PartsEditor['colours']; history: HistoryItem[]; onClose: () => void; onNext: () => void;
}) {
  const t = useT(); const { toast } = useToast(); const router = useRouter();
  const [busy, setBusy] = useState(false);
  // 처음 고른 것: 이미 고른 번호 → 가장 그럴듯한 후보 → 직접 입력. 다음 줄로 넘어가면 다시 처음부터
  const start = (l: EditorLine | null) => {
    const opt = l ? (l.status === 'checked' ? l.options.find((o) => o.item === l.item)?.item : l.options[0]?.item) : undefined;
    return { pick: opt ?? OTHER, typed: !opt && l?.status === 'checked' ? l.item ?? '' : '', colour: l?.blColor != null ? String(l.blColor) : '' };
  };
  const [s, setS] = useState(() => start(line));
  useEffect(() => setS(start(line)), [line?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const { pick, typed, colour } = s;
  const setPick = (p: string) => setS((x) => ({ ...x, pick: p })); const setTyped = (v: string) => setS((x) => ({ ...x, typed: v, pick: OTHER })); const setColour = (c: string) => setS((x) => ({ ...x, colour: c }));
  const item = pick === OTHER ? typed.trim() : pick === LEAVE ? '' : pick;
  if (!line) return null;
  const save = async () => {
    setBusy(true);
    const r = pick === LEAVE ? (line.status === 'checked' ? await undoPart(projectId, line.part, line.colorCode) : { ok: true }) : await checkPart(projectId, line.part, line.colorCode, item, Number(colour));
    setBusy(false);
    if (r?.error) { toast({ title: t(r.error), tone: 'danger' }); return; }
    if (r?.message) toast({ title: t(pick === LEAVE ? 'Left unconfirmed' : 'Saved — {item} is used in every export', { item }), tone: 'success' });
    router.refresh(); onNext();
  };
  const ready = pick === LEAVE || (!!item && !!colour);
  return (
    <Drawer open onOpenChange={(o) => { if (!o) onClose(); }} size="lg" title={t('Check a part')} closeLabel={t('Close')}
      description={position ? t('Needs a check {at} of {of}', { at: position.at, of: position.of }) : line.status === 'missing' ? t('Not found') : t('Checked by you')}
      footer={<div className="lf-pc__foot"><LitorSoon label={t('Fix in Litor')} /><span className="lf-grow" /><Button variant="secondary" onClick={onNext}>{t('Skip')}</Button>
        <Button variant="primary" loading={busy} disabled={!ready} onClick={save}>{pick === LEAVE ? t('Leave unconfirmed') : item ? t('Use {item}', { item }) : t('Use this part')}</Button></div>}>
      <div className="lf-stack" style={{ gap: 20 }}>
        <div className="lf-pc__part"><span className="lf-pc__swatch" style={{ background: line.rgb }} aria-hidden /><div><b>{line.name}</b><span className="lf-caption">{t('LDraw {part} · {colour} · {n} in the model', { part: line.part, colour: line.colour, n: t.num(line.qty) })}</span></div></div>
        {line.reasons.length > 0 && (
          <div className="lf-pc__why"><Info size={18} aria-hidden /><div><b>{t('Why it needs a check')}</b>{line.reasons.map((r) => <p key={r} className="lf-caption">{reasonLong(t, r)}</p>)}</div></div>
        )}
        <fieldset className="lf-pc__choices">
          <legend className="lf-h2">{t('Which part is it?')}</legend>
          {line.options.map((o) => (
            <label key={o.item} className="lf-pc__choice" data-on={pick === o.item || undefined}>
              <Radio name="pc-part" value={o.item} checked={pick === o.item} onChange={() => setPick(o.item)} aria-label={o.item} />
              <span><span className="lf-row" style={{ gap: 8 }}><b>{o.item}</b>{o.likely && <Tag color="info">{t('Most likely')}</Tag>}</span><span className="lf-caption">{o.name}</span></span>
            </label>
          ))}
          <label className="lf-pc__choice" data-on={pick === OTHER || undefined}>
            <Radio name="pc-part" value={OTHER} checked={pick === OTHER} onChange={() => setPick(OTHER)} aria-label={t('Another BrickLink ID')} />
            <span className="lf-grow"><b>{t('Another BrickLink ID')}</b><Input size="sm" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={t('BrickLink part number')} placeholder={t('e.g. 3648b')} maxLength={40} /></span>
          </label>
          {line.status !== 'matched' && (
            <label className="lf-pc__choice" data-on={pick === LEAVE || undefined}>
              <Radio name="pc-part" value={LEAVE} checked={pick === LEAVE} onChange={() => setPick(LEAVE)} aria-label={t('Leave it unconfirmed')} />
              <span><b>{t('Leave it unconfirmed')}</b><span className="lf-caption">{t('Visitors see it as unconfirmed and the export carries a note.')}</span></span>
            </label>
          )}
        </fieldset>
        <label className="lf-stack" style={{ gap: 8 }}>
          <span className="lf-h2">{t('Colour')}</span>
          <NativeSelect value={colour} onChange={(e) => setColour(e.target.value)} disabled={pick === LEAVE} aria-label={t('BrickLink colour')}>
            <option value="">{t('Choose a colour')}</option>
            {colours.map((c) => <option key={`${c.id}:${c.ldraw}`} value={c.id}>{t('{colour} · BrickLink {id}', { colour: c.name, id: c.id })}</option>)}
          </NativeSelect>
        </label>
        <p className="lf-caption">{t('Your choice is saved with the date, used in every export, and shown to visitors as “Checked by the creator”. It doesn’t change your model file.')}</p>
        <section className="lf-stack" style={{ gap: 10 }} aria-label={t('Changes to this list')}>
          <h3 className="lf-h2">{t('Changes to this list')}</h3>
          <History items={history.slice(0, 5)} />
        </section>
      </div>
    </Drawer>
  );
}

type What = 'all' | 'need' | 'split';
/**
 * 내보내기 (PT03): 형식(Wanted List XML · CSV) · 무엇을(전체 · 아직 필요한 것 · 사기 좋게 둘로) · 확인 안 된 줄을 넣을지.
 * 파일은 /api/projects/:id/missing?all=1 이 만든다 — 확인 안 된 줄에 메모, BrickLink에 없는 줄은 XML에서 빠진다. 값은 들어가지 않는다
 */
export function ExportDialog({ open, onClose, projectId, revisionId, title, version, lines, rare }: {
  open: boolean; onClose: () => void; projectId: string; revisionId: string; title: string; version: number; lines: EditorLine[]; /** 구하기 어려운 줄 키 (캐시된 시세) */ rare: Set<string>;
}) {
  const t = useT();
  const [format, setFormat] = useState<'bricklink' | 'bl-csv'>('bricklink'); const [what, setWhat] = useState<What>('all'); const [unconfirmed, setUnconfirmed] = useState(true);
  const checks = lines.filter((l) => l.status === 'check').length; const missing = lines.filter((l) => l.status === 'missing').length;
  const have = lines.filter((l) => l.need < l.qty).length;
  const shown = useMemo(() => lines.filter((l) => (unconfirmed || l.status !== 'check') && (format === 'bl-csv' || l.status !== 'missing')).map((l) => ({ ...l, qty: what === 'need' ? l.need : l.qty })).filter((l) => l.qty > 0), [lines, unconfirmed, format, what]);
  const pieces = (ls: typeof shown) => ls.reduce((n, l) => n + l.qty, 0);
  const href = (w: string) => `/api/projects/${projectId}/missing?all=1&format=${format}&rev=${revisionId}&what=${w}${unconfirmed ? '' : '&unconfirmed=0'}`;
  const ext = format === 'bricklink' ? 'XML' : 'CSV';
  const files = what === 'split' ? [[t('Common parts'), 'common', shown.filter((l) => !rare.has(l.key))], [t('Hard to find'), 'rare', shown.filter((l) => rare.has(l.key))]] as const : [[t('Download {ext}', { ext }), what, shown]] as const;
  const total = shown;
  const card = (on: boolean, input: ReactNode, head: ReactNode, sub: ReactNode, disabled = false) => (
    <label className="lf-pc__choice" data-on={on || undefined} data-disabled={disabled || undefined}>{input}<span><b className="lf-row" style={{ gap: 8 }}>{head}</b><span className="lf-caption">{sub}</span></span></label>
  );
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="md" title={t('Export parts list')} description={t('{title} · version {v}', { title, v: version })} closeLabel={t('Close')}
      footer={<div className="lf-pc__foot"><span className="lf-caption">{t('{lines} lines · {pieces}', { lines: t.num(total.length), pieces: t.plural(pieces(total), 'piece') })}</span><span className="lf-grow" />
        <Button variant="ghost" onClick={onClose}>{t('Cancel')}</Button>
        {files.map(([label, w, ls]) => (
          <a key={w} className="ult-button" data-variant="primary" data-size="md" href={href(w)} download aria-disabled={ls.length === 0 || undefined} onClick={(e) => { if (!ls.length) e.preventDefault(); }}>
            <span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{what === 'split' ? `${label} · ${ext}` : label}</span>
          </a>
        ))}</div>}>
      <div className="lf-stack" style={{ gap: 16 }}>
        <fieldset className="lf-pc__choices lf-pc__choices--two"><legend className="lf-h2">{t('Format')}</legend>
          {card(format === 'bricklink', <Radio name="ex-format" checked={format === 'bricklink'} onChange={() => setFormat('bricklink')} aria-label={t('Wanted List (XML)')} />, t('Wanted List (XML)'), t('Upload it in BrickLink › Wanted.'))}
          {card(format === 'bl-csv', <Radio name="ex-format" checked={format === 'bl-csv'} onChange={() => setFormat('bl-csv')} aria-label="CSV" />, 'CSV', t('For a spreadsheet or another store.'))}
        </fieldset>
        <fieldset className="lf-pc__choices"><legend className="lf-h2">{t('What to put in it')}</legend>
          {card(what === 'all', <Radio name="ex-what" checked={what === 'all'} onChange={() => setWhat('all')} aria-label={t('The whole model')} />, t('The whole model'), t('{lines} lines · {pieces}', { lines: t.num(lines.length), pieces: t.plural(lines.reduce((n, l) => n + l.qty, 0), 'piece') }))}
          {card(what === 'need', <Radio name="ex-what" checked={what === 'need'} onChange={() => setWhat('need')} aria-label={t('Only what I still need')} />, t('Only what I still need'),
            have ? t('Leaves out the {n} lines you already have in My parts. Your full list stays as it is.', { n: t.num(have) }) : t('Nothing in My parts matches yet, so this is the whole model.'))}
          {card(what === 'split', <Radio name="ex-what" checked={what === 'split'} disabled={!rare.size} onChange={() => setWhat('split')} aria-label={t('Split for buying')} />, <>{t('Split for buying')}<Tag color="neutral">{t('2 files')}</Tag></>,
            rare.size ? t('Two files: the common parts, and the {n} hard-to-find lines with few sellers — so you can buy those first.', { n: t.num(rare.size) }) : t('Needs prices: Lefa hasn’t seen any line with few sellers yet.'), !rare.size)}
        </fieldset>
        {checks > 0 && <Checkbox checked={unconfirmed} onChange={(e) => setUnconfirmed(e.target.checked)} label={t('Include the {n} unconfirmed lines, with a note on each', { n: t.num(checks) })} />}
        <p className="lf-caption">
          {missing > 0 && `${format === 'bricklink' ? t('{n} parts aren’t in BrickLink’s catalogue, so they’re left out and listed at the end of the file.', { n: t.num(missing) }) : t('{n} parts aren’t in BrickLink’s catalogue; they’re in the file marked Not found.', { n: t.num(missing) })} `}
          {t('The file has part and colour numbers only — no prices.')}
        </p>
      </div>
    </Dialog>
  );
}

/** 어림값 한 줄: USD, 한국어 화면이면 원화 어림을 곁들인다 (구매 계획과 같은 ECB 환율) */
export function usd(t: T, e: CostEstimate): { main: string; krw: string | null } {
  const main = e.total === null ? '—' : money(e.total, 'USD', t.locale);
  return { main, krw: t.locale === 'ko' && e.total !== null && e.krw ? money(e.total * e.krw.rate, 'KRW', t.locale) : null };
}
const timeText = (t: T, e: CostEstimate) => e.newest ? (e.oldest && e.oldest.slice(0, 10) !== e.newest.slice(0, 10) ? `${stamp(t, e.oldest)} – ${stamp(t, e.newest)}` : stamp(t, e.newest)) : null;
const sourceText = (t: T, e: CostEstimate) => (e.source === 'fake' ? t('Sample prices for testing') : t('BrickLink’s current stock'));

/** 어림값 요약 (PT01 오른쪽 · PT06 시세 없음 · PT07 아래): 출처와 시각을 함께 */
export function EstimateSummary({ e, onMore }: { e: CostEstimate; onMore?: () => void }) {
  const t = useT(); const v = usd(t, e); const at = timeText(t, e);
  if (!e.source) return <p className="lf-caption">{t('Prices aren’t connected yet, so there are no estimates. The parts list and exports still work.')}</p>;
  return (
    <div className="lf-stack" style={{ gap: 10 }}>
      {e.total === null ? <p className="lf-caption">{t('Lefa hasn’t looked up prices for these parts yet. A buying plan looks them up.')}</p> : <>
        <b className="lf-pc__about">{t('About {amount}', { amount: v.main })}</b>
        {v.krw && <span className="lf-caption">{t('≈ {amount} at today’s rate', { amount: v.krw })}</span>}
        <span className="lf-caption">{t('Priced {n} of {of} lines', { n: t.num(e.priced), of: t.num(e.lines) })}{e.lines - e.priced > 0 ? ` · ${t('{n} have no price and aren’t counted as 0.', { n: t.num(e.lines - e.priced) })}` : ''}</span>
        <dl className="lf-pc__facts">
          {at && <><dt>{t('Prices as of')}</dt><dd>{at}</dd></>}
          <dt>{t('Source')}</dt><dd>{sourceText(t, e)}</dd>
          <dt>{t('Not included')}</dt><dd>{t('Shipping, fees, taxes')}</dd>
        </dl>
      </>}
      {onMore && <button type="button" className="lf-pc__more" onClick={onMore}><Info size={14} aria-hidden />{t('What it’s based on')}</button>}
    </div>
  );
}

/** 어림값 자세히 (PT04): 통화 · 시각 · 넣은 것 · 세지 않은 것 · 넣지 않은 것 · 구하기 어려운 줄. 견적이 아니다 — 판매자마다 값이 다르다 */
export function EstimatePanel({ open, onClose, e, projectId, revisionId, signedIn }: { open: boolean; onClose: () => void; e: CostEstimate; projectId: string; revisionId: string; signedIn: boolean }) {
  const t = useT(); const v = usd(t, e); const at = timeText(t, e);
  return (
    <Drawer open={open} onOpenChange={(o) => { if (!o) onClose(); }} size="lg" title={t('Estimated cost')} description={t('What the number is based on')} closeLabel={t('Close')}
      footer={<div className="lf-pc__foot">{signedIn && e.total !== null && <ActionButton action={createWantedFromProject.bind(null, projectId, revisionId, 'plan')} variant="primary" size="md" icon={<Sparkles size={16} />}>{t('Make a buying plan')}</ActionButton>}<Button variant="ghost" onClick={onClose}>{t('Close')}</Button></div>}>
      {!e.source ? <p className="lf-caption">{t('Prices aren’t connected yet, so there are no estimates. The parts list and exports still work.')}</p> : (
        <div className="lf-stack" style={{ gap: 20 }}>
          <div className="lf-pc__big">
            <span className="lf-row" style={{ gap: 10 }}><b className="lf-pc__about">{e.total === null ? t('No prices yet') : t('About {amount}', { amount: v.main })}</b><Tag color="warning">{t('Estimate')}</Tag></span>
            {v.krw && <span>{t('≈ {amount}', { amount: v.krw })}</span>}
            <span className="lf-caption">{t('Not a quote from a seller. Each seller sets their own price.')}</span>
          </div>
          <dl className="lf-pc__table">
            <dt>{t('Currency')}</dt><dd>{v.krw && e.krw ? <>{t('USD, as BrickLink gives it. The won amount is only a guide:')} {rateText(t, 'KRW', e.krw)}</> : t('USD, as BrickLink gives it — no conversion')}</dd>
            {at && <><dt>{t('Prices as of')}</dt><dd>{at} · {sourceText(t, e)}</dd></>}
            <dt>{t('Included')}</dt><dd>{t('Parts only: {n} lines at the average price of the current listings.', { n: t.num(e.priced) })}</dd>
            {e.lines - e.priced > 0 && <><dt>{t('Not counted')}</dt><dd>{t('{n} lines have no price right now. They’re left out of the total, not counted as 0.', { n: t.num(e.lines - e.priced) })}</dd></>}
            <dt>{t('Not included')}</dt><dd>{t('Shipping, seller minimum orders, payment fees and import taxes — Lefa has no data on them.')}</dd>
          </dl>
          {e.hard.length > 0 && (
            <section className="lf-stack" style={{ gap: 10 }} aria-label={t('Hard to find')}>
              <h3 className="lf-h2">{t('Hard to find · {n}', { n: t.plural(e.hard.length, 'line') })}</h3>
              <ul className="lf-pc__hard">{e.hard.map((h) => (
                <li key={`${h.part}:${h.color}`}><span className="lf-grow"><span>{h.name}</span><span className="lf-caption">{h.part} · {h.colorName}</span></span>
                  <span className="lf-caption">{h.lots ? t('{lots} sellers have {qty}', { lots: t.num(h.lots), qty: t.num(h.supply ?? 0) }) : t('No seller right now')}</span></li>
              ))}</ul>
            </section>
          )}
          <p className="lf-caption">{t('Prices are looked up within BrickLink’s daily limits, so a few can be a day old. Lefa shows the oldest and newest time it used.')}</p>
        </div>
      )}
    </Drawer>
  );
}

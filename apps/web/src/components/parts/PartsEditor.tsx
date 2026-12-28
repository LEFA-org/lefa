import { Box, ChevronDown, CircleAlert, CircleX, Download, ExternalLink, LoaderCircle, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { Fragment, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Button, Chip, NativeSelect, Progress } from 'ultima-ds';
import { checkPart, dismissRefusedSync, undoPart } from '@/actions/part-checks';
import { cancelUpload, makeCurrent, retryRevision } from '@/actions/studio';
import { CheckPanel, EstimatePanel, ExportDialog, History, LitorSoon, missingText, reasonLong } from '@/components/parts/PartChecks';
import { BulkAsk, LinePlan } from '@/components/parts/LinePlan';
import { PriceMenu, type BulkAsk as BulkAskState } from '@/components/parts/PriceMenu';
import { PriceSummary } from '@/components/parts/PriceSummary';
import { StatusNote } from '@/components/parts/StatusNote';
import { lineStatuses, statusText, type LineFacts, type StatusKind } from '@/components/parts/studio-parts-status';
import { fxOf, priceText, unitText, type Fx } from '@/components/parts/PartsPrice';
import Link from '@/components/Link';
import { ActionButton } from '@/components/studio/ActionButton';
import { overall } from '@/components/studio/Bits';
import { useT, type T } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import type { CheckReason } from '@api/lib/parts/check';
import type { EditorLine, PartsEditor as Data, VersionState } from '@api/lib/queries/part-checks';
import type { ProjectRefusedSync } from '@api/lib/refused-syncs';
import '@/styles/parts-check.css';
import '@/styles/parts-table.css';

// Studio › Work › Parts (D3 · D38 S1): 가격 요약 한 장(PriceSummary) → 확인할 항목 한 줄 → 칩 + 정렬 → 표(부품 · 색상 · 필요 수량 · 단가 · 소계 · 상태), 줄 펼침, 폰 카드.
// 줄마다 확인 · 바꾸기 · 되돌리기(PT02), 내보내기(PT03) · 어림값 자세히(PT04), Litor에서 온 버전 상태와 목록을 못 만들 때. 고른 것은 작품에 붙어 새 버전에도 그대로 쓰인다

type Filter = 'all' | 'check' | 'picked' | 'unpriced';
type Sort = 'open' | 'subtotal' | 'qty' | 'hard';
const PAGE = 200;
const HARD: Record<string, number> = { unavailable: 0, rare: 1, scarce: 2 };
/** 번호 · 색을 확인해야 하는 줄: 확인할 줄 + BrickLink에서 못 찾은 줄 */
const unresolved = (l: EditorLine) => l.status === 'check' || l.status === 'missing';
const bySubtotal = (a: EditorLine, b: EditorLine) => (b.price.subtotal ?? -1) - (a.price.subtotal ?? -1) || b.qty - a.qty || a.name.localeCompare(b.name); // 값이 없는 줄은 아래에
/** 기본은 미해결 먼저, 그다음 소계 큰 순 (D38) */
export const sortLines = (lines: EditorLine[], sort: Sort) => [...lines].sort((a, b) => {
  if (sort === 'qty') return b.qty - a.qty || bySubtotal(a, b);
  if (sort === 'hard') return (HARD[a.price.hard ?? ''] ?? 9) - (HARD[b.price.hard ?? ''] ?? 9) || bySubtotal(a, b);
  if (sort === 'subtotal') return bySubtotal(a, b);
  return Number(!unresolved(a)) - Number(!unresolved(b)) || bySubtotal(a, b);
});
export const matchFilter = (l: EditorLine, f: Filter) => f === 'all' || (f === 'check' ? unresolved(l) : f === 'picked' ? l.picked : l.price.state !== 'priced');

/** 표 · 카드의 짧은 확인 이유: 번호를 확인할 때와 색을 확인할 때 */
const NUMBER_REASONS: CheckReason[] = ['no-number', 'renamed', 'not-in-library'];
const checkLabel = (t: T, l: EditorLine) => (l.reasons.some((r) => NUMBER_REASONS.includes(r)) ? t('Check number') : t('Check colour'));
const condName = (t: T, c: 'new' | 'used') => (c === 'used' ? t('New and used') : t.ctx('New', 'condition')); // 저장값 'used' = 새것과 중고 포함

/** 줄의 상태 한 칸 (표 맨 끝 열 · 카드): 확인할 것 → 공통 상태 → 일부 확인 → 개별 설정 → 그냥 새것/중고. 색만으로 전하지 않도록 아이콘 + 글자 */
function LineStatus({ l, building }: { l: EditorLine; building: boolean }) {
  const t = useT(); const p = l.price;
  if (building && p.state === 'unknown') return <span className="lf-tb__wait"><LoaderCircle size={14} aria-hidden className="lf-ps__spin" />{t.ctx('Checking…', 'price')}</span>;
  const chip = (tone: 'warning' | 'danger' | 'info', icon: ReactNode, label: string, id?: string) => <span className="lf-tb__chip" data-tone={tone} data-testid={id}>{icon}{label}</span>;
  if (l.status === 'check') return chip('warning', <CircleAlert size={14} aria-hidden />, checkLabel(t, l));
  if (l.status === 'missing') return chip('danger', <CircleX size={14} aria-hidden />, t('Not found'));
  const facts: LineFacts = { state: p.state, cond: p.cond, short: p.short, missing: p.missing, referenceMin: p.referenceMin };
  const kind = lineStatuses(facts)[0];
  if (kind) return chip('warning', <CircleAlert size={14} aria-hidden />, statusText(t, kind).label, `mark-${kind}`);
  if (p.state === 'partial') return chip('warning', <CircleAlert size={14} aria-hidden />, t('Partly confirmed'), 'mark-partial');
  if (l.picked) return chip('info', <SlidersHorizontal size={14} aria-hidden />, t('{cond} · own choice', { cond: condName(t, l.cond) }), 'mark-cond');
  return <span className="lf-tb__cond">{condName(t, l.cond)}</span>;
}

/** 줄을 펼치면(표와 폰 카드가 같이 쓴다): 원본 번호 · BrickLink에서 맞춘 부품(맞아요 · 고치기) → 이 줄만 비교(새것 · 중고) → 안내 */
function LineDetail({ l, scope, projectId, onOpen, fx, onRecalc }: { l: EditorLine; /** 표 · 폰 카드가 함께 DOM에 있어 id가 겹치지 않게 */ scope: 'table' | 'card'; projectId: string; onOpen: (key: string) => void; fx: Fx; onRecalc: () => void }) {
  const t = useT(); const p = l.price;
  const reason = unresolved(l) ? l.reasons.slice(0, 1).map((r) => reasonLong(t, r)).join(' ') : '';
  const was = l.status === 'checked' ? [l.decidedAt && t.date(l.decidedAt), l.was?.item && l.was.item !== l.item ? t('was {item}', { item: l.was.item }) : l.was?.colour ? t('was {colour}', { colour: l.was.colour }) : null].filter(Boolean).join(' · ') : '';
  const priceNote = p.hard ? (p.lots ? t('Hard to find: {lots} sellers have {qty}', { lots: t.num(p.lots), qty: t.num(p.supply ?? 0) }) : t('Hard to find: no seller right now'))
    : p.state === 'nostock' ? t('No seller right now') : p.state === 'unknown' && p.missing.not_looked_up > 0 && (l.status === 'matched' || l.status === 'checked') ? t('Not priced yet. Calculate the prices to see it.') : '';
  // 일부만 확인했거나 단가별 수량을 못 본 줄: 확인한 수와 이유를 말한다 (평균으로 대신 채우지 않는다)
  const gap = p.state === 'partial' || (p.unpricedQty > 0 && p.state !== 'nostock') ? [p.state === 'partial' && t('Prices confirmed: {n}/{m} pieces', { n: t.num(p.pricedQty), m: t.num(l.qty) }), missingText(t, p.missing)].filter(Boolean).join(', ') : '';
  const notes = [reason, was, priceNote, gap].filter(Boolean);
  const guess = l.status === 'check' && !!l.item && l.blColor !== null;
  return (
    <div className="lf-pp__opened" id={`pp-${scope}-${l.key}`}>
      <div className="lf-tb__map">
        <dl className="lf-tb__facts">
          <div><dt>{t('Original number')}</dt><dd><b>{l.part}</b></dd></div>
          <div><dt>{t('Matched on BrickLink')}</dt>
            <dd><b>{l.item && l.status !== 'missing' ? `${l.item} · ${l.blColorName ?? l.colour}` : t('Not found')}</b>
              {l.status === 'matched' && <span className="lf-tb__tag">{t('Linked automatically')}</span>}
              {l.status === 'check' && l.item && <span className="lf-tb__tag">{t('Most likely')}</span>}
              {l.status === 'checked' && <span className="lf-tb__tag">{t('Checked by you')}</span>}</dd></div>
        </dl>
        <div className="lf-tb__acts">
          {guess && <ActionButton variant="secondary" size="md" action={checkPart.bind(null, projectId, l.part, l.colorCode, l.item!, l.blColor!)}>{t('That’s right')}</ActionButton>}
          <Button size="md" variant={l.status === 'missing' ? 'secondary' : 'ghost'} onClick={() => onOpen(l.key)} aria-label={t('Change {name}', { name: l.name })}>{t.ctx('Change', 'fix')}</Button>
          {l.status === 'checked' && <UndoButton projectId={projectId} l={l} />}
        </div>
      </div>
      {l.status !== 'missing' && <LinePlan l={l} projectId={projectId} fx={fx} onChange={() => onOpen(l.key)} />}
      {p.missing.detail_unconfirmed > 0 && <div className="lf-tb__status"><StatusNote kind="nodetail" compact facts={{ reference: p.referenceMin !== null ? unitText(t, p.referenceMin, fx) : null }} onAction={p.detailRetryable ? onRecalc : undefined} /></div>}
      {notes.length > 0 && <p className="lf-tb__notes">{notes.map((x, i) => <span key={i} className="lf-caption">{x}</span>)}</p>}
    </div>
  );
}
function UndoButton({ projectId, l }: { projectId: string; l: { part: string; colorCode?: number; key: string; name: string } }) {
  const t = useT(); const color = l.colorCode ?? Number(l.key.slice(l.key.lastIndexOf(':') + 1));
  return <ActionButton variant="ghost" size="md" action={undoPart.bind(null, projectId, l.part, color)}>{t('Undo')}</ActionButton>;
}

/** PT05: Litor(또는 웹)에서 온 새 버전 · 읽는 중 · 실패 — 지금 목록 위에 */
function VersionCards({ v, projectId }: { v: VersionState; projectId: string }) {
  const t = useT(); const ui = useRoot().litor; const n = v.newer; if (!n) return null;
  const litor = n.source === 'litor' && ui;
  if (n.status === 'ready' && v.current) return (
    <section className="lf-panel lf-stack lf-pc__card" aria-label={t('A new version arrived')}>
      <Alert tone="info" title={t(litor ? 'Version {v} arrived from Litor' : 'Version {v} is ready', { v: n.number })}>{t('It’s private until you make it current. The parts list and your work page still show version {v}.', { v: v.current.number })}</Alert>
      {n.diff && <dl className="lf-pc__diff">
        <div><dt>{t('Lines added')}</dt><dd data-tone="success">+{t.num(n.diff.added)}</dd></div>
        <div><dt>{t('Lines removed')}</dt><dd data-tone="danger">−{t.num(n.diff.removed)}</dd></div>
        <div><dt>{t('Need a check')}</dt><dd data-tone="warning">{t.num(n.diff.check)}</dd></div>
        <div><dt>{t('Your choices kept')}</dt><dd>{t('{n} of {of}', { n: t.num(n.diff.kept), of: t.num(n.diff.keptOf) })}</dd></div>
      </dl>}
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
        <ActionButton variant="primary" action={makeCurrent.bind(null, n.id)}>{t('Make version {v} current', { v: n.number })}</ActionButton>
        <Link href={`/studio/projects/${projectId}/versions/compare?a=${v.current.number}&b=${n.number}`} className="ult-button" data-variant="secondary" data-size="sm"><span className="ult-button__label">{t('Compare parts')}</span></Link>
      </div>
    </section>
  );
  if (n.status === 'failed') return (
    <section className="lf-panel lf-stack lf-pc__card" aria-label={t('It couldn’t be read')}>
      <Alert tone="danger" title={t('Version {v} couldn’t be read', { v: n.number })}>
        {t('Step: {step} — “{message}”.', { step: n.failure?.step ?? '—', message: n.failure ? t(n.failure.message) : '' })} {v.current ? t('Nothing changed: version {v} is still current.', { v: v.current.number }) : ''}
      </Alert>
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}><ActionButton icon={<RefreshCw size={14} />} action={retryRevision.bind(null, n.id)}>{t('Try again')}</ActionButton>{litor && <LitorSoon label={t('Fix in Litor')} />}</div>
      {litor && <p className="lf-caption">{t('Fix in Litor will open this work in Litor on your computer, using its Lefa work ID.')}</p>}
    </section>
  );
  const conv = { status: n.status, progress: n.progress ? { ...n.progress, at: '' } : null, createdAt: new Date().toISOString() } as Parameters<typeof overall>[0];
  return (
    <section className="lf-panel lf-stack lf-pc__card" aria-label={t('Reading the model')}>
      <h2 className="lf-h2">{t('Reading the model')}</h2>
      <div className="lf-row lf-row--between"><span>{t('Reading parts from version {v}…', { v: n.number })}</span><span className="lf-caption">{overall(conv)}%</span></div>
      <Progress value={overall(conv)} label={t('Reading the model')} />
      <div className="lf-row" style={{ gap: 12 }}><ActionButton variant="ghost" action={cancelUpload.bind(null, n.id)}>{t('Cancel')}</ActionButton><span className="lf-caption">{t('You can leave this page — it keeps going.')}</span></div>
    </section>
  );
}

/** PT05 "Someone was ahead": Litor가 오래된 버전에서 보낸 Sync가 거절됐다 — 다음 Sync가 받아들여지거나 닫으면 사라진다 (lib/refused-syncs) */
function RefusedSync({ r, projectId }: { r: ProjectRefusedSync; projectId: string }) {
  const t = useT();
  return (
    <section className="lf-panel lf-stack lf-pc__card" aria-label={t('Someone was ahead')}>
      <Alert tone="warning" title={t('Litor sent changes made from version {v}', { v: r.base })}>{t('Version {v} is newer, so nothing was replaced. In Litor, sync again to get version {v} first, or send yours as a new version.', { v: r.latest })}</Alert>
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
        <LitorSoon label={t('Open in Litor')} />
        <ActionButton variant="ghost" action={dismissRefusedSync.bind(null, projectId)}>{t('Dismiss')}</ActionButton>
        <span className="lf-caption">{t('From {device} · {date}', { device: r.device, date: t.date(r.at, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) })}</span>
      </div>
    </section>
  );
}

/** 표가 없는 상태 (PT06): 모델 없음 · 처음 읽는 중 · 목록을 못 만듦 */
function NoList({ v, onShowcase }: { v: VersionState | null; onShowcase: () => void }) {
  const t = useT();
  if (!v) return (
    <div className="lf-panel lf-se__empty" role="region" aria-label={t('No parts list yet')}><span className="lf-fw__icon" aria-hidden><Box size={18} /></span><b>{t('No parts list yet')}</b>
      <span className="lf-caption">{t('Upload a 3D model in Showcase and Lefa reads its parts.')}</span><Button size="sm" variant="secondary" onClick={onShowcase}>{t('Go to Showcase')}</Button></div>
  );
  if (v.current) return (
    <section className="lf-panel lf-stack lf-pc__card" aria-label={t('Couldn’t read the parts')}>
      <Alert tone="danger" title={t('The parts list couldn’t be made')}>{t('The model shows fine, but its parts couldn’t be read. Try again, or upload the file again.')}</Alert>
      <div><ActionButton icon={<RefreshCw size={14} />} action={retryRevision.bind(null, v.current.id)}>{t('Try again')}</ActionButton></div>
    </section>
  );
  if (v.newer && v.newer.status !== 'failed') return (
    <section className="lf-panel lf-stack lf-pc__card" aria-label={t('Reading the parts')}>
      <h2 className="lf-h2">{t('Reading the parts')}</h2>
      <span className="lf-caption">{t('Matching the parts to BrickLink…')}</span>
      <div className="lf-pc__skeleton" aria-hidden><span /><span /><span /></div>
    </section>
  );
  return null;
}

export function PartsEditor({ projectId, title, parts, version, refused, prices, hidden, who, onShowcase }: {
  projectId: string; title: string; parts: Data | null; version: VersionState | null; prices: boolean;
  /** Litor의 마지막 거절된 Sync (오래된 base) */ refused: ProjectRefusedSync | null;
  /** 방문자에게 부품 목록이 보이지 않는다 (Publish › Rights) */ hidden: boolean;
  /** Who can see the parts list (저장 막대 폼의 칸) */ who: ReactNode; onShowcase: () => void;
}) {
  const t = useT();
  const [filter, setFilter] = useState<Filter>('all'); const [all, setAll] = useState(false); const [picked, setPicked] = useState<Sort | null>(null);
  const [open, setOpen] = useState<string | null>(null); const [exporting, setExporting] = useState(false); const [estimating, setEstimating] = useState(false);
  const [more, setMore] = useState<string | null>(null); const [changes, setChanges] = useState(false);
  const [bulk, setBulk] = useState<BulkAskState | null>(null); const [lookupNote, setLookupNote] = useState<string | null>(null); // 전체 상태를 바꾼 뒤 "전부 바꾸기"를 묻는 줄 · 중고 시세를 못 물었다는 안내 (D37)
  const [building, setBuilding] = useState(false); // 가격을 계산하는 중: 아직 값이 없는 줄은 자리 표시를 그린다
  const recalc = useRef<() => void>(() => {});
  const lines = parts?.lines ?? [];
  const c = parts?.counts; const e = parts?.estimate;
  const fx = parts ? fxOf(t, parts.estimate) : null;
  const sort: Sort = picked ?? 'open'; // 미해결 먼저, 그다음 소계 큰 순
  const shown = useMemo(() => sortLines(lines.filter((l) => matchFilter(l, filter)), sort), [lines, filter, sort]);
  const rows = all ? shown : shown.slice(0, PAGE);
  const checks = lines.filter((l) => l.status === 'check');
  const todo = lines.filter(unresolved); const unpriced = e && e.total !== null ? lines.filter((l) => l.price.state !== 'priced').length : 0; const pickedN = lines.filter((l) => l.picked).length;
  // 확인 패널: 연 줄 · "몇 번째 중 몇 번째"는 확인이 필요한 줄 안에서
  const current = lines.find((l) => l.key === open) ?? null; const idx = checks.findIndex((l) => l.key === open);
  // 다음: 확인할 줄에서 열었으면 다음 확인할 줄로, 다른 줄(못 찾음 · 고른 줄)에서 열었으면 닫는다
  const next = () => setOpen(idx >= 0 ? checks[idx + 1]?.key ?? null : null);
  const rare = useMemo(() => new Set(parts?.estimate.hard.map((h) => `${h.part}:${h.color}`) ?? []), [parts]);
  const ui = useRoot().litor; const litor = version?.source === 'litor' && ui;
  const from = parts && version ? t(litor ? 'Version {v} · synced {date} · {pieces} · {unique}' : 'Version {v} · uploaded {date} · {pieces} · {unique}', { v: parts.number, date: t.date(parts.readAt), pieces: t.plural(parts.pieces, 'piece'), unique: t('{n} kinds', { n: t.num(parts.unique) }) }) : null;
  const chips: [Filter, string, number][] = parts ? [['all', t('All'), lines.length], ['check', t('Needs a check'), todo.length], ['picked', t('Own choice'), pickedN], ...(unpriced ? [['unpriced', t('Unconfirmed'), unpriced] as [Filter, string, number]] : [])] : [];
  const toggle = (key: string) => setMore((k) => (k === key ? null : key));
  const detail = (l: EditorLine, scope: 'table' | 'card') => <LineDetail l={l} scope={scope} projectId={projectId} onOpen={setOpen} fx={fx} onRecalc={() => recalc.current()} />;

  return (
    <div className="lf-stack lf-pc" style={{ gap: 16 }}>
      <div className="lf-row lf-row--between" style={{ gap: 12, alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 4, minWidth: 0 }}>
          <h2 className="lf-title" style={{ fontSize: 24 }}>{t('Parts list')}</h2>
          <span className="lf-caption">{from ?? t('Upload a 3D model in Showcase to get a parts list.')}</span>
        </div>
        {parts && <Button size="sm" variant="secondary" leadingIcon={<Download size={14} />} onClick={() => setExporting(true)}>{t('Export')}</Button>}
      </div>
      {refused && ui && <RefusedSync r={refused} projectId={projectId} />}
      {version && <VersionCards v={version} projectId={projectId} />}
      {!parts ? <NoList v={version} onShowcase={onShowcase} /> : <>
        <PriceSummary e={parts.estimate} connected={prices} projectId={projectId} revisionId={version?.current?.id ?? ''} refreshAt={parts.refreshAt} refreshEveryMin={parts.refreshEveryMin} extraNote={lookupNote} calcRef={recalc} unpricedLines={unpriced}
          onUnpriced={() => { setFilter('unpriced'); setAll(false); }} onBasis={() => setEstimating(true)} onBusy={setBuilding}
          menu={prices && <PriceMenu projectId={projectId} basis={parts.estimate.basis} cond={parts.plan.cond} picked={parts.plan.picked} onBulk={setBulk} onLookup={setLookupNote} />} />
        {hidden && <Alert tone="info" title={t('Only you can see this parts list')}>{t('Your work page shows the model, but not part names, numbers or the export buttons. Change it in Publish › Rights.')}</Alert>}
        {bulk && <BulkAsk cond={bulk.cond} picked={bulk.picked} projectId={projectId} onDone={() => setBulk(null)} />}
        {todo.length > 0 && (
          <div className="lf-tb__review" role="group" aria-label={t('Parts to check')} data-testid="review-line">
            <CircleAlert size={20} aria-hidden />
            <span className="lf-grow">{todo.length === 1 ? t('1 kind needs a number or colour check') : t('{n} kinds need a number or colour check', { n: t.num(todo.length) })}</span>
            <Button size="md" variant="secondary" onClick={() => setOpen((checks[0] ?? todo[0])!.key)}>{t.ctx('Review', 'parts')}</Button>
          </div>
        )}

        <div className="lf-pp__bar">
          <div className="lf-row lf-row--wrap lf-pc__chips" role="group" aria-label={t('Show')}>
            {chips.map(([k, l, n]) => <Chip key={k} selected={filter === k} onClick={() => { setFilter(k); setAll(false); }}>{l} · {t.num(n)}</Chip>)}
          </div>
          <div className="lf-pp__ctl">
            <NativeSelect className="lf-pp__sort" value={sort} onChange={(ev) => { setPicked(ev.target.value as Sort); setAll(false); }} aria-label={t('Sort')}>
              <option value="open">{t('Unresolved first, then subtotal')}</option><option value="subtotal">{t('Highest subtotal first')}</option>
              <option value="qty">{t('Quantity: most first')}</option><option value="hard">{t('Hard to find first')}</option>
            </NativeSelect>
          </div>
        </div>

        <div className="lf-pc__layout">
          <div className="lf-stack" style={{ gap: 12, minWidth: 0 }}>
            <div className="lf-sp__tablewrap lf-pc__tablewrap">
              <table className="lf-table lf-pp__table lf-tb" aria-label={t('Parts list')}>
                <thead><tr><th>{t('Part')}</th><th>{t.ctx('Colour', 'parts table')}</th><th className="lf-pp__r">{t.ctx('Qty', 'parts table')}</th><th className="lf-pp__r">{t('Unit price')}</th><th className="lf-pp__r">{t.ctx('Subtotal', 'parts table')}</th><th className="lf-tb__statuscol">{t('Status')}</th><th><span className="lf-visually-hidden">{t('Actions')}</span></th></tr></thead>
                <tbody>{rows.map((l) => {
                  const wait = building && l.price.state === 'unknown';
                  return (
                    <Fragment key={l.key}>
                      <tr data-status={l.status} data-open={more === l.key || undefined} onClick={(ev) => { if (!(ev.target as HTMLElement).closest('button, a')) toggle(l.key); }}>
                        <td><span className="lf-row" style={{ gap: 10, flexWrap: 'nowrap' }}><span className="lf-se__swatch" style={{ background: l.rgb }} aria-hidden /><span style={{ minWidth: 0 }}><span className="lf-clamp1" title={l.name}>{l.name}</span><span className="lf-caption">{l.part}</span></span></span></td>
                        <td>{l.colour}</td><td className="lf-pp__r">×{t.num(l.qty)}</td>
                        <td className="lf-pp__r">{wait ? <span className="lf-tb__skel" aria-hidden /> : unitText(t, l.price.unit, fx)}</td>
                        <td className="lf-pp__r">{wait ? <span className="lf-tb__skel" aria-hidden /> : priceText(t, l.price.subtotal, fx)}</td>
                        <td className="lf-tb__statuscol"><LineStatus l={l} building={building} /></td>
                        <td className="lf-pp__r"><button type="button" className="lf-pp__chev" aria-expanded={more === l.key} aria-controls={`pp-table-${l.key}`} aria-label={t(more === l.key ? 'Hide details for {name}' : 'Show details for {name}', { name: l.name })} onClick={() => toggle(l.key)}><ChevronDown size={16} aria-hidden /></button></td>
                      </tr>
                      {more === l.key && <tr className="lf-pp__open"><td colSpan={7}>{detail(l, 'table')}</td></tr>}
                    </Fragment>
                  );
                })}
                {!shown.length && <tr><td colSpan={7} className="lf-caption" style={{ textAlign: 'center', padding: 24 }}>{t('No parts match.')}</td></tr>}</tbody>
              </table>
            </div>
            {/* 휴대폰 (PTM01): 표 대신 카드. 카드 윗줄을 누르면 펼쳐진다 */}
            <ul className="lf-pc__cards lf-pp__cards" aria-label={t('Parts list')}>{rows.map((l) => (
              <li key={l.key} className="lf-pp__card" data-open={more === l.key || undefined}>
                <button type="button" className="lf-pp__cardtop" aria-expanded={more === l.key} aria-controls={`pp-card-${l.key}`} aria-label={t(more === l.key ? 'Hide details for {name}' : 'Show details for {name}', { name: l.name })} onClick={() => toggle(l.key)}>
                  <span className="lf-se__swatch" style={{ background: l.rgb }} aria-hidden />
                  <span className="lf-grow"><b className="lf-clamp1">{l.name}</b><span className="lf-caption">{l.part} · {l.colour}</span></span>
                  <ChevronDown size={16} aria-hidden className="lf-pp__cardchev" />
                </button>
                <div className="lf-row lf-row--between lf-pp__cardprice">
                  <span className="lf-caption">×{t.num(l.qty)}{l.price.unit !== null && ` × ${unitText(t, l.price.unit, fx)}`}</span>
                  <b>{priceText(t, l.price.subtotal, fx)}</b>
                </div>
                <div className="lf-tb__cardstatus"><LineStatus l={l} building={building} /></div>
                {more === l.key && detail(l, 'card')}
              </li>
            ))}</ul>
            {rows.length < shown.length && <p className="lf-caption">
              {t('Showing {n} of {of}', { n: t.num(rows.length), of: t.num(shown.length) })}. {t('The exports have all {n}.', { n: t.num(lines.length) })} <button type="button" className="lf-link" onClick={() => setAll(true)}>{t('Show all {n} parts', { n: t.num(shown.length) })}</button>
            </p>}
            <div className="lf-row lf-row--between lf-pp__foot">
              <p className="lf-caption">{t('Shipping, fees and tax are not included. Each price is the subtotal divided by the quantity.')}</p>
              {prices && <button type="button" className="lf-pc__more" onClick={() => setEstimating(true)}>{t('How it’s calculated')}</button>}
            </div>
            {/* 어디서 사는지: 목록 전체에 해당한다. 부품을 파는 곳은 BrickLink뿐이라 그 사이트로 바로 보낸다 (Lefa는 팔지 않는다) */}
            <div className="lf-row lf-row--wrap lf-pp__buy" style={{ gap: 12 }} data-testid="parts-buy">
              <a className="ult-button" data-variant="secondary" data-size="md" href="https://www.bricklink.com/" target="_blank" rel="noopener noreferrer"><span className="ult-button__icon" aria-hidden><ExternalLink size={16} /></span><span className="ult-button__label">{t('Buy on BrickLink')}</span></a>
              <span className="lf-caption">{t('BrickLink opens in a new tab. Lefa doesn’t sell parts.')}</span>
            </div>
            {parts.gone.length > 0 && (
              <section className="lf-panel lf-stack lf-pc__card" aria-label={t('No longer in the model')}>
                <h2 className="lf-h2">{t('No longer in the model')}</h2>
                <p className="lf-caption">{t('You checked these lines, but the current version doesn’t have them. Your choice comes back if the part returns.')}</p>
                <ul className="lf-pc__hard">{parts.gone.map((g) => (
                  <li key={g.key}><span className="lf-grow"><span>{g.name}</span><span className="lf-caption">{g.part} · {g.colour} → {g.item} · {t.date(g.decidedAt)}</span></span><UndoButton projectId={projectId} l={g} /></li>
                ))}</ul>
              </section>
            )}
          </div>

          <aside className="lf-stack lf-pc__rail" style={{ gap: 16 }} aria-label={t('About this list')}>
            <section className="lf-panel lf-stack lf-pp__rail" aria-label={t('Who can see the parts list')}>
              <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Who can see the parts list')}</h2>{who}
              <span className="lf-caption">{t('If hidden, the model still shows but part names and numbers don’t.')}</span>
              <hr className="lf-pp__hr" />
              <button type="button" className="lf-pp__fold" aria-expanded={changes} aria-controls="pp-changes" aria-label={t('Show the changes to this list')} onClick={() => setChanges((o) => !o)}>
                <span>{t('Changes to this list · {n}', { n: t.num(parts.history.length) })}</span><ChevronDown size={16} aria-hidden data-open={changes || undefined} />
              </button>
              {changes && <div id="pp-changes"><History items={parts.history.slice(0, 4)} /></div>}
            </section>
          </aside>
        </div>
        <CheckPanel projectId={projectId} line={current} position={idx >= 0 ? { at: idx + 1, of: checks.length } : null} colours={parts.colours} history={parts.history} onClose={() => setOpen(null)} onNext={next} />
        {exporting && <ExportDialog open onClose={() => setExporting(false)} projectId={projectId} revisionId={version?.current?.id ?? ''} title={title} version={parts.number} lines={lines} rare={rare} />}
        <EstimatePanel open={estimating} onClose={() => setEstimating(false)} e={parts.estimate} projectId={projectId} revisionId={version?.current?.id ?? ''} signedIn />
      </>}
      {!parts && who && <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label={t('Who can see the parts list')}><h2 className="lf-caption">{t('Who can see the parts list')}</h2>{who}</section>}
    </div>
  );
}

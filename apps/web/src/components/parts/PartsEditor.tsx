import { Box, ChevronDown, CircleAlert, CircleX, Download, RefreshCw } from 'lucide-react';
import { Fragment, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Button, Chip, NativeSelect, Progress, Tag } from 'ultima-ds';
import { dismissRefusedSync, undoPart } from '@/actions/part-checks';
import { cancelUpload, makeCurrent, retryRevision } from '@/actions/studio';
import { FewestCard, FewestDrawer } from '@/components/parts/FewestSellers';
import { CheckPanel, EstimatePanel, ExportDialog, History, LitorSoon, missingText, reasonLong, reasonShort } from '@/components/parts/PartChecks';
import { BulkAsk, LinePlan } from '@/components/parts/LinePlan';
import { PriceMenu, type BulkAsk as BulkAskState } from '@/components/parts/PriceMenu';
import { PriceStrip, priceText, unitText } from '@/components/parts/PartsPrice';
import Link from '@/components/Link';
import { ActionButton } from '@/components/studio/ActionButton';
import { overall } from '@/components/studio/Bits';
import { useT } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import type { CheckStatus } from '@api/lib/parts/check';
import type { PartCondition } from '@lefa/db';
import type { EditorLine, PartsEditor as Data, VersionState } from '@api/lib/queries/part-checks';
import type { ProjectRefusedSync } from '@api/lib/refused-syncs';
import '@/styles/parts-check.css';

// Studio › Work › Parts (D3 · PT01 · PT05 · PT06 · PTM01): BrickLink에 맞춘 부품 목록, 줄마다 확인 · 바꾸기 · 되돌리기(PT02),
// 내보내기(PT03) · 어림값(PT04), Litor에서 온 버전 상태와 목록을 못 만들 때. 고른 것은 작품에 붙어 새 버전에도 그대로 쓰인다

type Filter = 'all' | CheckStatus | 'noprice' | 'hard';
type Sort = 'price' | 'check' | 'qty' | 'hard';
const PAGE = 200;
const RANK: Record<CheckStatus, number> = { check: 0, missing: 1, checked: 2, matched: 3 };
const HARD: Record<string, number> = { unavailable: 0, rare: 1, scarce: 2 };
const sortLines = (lines: EditorLine[], sort: Sort) => [...lines].sort((a, b) => {
  const byCheck = RANK[a.status] - RANK[b.status] || b.qty - a.qty || a.name.localeCompare(b.name);
  if (sort === 'qty') return b.qty - a.qty || byCheck;
  if (sort === 'hard') return (HARD[a.price.hard ?? ''] ?? 9) - (HARD[b.price.hard ?? ''] ?? 9) || byCheck;
  if (sort === 'price') return (b.price.subtotal ?? -1) - (a.price.subtotal ?? -1) || byCheck; // 값이 없는 줄은 아래에
  return byCheck;
});

/** 줄을 펼치면: 이유 · BrickLink 번호 · 시세 메모 · 동작. 표(데스크톱)와 카드(휴대폰)가 같이 쓴다 */
function LineDetail({ l, projectId, onOpen }: { l: EditorLine; projectId: string; onOpen: (key: string) => void }) {
  const t = useT();
  const why = l.status === 'check' || l.status === 'missing' ? l.reasons.slice(0, 1).map((r) => reasonLong(t, r)).join(' ')
    : l.status === 'checked' ? [t('Checked by you'), l.decidedAt && t.date(l.decidedAt), l.was?.item && l.was.item !== l.item ? t('was {item}', { item: l.was.item }) : l.was?.colour ? t('was {colour}', { colour: l.was.colour }) : null].filter(Boolean).join(' · ') : '';
  const p = l.price;
  const priceNote = p.hard ? (p.lots ? t('Hard to find: {lots} sellers have {qty}', { lots: t.num(p.lots), qty: t.num(p.supply ?? 0) }) : t('Hard to find: no seller right now'))
    : p.state === 'nostock' ? t('No seller right now') : p.state === 'unknown' && p.missing.not_looked_up > 0 && (l.status === 'matched' || l.status === 'checked') ? t('Not priced yet. Calculate the prices to see it.') : '';
  // 일부만 확인했거나 단가별 수량을 못 본 줄: 확인한 수와 이유를 말한다 (평균으로 대신 채우지 않는다)
  const gap = p.state === 'partial' || (p.unpricedQty > 0 && p.state !== 'nostock') ? [p.state === 'partial' && t('Prices confirmed: {n}/{m} pieces', { n: t.num(p.pricedQty), m: t.num(l.qty) }), missingText(t, p.missing), p.missing.detail_unconfirmed > 0 && p.referenceMin !== null && t('Lowest listed price, for reference only: {amount}', { amount: unitText(t, p.referenceMin) })].filter(Boolean).join(', ') : '';
  const bl = l.item && l.status !== 'missing' ? t('BrickLink {item} · {colour}', { item: l.item, colour: l.blColorName ?? l.colour }) : '';
  const lines = [why, priceNote, gap, bl].filter(Boolean);
  const action = l.status === 'check' || l.status === 'missing' || l.status === 'checked';
  return (
    <div className="lf-pp__opened" id={`pp-${l.key}`}>
      {/* 새것/중고는 BrickLink 번호가 정해진 줄만 고를 수 있다 (D37) */}
      {(l.status === 'matched' || l.status === 'checked') && <LinePlan l={l} projectId={projectId} />}
      {(lines.length > 0 || action) && <div className="lf-pp__detail">
        <span className="lf-pp__why">{lines.map((x, i) => <span key={i} className="lf-caption">{x}</span>)}</span>
        <RowAction l={l} projectId={projectId} onOpen={onOpen} />
      </div>}
    </div>
  );
}
/** 줄 이름 옆의 표시: 확인할 것 · 못 찾음. 색만으로 전하지 않도록 아이콘 + 글(스크린 리더) */
function Mark({ l }: { l: EditorLine }) {
  const t = useT();
  if (l.status === 'check') return <span className="lf-pp__mark" data-tone="warning" role="img" aria-label={t('Needs a check')}><CircleAlert size={16} aria-hidden /></span>;
  if (l.status === 'missing') return <span className="lf-pp__mark" data-tone="danger" role="img" aria-label={t('Not found')}><CircleX size={16} aria-hidden /></span>;
  return null;
}
/** 단가 앞의 작은 표: 전체와 다르게 칠한 상태(중고 · 새것) · 평균으로 대신 친 줄 (D37). 색만으로 전하지 않도록 글자가 있다 */
function UnitMarks({ l, overall }: { l: EditorLine; overall: PartCondition }) {
  const t = useT(); const p = l.price;
  if (p.state !== 'priced' && p.state !== 'partial') return null;
  const name = (c: 'new' | 'used') => (c === 'used' ? t('Used') : t.ctx('New', 'condition'));
  return <>
    {p.cond !== overall && <Tag data-testid="mark-cond">{name(p.cond)}</Tag>}
    {p.state === 'partial' && <Tag color="warning" data-testid="mark-partial">{t('Partly confirmed')}</Tag>}
  </>;
}
/** 단가 · 합계 칸 */
function UnitPrice({ l, overall }: { l: EditorLine; overall: PartCondition }) {
  const t = useT();
  return <span className="lf-pp__unit"><UnitMarks l={l} overall={overall} />{unitText(t, l.price.unit)}</span>;
}

function RowAction({ l, projectId, onOpen }: { l: EditorLine; projectId: string; onOpen: (key: string) => void }) {
  const t = useT();
  if (l.status === 'check') return <Button size="sm" variant="secondary" onClick={() => onOpen(l.key)} aria-label={t('Check {name}', { name: l.name })}>{t('Check')}</Button>;
  if (l.status === 'missing') return <Button size="sm" variant="ghost" onClick={() => onOpen(l.key)} aria-label={t('Change {name}', { name: l.name })}>{t('Change')}</Button>;
  if (l.status === 'checked') return <span className="lf-row" style={{ gap: 4 }}><Button size="sm" variant="ghost" onClick={() => onOpen(l.key)} aria-label={t('Change {name}', { name: l.name })}>{t('Change')}</Button><UndoButton projectId={projectId} l={l} /></span>;
  return null;
}
function UndoButton({ projectId, l }: { projectId: string; l: { part: string; colorCode?: number; key: string; name: string } }) {
  const t = useT(); const color = l.colorCode ?? Number(l.key.slice(l.key.lastIndexOf(':') + 1));
  return <ActionButton variant="ghost" action={undoPart.bind(null, projectId, l.part, color)}>{t('Undo')}</ActionButton>;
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
        {t('Step: {step} — “{message}”.', { step: n.failure?.step ?? '—', message: n.failure?.message ?? '' })} {v.current ? t('Nothing changed: version {v} is still current.', { v: v.current.number }) : ''}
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
  const [fewest, setFewest] = useState(false); const fewestBtn = useRef<HTMLButtonElement>(null); // 판매자 적게 사기 서랍 (D34): 주소에 담지 않는 화면 상태
  const lines = parts?.lines ?? [];
  const c = parts?.counts; const e = parts?.estimate;
  // 일부만 확인한 줄도 "가격 없음" 쪽에 둔다 — 전량 확인한 줄만 완성이다
  const noPrice = lines.filter((l) => l.price.state !== 'priced').length; const hardN = lines.filter((l) => l.price.hard).length;
  const sort: Sort = picked ?? (e?.total != null ? 'price' : 'check'); // 값이 있으면 가격 높은 순, 아직 없으면 확인할 줄 먼저
  const shown = useMemo(() => sortLines(lines.filter((l) => filter === 'all' || (filter === 'noprice' ? l.price.state !== 'priced' : filter === 'hard' ? !!l.price.hard : l.status === filter)), sort), [lines, filter, sort]);
  const rows = all ? shown : shown.slice(0, PAGE);
  const checks = lines.filter((l) => l.status === 'check');
  // 확인 패널: 연 줄 · "몇 번째 중 몇 번째"는 확인이 필요한 줄 안에서
  const current = lines.find((l) => l.key === open) ?? null; const idx = checks.findIndex((l) => l.key === open);
  // 다음: 확인할 줄에서 열었으면 다음 확인할 줄로, 다른 줄(못 찾음 · 고른 줄)에서 열었으면 닫는다
  const next = () => setOpen(idx >= 0 ? checks[idx + 1]?.key ?? null : null);
  const rare = useMemo(() => new Set(parts?.estimate.hard.map((h) => `${h.part}:${h.color}`) ?? []), [parts]);
  const ui = useRoot().litor; const litor = version?.source === 'litor' && ui;
  const from = parts && version ? t(litor ? 'From Litor · version {v}, synced {date}. {pieces} · {unique}.' : 'From your upload · version {v}, read {date}. {pieces} · {unique}.', { v: parts.number, date: t.date(parts.readAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), pieces: t.plural(parts.pieces, 'piece'), unique: t('{n} different parts', { n: t.num(parts.unique) }) }) : null;
  const chips: [Filter, string, number][] = parts ? [['all', t('All'), lines.length], ['check', t('Needs a check'), c!.check],
    ...(c!.missing ? [['missing', t('Not found'), c!.missing] as [Filter, string, number]] : []), ...(c!.checked ? [['checked', t('Checked by you'), c!.checked] as [Filter, string, number]] : []),
    ...(e?.total != null ? [['noprice', t('No price'), noPrice] as [Filter, string, number]] : []), ...(hardN ? [['hard', t('Hard to find'), hardN] as [Filter, string, number]] : [])] : [];
  const toggle = (key: string) => setMore((k) => (k === key ? null : key));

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
        <PriceStrip e={parts.estimate} connected={prices} projectId={projectId} revisionId={version?.current?.id ?? ''} extraNote={lookupNote} />
        <FewestCard open={fewest} onToggle={() => setFewest((o) => !o)} btnRef={fewestBtn} />
        {hidden && <Alert tone="info" title={t('Only you can see this parts list')}>{t('Your work page shows the model, but not part names, numbers or the export buttons. Change it in Publish › Rights.')}</Alert>}

        <div className="lf-pp__bar">
          <div className="lf-row lf-row--wrap lf-pc__chips" role="group" aria-label={t('Show')}>
            {chips.map(([k, l, n]) => <span key={k} className="lf-pp__chipwrap"><Chip selected={filter === k} onClick={() => { setFilter(k); setAll(false); }}>{l} · {t.num(n)}</Chip>{k === 'check' && n > 0 && <span className="lf-pp__dot" data-tone="warning" aria-hidden />}</span>)}
          </div>
          <div className="lf-pp__ctl">
            <NativeSelect className="lf-pp__sort" value={sort} onChange={(ev) => { setPicked(ev.target.value as Sort); setAll(false); }} aria-label={t('Sort')}>
              <option value="price">{t('Price: high to low')}</option><option value="check">{t('Needs a check first')}</option>
              <option value="qty">{t('Quantity: most first')}</option><option value="hard">{t('Hard to find first')}</option>
            </NativeSelect>
            {prices && <PriceMenu projectId={projectId} basis={parts.estimate.basis} cond={parts.plan.cond} picked={parts.plan.picked} onBulk={setBulk} onLookup={setLookupNote} />}
          </div>
        </div>
        {bulk && <BulkAsk cond={bulk.cond} picked={bulk.picked} projectId={projectId} onDone={() => setBulk(null)} />}

        <div className="lf-pc__layout" data-fewest={fewest || undefined}>
          <div className="lf-stack" style={{ gap: 12, minWidth: 0 }}>
            <div className="lf-sp__tablewrap lf-pc__tablewrap">
              <table className="lf-table lf-pp__table" aria-label={t('Parts list')}>
                <thead><tr><th>{t('Part')}</th><th>{t('Colour')}</th><th className="lf-pp__r">{t('Qty')}</th><th className="lf-pp__r">{t('Unit price')}</th><th className="lf-pp__r">{t('Subtotal')}</th><th><span className="lf-visually-hidden">{t('Actions')}</span></th></tr></thead>
                <tbody>{rows.map((l) => (
                  <Fragment key={l.key}>
                    <tr data-status={l.status} data-open={more === l.key || undefined} onClick={(ev) => { if (!(ev.target as HTMLElement).closest('button, a')) toggle(l.key); }}>
                      <td><span className="lf-row" style={{ gap: 10, flexWrap: 'nowrap' }}><span className="lf-se__swatch" style={{ background: l.rgb }} aria-hidden /><span style={{ minWidth: 0 }}><span className="lf-clamp1" title={l.name}>{l.name}</span><span className="lf-caption">{l.part}</span></span><Mark l={l} /></span></td>
                      <td>{l.colour}</td><td className="lf-pp__r">{t.num(l.qty)}</td><td className="lf-pp__r"><UnitPrice l={l} overall={parts.plan.cond} /></td><td className="lf-pp__r">{priceText(t, l.price.subtotal)}</td>
                      <td className="lf-pp__r"><button type="button" className="lf-pp__chev" aria-expanded={more === l.key} aria-controls={`pp-${l.key}`} aria-label={t(more === l.key ? 'Hide details for {name}' : 'Show details for {name}', { name: l.name })} onClick={() => toggle(l.key)}><ChevronDown size={16} aria-hidden /></button></td>
                    </tr>
                    {more === l.key && <tr className="lf-pp__open"><td colSpan={6}><LineDetail l={l} projectId={projectId} onOpen={setOpen} /></td></tr>}
                  </Fragment>
                ))}
                {!shown.length && <tr><td colSpan={6} className="lf-caption" style={{ textAlign: 'center', padding: 24 }}>{t('No parts match.')}</td></tr>}</tbody>
              </table>
            </div>
            {/* 휴대폰 (PTM01): 표 대신 카드. 카드 윗줄을 누르면 펼쳐진다 */}
            <ul className="lf-pc__cards lf-pp__cards" aria-label={t('Parts list')}>{rows.map((l) => (
              <li key={l.key} className="lf-pp__card" data-open={more === l.key || undefined}>
                <button type="button" className="lf-pp__cardtop" aria-expanded={more === l.key} aria-controls={`pp-${l.key}`} aria-label={t(more === l.key ? 'Hide details for {name}' : 'Show details for {name}', { name: l.name })} onClick={() => toggle(l.key)}>
                  <span className="lf-se__swatch" style={{ background: l.rgb }} aria-hidden />
                  <span className="lf-grow"><b className="lf-clamp1">{l.name}</b><span className="lf-caption">{l.part} · {l.colour}</span></span>
                  <Mark l={l} />
                  <ChevronDown size={16} aria-hidden className="lf-pp__cardchev" />
                </button>
                <div className="lf-row lf-row--between lf-pp__cardprice">
                  <span className="lf-caption"><UnitMarks l={l} overall={parts.plan.cond} />×{t.num(l.qty)}{l.price.unit !== null && ` × ${unitText(t, l.price.unit)}`}</span>
                  <b>{priceText(t, l.price.subtotal)}</b>
                </div>
                {more === l.key && <LineDetail l={l} projectId={projectId} onOpen={setOpen} />}
              </li>
            ))}</ul>
            <p className="lf-caption">
              {t('Showing {n} of {of}', { n: t.num(rows.length), of: t.num(shown.length) })}. {t('The exports have all {n}.', { n: t.num(lines.length) })}
              {rows.length < shown.length && <> <button type="button" className="lf-link" onClick={() => setAll(true)}>{t('Show all {n} parts', { n: t.num(shown.length) })}</button></>}
            </p>
            <div className="lf-row lf-row--between lf-pp__foot">
              <p className="lf-caption">{t('Lefa doesn’t sell parts. The cost is an estimate for the parts only — shipping, fees and taxes aren’t included.')}</p>
              {prices && <button type="button" className="lf-pc__more" onClick={() => setEstimating(true)}>{t('What it’s based on')}</button>}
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
            {fewest && <FewestDrawer projectId={projectId} revisionId={version?.current?.id ?? ''} rare={rare.size} unconfirmed={c?.check ?? 0} onClose={() => setFewest(false)} returnTo={fewestBtn} />}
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

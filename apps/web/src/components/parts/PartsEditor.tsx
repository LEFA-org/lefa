import { Box, CircleCheck, Download, Info, RefreshCw, Tag as TagIcon } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Button, Chip, Progress, SearchInput } from 'ultima-ds';
import { dismissRefusedSync, undoPart } from '@/actions/part-checks';
import { cancelUpload, makeCurrent, retryRevision } from '@/actions/studio';
import { CheckPanel, EstimatePanel, EstimateSummary, ExportDialog, History, LitorSoon, reasonShort } from '@/components/parts/PartChecks';
import Link from '@/components/Link';
import { ActionButton } from '@/components/studio/ActionButton';
import { overall } from '@/components/studio/Bits';
import { useT } from '@/lib/i18n';
import { Tag } from '@/ui';
import type { CheckStatus } from '@api/lib/parts/check';
import type { EditorLine, PartsEditor as Data, VersionState } from '@api/lib/queries/part-checks';
import type { ProjectRefusedSync } from '@api/lib/refused-syncs';
import '@/styles/parts-check.css';

// Studio › Work › Parts (D3 · PT01 · PT05 · PT06 · PTM01): BrickLink에 맞춘 부품 목록, 줄마다 확인 · 바꾸기 · 되돌리기(PT02),
// 내보내기(PT03) · 어림값(PT04), Litor에서 온 버전 상태와 목록을 못 만들 때. 고른 것은 작품에 붙어 새 버전에도 그대로 쓰인다

type Filter = 'all' | CheckStatus;
const FILTERS: [Filter, string][] = [['all', 'All'], ['check', 'Needs a check'], ['missing', 'Not found'], ['checked', 'Checked by you']];
const PAGE = 200;

function StatusCell({ l }: { l: EditorLine }) {
  const t = useT();
  const sub = l.status === 'checked' ? [l.decidedAt && t.date(l.decidedAt), l.was?.item && l.was.item !== l.item ? t('was {item}', { item: l.was.item }) : l.was?.colour ? t('was {colour}', { colour: l.was.colour }) : null].filter(Boolean).join(' · ')
    : l.status === 'matched' ? '' : reasonShort(t, l.reasons, l.options.map((o) => o.item));
  return (
    <span className="lf-pc__status">
      {l.status === 'matched' ? <Tag color="success">{t('Matched')}</Tag> : l.status === 'check' ? <Tag color="warning">{t('Check')}</Tag> : l.status === 'missing' ? <Tag color="danger">{t('Not found')}</Tag> : <Tag color="info">{t('Checked by you')}</Tag>}
      {sub && <span className="lf-caption">{sub}</span>}
    </span>
  );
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
  const t = useT(); const n = v.newer; if (!n) return null;
  const litor = n.source === 'litor';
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
      <span className="lf-caption">{t('Upload a 3D model in Showcase — or sync from Litor — and Lefa reads its parts.')}</span><Button size="sm" variant="secondary" onClick={onShowcase}>{t('Go to Showcase')}</Button></div>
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
  const [filter, setFilter] = useState<Filter>('all'); const [q, setQ] = useState(''); const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null); const [exporting, setExporting] = useState(false); const [estimating, setEstimating] = useState(false);
  const lines = parts?.lines ?? [];
  const shown = useMemo(() => { const qq = q.trim().toLowerCase();
    return lines.filter((l) => (filter === 'all' || l.status === filter) && (!qq || `${l.name} ${l.part} ${l.colour} ${l.item ?? ''}`.toLowerCase().includes(qq))); }, [lines, filter, q]);
  const rows = all ? shown : shown.slice(0, PAGE);
  const checks = lines.filter((l) => l.status === 'check');
  // 확인 패널: 연 줄 · "몇 번째 중 몇 번째"는 확인이 필요한 줄 안에서
  const current = lines.find((l) => l.key === open) ?? null; const idx = checks.findIndex((l) => l.key === open);
  // 다음: 확인할 줄에서 열었으면 다음 확인할 줄로, 다른 줄(못 찾음 · 고른 줄)에서 열었으면 닫는다
  const next = () => setOpen(idx >= 0 ? checks[idx + 1]?.key ?? null : null);
  const rare = useMemo(() => new Set(parts?.estimate.hard.map((h) => `${h.part}:${h.color}`) ?? []), [parts]);
  const litor = version?.source === 'litor';
  const from = parts && version ? t(litor ? 'From Litor · version {v}, synced {date}. {pieces} · {unique}.' : 'From your upload · version {v}, read {date}. {pieces} · {unique}.', { v: parts.number, date: t.date(parts.readAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), pieces: t.plural(parts.pieces, 'piece'), unique: t('{n} different parts', { n: t.num(parts.unique) }) }) : null;
  const c = parts?.counts;

  return (
    <div className="lf-stack lf-pc" style={{ gap: 16 }}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12, alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 4 }}>
          <h2 className="lf-title" style={{ fontSize: 24 }}>{t('Parts list')}</h2>
          <span className="lf-caption">{from ?? t('Upload a 3D model in Showcase to get a parts list.')}</span>
        </div>
        {parts && (
          <div className="lf-row lf-row--wrap lf-pc__tools" style={{ gap: 8 }}>
            <Button size="sm" variant="secondary" leadingIcon={<Download size={14} />} onClick={() => setExporting(true)}>{t('Export')}</Button>
            <Button size="sm" variant="secondary" leadingIcon={<TagIcon size={14} />} onClick={() => setEstimating(true)}>{t('Estimate cost')}</Button>
          </div>
        )}
      </div>
      {refused && <RefusedSync r={refused} projectId={projectId} />}
      {version && <VersionCards v={version} projectId={projectId} />}
      {!parts ? <NoList v={version} onShowcase={onShowcase} /> : <>
        <div className="lf-pc__kpis">
          {([['matched', t('Matched to BrickLink'), t('Ready to export')], ['check', t('Needs a check'), t('ID or colour is unsure')], ['missing', t('Not found'), t('Left out of the export')], ['checked', t('Checked by you'), t('Your choices are kept')]] as const).map(([k, l, sub]) => (
            <div key={k} className="lf-panel lf-se__kpi" data-k={k}><span className="lf-caption">{l}</span><b className="lf-sd__num" data-tone={k === 'check' && c!.check ? 'warning' : k === 'missing' && c!.missing ? 'danger' : undefined}>{t.num(c![k])}</b><span className="lf-caption">{sub}</span></div>
          ))}
        </div>
        {c!.check > 0 && (
          <Alert tone="warning" title={t.plural(c!.check, 'part needs a check', 'parts need a check')}>
            <span className="lf-pc__wide">{t('Until you check them, your work page marks them “Unconfirmed” and the exports carry a note on those lines.')}</span>
            <span className="lf-pc__narrow">{t('Visitors see them as “Unconfirmed” until you do.')}</span>
          </Alert>
        )}
        {c!.check + c!.missing === 0 && <p className="lf-row lf-pc__ok" role="status"><CircleCheck size={16} aria-hidden />{t('All {n} parts are matched to BrickLink. Nothing to check.', { n: t.num(parts.unique) })}</p>}
        {hidden && <Alert tone="info" title={t('Only you can see this parts list')}>{t('Your work page shows the model, but not part names, numbers or the export buttons. Change it in Publish › Rights.')}</Alert>}

        <div className="lf-pc__grid">
          <div className="lf-stack" style={{ gap: 12, minWidth: 0 }}>
            <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}>
              <div className="lf-row lf-row--wrap lf-pc__chips" role="group" aria-label={t('Show')}>
                {FILTERS.map(([k, l]) => <Chip key={k} selected={filter === k} onClick={() => { setFilter(k); setAll(false); }}>{t(l)} · {t.num(k === 'all' ? lines.length : c![k])}</Chip>)}
              </div>
              <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search…')} aria-label={t('Search parts')} className="lf-pc__search" />
            </div>
            <div className="lf-sp__tablewrap lf-pc__tablewrap">
              <table className="lf-table lf-se__parts" aria-label={t('Parts list')}>
                <thead><tr><th>{t('Part')}</th><th>{t('Colour')}</th><th style={{ textAlign: 'right' }}>{t('Qty')}</th><th>BrickLink</th><th>{t('Status')}</th><th><span className="lf-visually-hidden">{t('Actions')}</span></th></tr></thead>
                <tbody>{rows.map((l) => (
                  <tr key={l.key} data-status={l.status}>
                    <td><span className="lf-row" style={{ gap: 10, flexWrap: 'nowrap' }}><span className="lf-se__swatch" style={{ background: l.rgb }} aria-hidden /><span style={{ minWidth: 0 }}><span className="lf-clamp1">{l.name}</span><span className="lf-caption">{l.part}</span></span></span></td>
                    <td>{l.colour}</td><td style={{ textAlign: 'right' }}>{t.num(l.qty)}</td><td>{l.status === 'missing' ? '—' : l.item}</td>
                    <td><StatusCell l={l} /></td><td style={{ textAlign: 'right' }}><RowAction l={l} projectId={projectId} onOpen={setOpen} /></td>
                  </tr>
                ))}
                {!shown.length && <tr><td colSpan={6} className="lf-caption" style={{ textAlign: 'center', padding: 24 }}>{t('No parts match.')}</td></tr>}</tbody>
              </table>
            </div>
            {/* 휴대폰 (PTM01): 표 대신 카드 */}
            <ul className="lf-pc__cards" aria-label={t('Parts list')}>{rows.map((l) => (
              <li key={l.key} className="lf-panel">
                <div className="lf-row" style={{ gap: 10, flexWrap: 'nowrap' }}><span className="lf-se__swatch" style={{ background: l.rgb }} aria-hidden /><span className="lf-grow" style={{ minWidth: 0 }}><b className="lf-clamp1">{l.name}</b><span className="lf-caption">{l.part} · {l.colour}</span></span><b>×{t.num(l.qty)}</b></div>
                <div className="lf-row lf-row--between" style={{ gap: 8 }}><StatusCell l={l} /><RowAction l={l} projectId={projectId} onOpen={setOpen} /></div>
              </li>
            ))}</ul>
            <p className="lf-caption">
              {t('Showing {n} of {of}', { n: t.num(rows.length), of: t.num(lines.length) })}{filter === 'all' ? ` · ${t('lines that need a check first')}` : ''}. {t('The exports have all {n}.', { n: t.num(lines.length) })}
              {rows.length < shown.length && <> <button type="button" className="lf-link" onClick={() => setAll(true)}>{t('Show all {n} parts', { n: t.num(shown.length) })}</button></>}
            </p>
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
            <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label={t('Estimated cost')}>
              <div className="lf-row lf-row--between"><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Estimated cost')}</h2><Tag color="warning">{t('Estimate')}</Tag></div>
              {prices ? <EstimateSummary e={parts.estimate} onMore={() => setEstimating(true)} /> : <p className="lf-caption">{t('Prices aren’t connected yet, so there are no estimates. The parts list and exports still work.')}</p>}
            </section>
            <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label={t('Exports')}>
              <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Exports')}</h2>
              <p className="lf-caption">{t('Wanted List (XML) — for BrickLink › Wanted › Upload. Unconfirmed lines carry a note.')}</p>
              <p className="lf-caption">{t('CSV — part, colour, quantity, BrickLink ID and status.')}</p>
              {parts.exports30d > 0 && <p className="lf-caption">{t('Visitors exported this list {n} times in the last 30 days.', { n: t.num(parts.exports30d) })}</p>}
            </section>
            {version && (litor ? (
              <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label={t('From Litor')}>
                <div className="lf-row lf-row--between"><h2 className="lf-h2" style={{ fontSize: 16 }}>{t('From Litor')}</h2>{!version.newer && <Tag color="success" dot>{t('Current')}</Tag>}</div>
                <p className="lf-caption">{t('Version {v}, synced {date}. If the model itself is wrong, fix it in Litor and sync again.', { v: parts.number, date: t.date(parts.readAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) })}</p>
                <div><LitorSoon label={t('Open in Litor')} /></div>
              </section>
            ) : (
              <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label={t('Not from Litor')}>
                <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Not from Litor')}</h2>
                <p className="lf-caption">{t('From a file you uploaded ({file}). To fix a part in the model, upload a new version in Showcase — or connect Litor in Settings › Connections.', { file: version.fileName })}</p>
              </section>
            ))}
            <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label={t('Who can see the parts list')}>
              <h2 className="lf-caption">{t('Who can see the parts list')}</h2>{who}
              <span className="lf-caption">{t('If hidden, the model still shows but part names and numbers don’t.')}</span>
            </section>
            <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-label={t('Changes to this list')}>
              <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Changes to this list')}</h2>
              <History items={parts.history.slice(0, 4)} />
            </section>
          </aside>
        </div>
        <div className="lf-pc__mbar"><Button fullWidth variant="secondary" leadingIcon={<Download size={16} />} onClick={() => setExporting(true)}>{t('Export')}</Button></div>
        <CheckPanel projectId={projectId} line={current} position={idx >= 0 ? { at: idx + 1, of: checks.length } : null} colours={parts.colours} history={parts.history} onClose={() => setOpen(null)} onNext={next} />
        {exporting && <ExportDialog open onClose={() => setExporting(false)} projectId={projectId} revisionId={version?.current?.id ?? ''} title={title} version={parts.number} lines={lines} rare={rare} />}
        <EstimatePanel open={estimating} onClose={() => setEstimating(false)} e={parts.estimate} projectId={projectId} revisionId={version?.current?.id ?? ''} signedIn />
      </>}
      {!parts && who && <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-label={t('Who can see the parts list')}><h2 className="lf-caption">{t('Who can see the parts list')}</h2>{who}</section>}
      <div className="lf-se__note"><Info size={18} aria-hidden /><div><b>{t('Lefa doesn’t sell parts')}</b><p className="lf-caption">{t('Exports use BrickLink part and colour numbers. The cost is an estimate from BrickLink’s listings, not a seller’s price. You buy from BrickLink sellers yourself.')}</p></div></div>
    </div>
  );
}


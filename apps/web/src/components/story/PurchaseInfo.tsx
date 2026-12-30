// 작품 화면(W01)의 "구매 정보" (C01 · PRD R13): 설명서 · 부품 목록 · 부품 구하기 · 모델 파일 · 바깥 판매 링크를 본문 뒤 한 구역으로.
// 로더가 이미 준 것만 쓴다 — 보여 주는 조건과 내려받기 권한은 예전 카드와 같고, 작가가 공개한 것이 없으면 구역 자체가 없다
import { ArrowRight, BookOpen, Box, Download, ExternalLink, FileBox, Flag, Info, List, ShoppingBag, Store } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { createWantedFromProject } from '@/actions/parts';
import { LicenseBadge } from '@/components/LicenseBadge';
import { LinkButton } from '@/components/LinkButton';
import { linkBadge, linkForSale } from '@/components/ProjectLinks';
import { ReportDialog } from '@/components/ReportDialog';
import { ActionButton } from '@/components/studio/ActionButton';
import { sendEvent } from '@/lib/events';
import { useT } from '@/lib/i18n';
import { partsNote } from '@/lib/parts-note';
import { useRoot } from '@/lib/root';
import { Button, DropdownMenu, IconButton, MenuItem, Tag } from '@/ui';
import type { load } from '@api/loaders/project';
import type { PublicLink } from '@api/lib/external-links';

type Data = Awaited<ReturnType<typeof load>>;

function shared(d: Data) {
  return {
    instructions: !!(d.instructions || (d.specs.steps && d.p.kind === 'buildable')),
    parts: !!d.sel && d.topParts.length > 0,
    model: d.p.sourceDownload,
  };
}
export function hasPurchaseInfo(d: Data) {
  const s = shared(d);
  return s.instructions || s.parts || s.model || d.externalLinks.length > 0;
}

const mb = (bytes: number) => (bytes >= 1048576 ? `${Math.round(bytes / 1048576)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

function Row({ icon, title, badge, note, caution, children }: { icon: ReactNode; title: string; badge?: ReactNode; note: string; caution?: string; children: ReactNode }) {
  return (
    <li className="lf-buy__row">
      <span className="lf-buy__icon" aria-hidden>{icon}</span>
      <div style={{ minWidth: 0 }}>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}><h3>{title}</h3>{badge}</div>
        {note && <p className="lf-caption">{note}</p>}
        {caution && <p className="lf-caption" role="note">{caution}</p>}
      </div>
      <div className="lf-buy__actions">{children}</div>
    </li>
  );
}

/** designDiffNote: 작가가 적은 "설계와 실물의 차이" (projects.design_diff_note) — 빈 값이면 안내가 없다 */
export function PurchaseInfo({ d, designDiffNote }: { d: Data; designDiffNote?: string }) {
  const t = useT(); const { commerce } = useRoot(); const [reporting, setReporting] = useState<PublicLink | null>(null);
  const { p, sel, specs, instructions, externalLinks: links, viewerId, has3d } = d;
  const s = shared(d); const reference = partsNote(d.designReference);
  if (!hasPurchaseInfo(d)) return null;
  const tab = (name: string) => `/projects/${p.id}?tab=${name}`;
  const version = sel ? t('Design v{n}', { n: sel.number }) : '';
  const line = (...x: (string | false | null | undefined)[]) => x.filter(Boolean).join(' · ');
  const steps = specs.steps;
  const follow = !!(steps && p.kind === 'buildable' && has3d && sel);
  const file = (format: string) => `/api/projects/${p.id}/missing?all=1&format=${format}&rev=${sel!.id}`;
  const exported = (format: string) => sendEvent({ kind: 'parts_exported', target: { kind: 'project', id: p.id }, detail: format === 'bricklink' ? 'xml' : 'csv' });
  const download = (format: string) => { exported(format); location.href = file(format); };
  const canCsv = p.isOwner || p.permissions.allowDownloads;
  const report = (l: PublicLink) => t('Report the {name} link', { name: l.label });
  return (
    <section id="purchase" className="lf-buy" aria-labelledby="purchase-h">
      <header>
        <h2 id="purchase-h" className="lf-story__h">{t('Buying information')}</h2>
        <p className="lf-caption">{commerce ? t('The creator shared these.') : t('The creator shared these. Lefa takes no money here.')}</p>
      </header>
      <div style={{ minWidth: 0 }}>
        <ul className="lf-buy__rows">
          {s.instructions && (
            <Row icon={<BookOpen size={20} />} title={t('Assembly instructions')} badge={<Tag color="success" dot={false}>{t('Free')}</Tag>}
              note={line(!!steps && t('3D steps: {n}', { n: t.num(steps) }), instructions && `PDF · ${mb(instructions.bytes)}`, version)}>
              {follow ? <LinkButton href={`/projects/${p.id}/build?v=${sel!.number}`} variant="secondary" icon={<Box size={16} />}>{t('Build along in 3D')}</LinkButton>
                : !instructions && <LinkButton href={tab('instructions')} variant="secondary">{t('Open instructions')}</LinkButton>}
              {instructions && <a className="ult-button" data-variant="primary" data-size="md" href={instructions.url} target={instructions.canDownload ? undefined : '_blank'} rel="noreferrer"><span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{t(instructions.canDownload ? 'Download PDF' : 'Open PDF')}</span></a>}
            </Row>
          )}
          {s.parts && (
            <Row icon={<List size={20} />} title={t('Parts list')} note={line(specs.pieces != null && t('Parts: {n}', { n: t.num(specs.pieces) }), t('Kinds: {n}', { n: t.num(d.counts.parts) }), version)} caution={reference ? t(reference) : undefined}>
              <LinkButton href={tab('parts')} variant="secondary">{t('See the list')}</LinkButton>
              {canCsv ? (
                <DropdownMenu aria-label={t('Download (CSV · XML)')} width={220} trigger={<Button variant="secondary" leadingIcon={<Download size={16} />}>{t('Download (CSV · XML)')}</Button>}>
                  <MenuItem onClick={() => download('bl-csv')}>CSV</MenuItem>
                  <MenuItem onClick={() => download('bricklink')}>{t('Wanted List (XML)')}</MenuItem>
                </DropdownMenu>
              ) : <a className="ult-button" data-variant="secondary" data-size="md" href={file('bricklink')} download onClick={() => exported('bricklink')}><span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{t('Download (XML)')}</span></a>}
            </Row>
          )}
          {s.parts && (
            <Row icon={<ShoppingBag size={20} />} title={t('Get the parts')} note={t('Take the list and buy from outside sellers like BrickLink yourself.')}>
              {viewerId ? <ActionButton action={createWantedFromProject.bind(null, p.id, sel!.id, 'plan')} size="md" icon={<ArrowRight size={16} />}>{t('See the purchase plan')}</ActionButton>
                : <LinkButton href={`/login?next=${encodeURIComponent(tab('parts'))}`} variant="secondary" trailing={<ArrowRight size={16} />}>{t('See the purchase plan')}</LinkButton>}
            </Row>
          )}
          {s.model && (
            <Row icon={<FileBox size={20} />} title={t('Model file')} note={t('The original model file the creator opened for download.')}>
              <a className="ult-button" data-variant="secondary" data-size="md" href={`/api/projects/${p.id}/model-file`} download><span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{t('Download the model file')}</span></a>
            </Row>
          )}
          {links.map((l) => {
            const [state, tone] = linkBadge(t, l); const sale = linkForSale(l);
            return (
              <Row key={l.id} icon={<Store size={20} />} title={`${l.label} · ${l.host}`} badge={<Tag color={tone} dot={false}>{t('{state} · another site', { state })}</Tag>}
                note={sale ? t('The creator linked this shop. The seller sets the price and delivery.') : t('Opens another site. This is for reading or following, not buying.')}>
                <a className="ult-button" data-variant="secondary" data-size="md" href={`/out/${l.id}`} target="_blank" rel="noopener noreferrer nofollow ugc" referrerPolicy="no-referrer"
                  aria-label={t('{name}, {state} (opens {host})', { name: l.label, state, host: l.host })}>
                  <span className="ult-button__icon" aria-hidden><ExternalLink size={16} /></span><span className="ult-button__label">{sale ? t('Go to the shop') : t('Go to the site')}</span>
                </a>
                {!p.isOwner && links.length > 1 && <IconButton variant="ghost" icon={<Flag size={16} />} aria-label={report(l)} onClick={() => setReporting(l)} />}
              </Row>
            );
          })}
        </ul>
        {designDiffNote && (
          <div className="lf-buy__diff" role="note">
            <Info size={18} aria-hidden />
            <div><b>{t('The design and the real build differ')}</b><p>{designDiffNote}</p></div>
          </div>
        )}
        <div className="lf-buy__license">
          <p className="lf-caption"><LicenseBadge id={p.permissions.license} /><span>{p.permissions.allowBuilds === false ? t('Ask the creator before you build your own. You can’t resell the instructions or parts list.') : t('You can build your own, but you can’t resell the instructions or parts list.')}</span></p>
          {!p.isOwner && links.length === 1 && <Button variant="ghost" leadingIcon={<Flag size={16} />} aria-label={report(links[0]!)} onClick={() => setReporting(links[0]!)}>{t('Report the link')}</Button>}
        </div>
        {p.rights && <p className="lf-caption">{t('The creator confirmed they made this or may share it.')}</p>}
        {has3d && p.permissions.viewModel !== 'nobody' && <p className="lf-caption">{t('The 3D view is sent to your browser, so copying it can’t be fully prevented. The license still applies.')}</p>}
      </div>
      {reporting && <ReportDialog kind="link" targetId={reporting.id} open onOpenChange={(o) => { if (!o) setReporting(null); }} />}
    </section>
  );
}

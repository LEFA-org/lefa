import { Boxes, Download, ListPlus, MoreHorizontal, PackageCheck, ShoppingBag, Sparkles } from 'lucide-react';
import { getPartsForProject } from '@/actions/commerce';
import { addProjectParts, createWantedFromProject } from '@/actions/parts';
import { LinkButton } from '@/components/LinkButton';
import { money, rateText, stamp, usdBefore } from '@/components/plan/format';
import { HardToFind } from '@/components/plan/HardToFind';
import { ActionButton } from '@/components/studio/ActionButton';
import { useRouter } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { DropdownMenu, IconButton, MenuItem, Progress, Tag, useToast } from '@/ui';
import type { BuildThis as Result } from '@api/lib/queries/parts';
import type { BuildReady as Ready } from '@api/lib/parts/ready';
import { useConfirm } from '@/components/Confirm';
import { useT } from '@/lib/i18n';
import '@/styles/plan.css';

export type PartsView = 'all' | 'have' | 'missing';

// 프로젝트 › Parts 위: 내 부품과 견준 결과 (Figma DC01) 한 카드 — 몇 개를 갖고 있고 무엇이 모자라며, 설명서와 나머지를 사는 값까지.
// 값은 이미 저장된 시세로만 — 화면을 여는 것이 BrickLink를 부르지 않는다. 값을 모르는 부품은 0이 아니라 "값을 모른다"고 쓴다
export function BuildThis({ projectId, revisionId, result, ready, inventoryPieces, signedIn }: {
  projectId: string; revisionId: string; result: Result | null; ready: Ready | null; inventoryPieces: number; signedIn: boolean;
}) {
  const router = useRouter(); const { toast } = useToast(); const { commerce } = useRoot(); const t = useT(); const ask = useConfirm();
  if (!signedIn) return (
    <section className="lf-panel lf-buildthis" aria-label={t('Build this')}>
      <div className="lf-buildthis__head">
        <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">{t('Build this')}</h2><p className="lf-caption">{t('Log in to see how many of these parts you own, what is missing, and about what the rest would cost.')}</p></div>
        <LinkButton href={`/login?next=${encodeURIComponent(`/projects/${projectId}?tab=parts`)}`}>{t('Log in')}</LinkButton>
      </div>
    </section>
  );
  if (!result) return null;
  const s = result.summary;
  const empty = inventoryPieces === 0;
  const exportHref = (f: string) => `/api/projects/${projectId}/missing?rev=${revisionId}&format=${f}`;
  // 이 모델을 이미 갖고 있을 때만 — 사려는 사람이 누르면 전부 "있음"이 된다 (그래서 메뉴 안에, 수를 밝혀 묻는다)
  const builtIt = async () => {
    if (!(await ask({ title: t('Add all {pieces} of this model to My parts? Only do this if you already own the built model.', { pieces: t.plural(s.needPieces, 'piece') }), tone: 'primary' }))) return;
    const r = await addProjectParts(projectId);
    toast({ title: r?.error ?? r?.message ?? t('Added to My parts'), tone: r?.error ? 'danger' : 'success' }); router.refresh();
  };
  const pct = ready ? ready.pct : result.owned;
  const missing = s.missingPieces > 0;
  const b = ready?.buy ?? null;
  const instructions = ready ? [ready.instructions.pdf && 'PDF', ready.instructions.steps > 0 && t('{steps} in 3D', { steps: t.plural(ready.instructions.steps, 'step') })].filter(Boolean).join(' + ') : '';
  const unconfirmed = ready && ready.unconfirmedOwned > 0 ? t.plural(ready.unconfirmedOwned, 'part in My parts is unconfirmed and not counted', 'parts in My parts are unconfirmed and not counted') : null;
  // 비슷한 부품만 있어 고를 것이 남은 수량. 휴대폰은 칸이 좁아 칸 밑 한 줄로, 넓은 화면은 칸 안에
  const checkNote = s.checkKinds && ready ? t('{pieces} not counted as owned: you have a similar part, but not exactly this one', { pieces: t.plural(ready.checkPieces, 'piece') }) : null;
  const usd = b ? usdBefore(t, b.total, b.currency, b.fx) : null;
  return (
    <section className="lf-panel lf-buildthis lf-bt" aria-label={t('Build this')}>
      <div className="lf-bt__head">
        <h2 className="lf-h2">{t('Build this')}</h2>
        <p className="lf-caption">{empty ? t('Add the parts you own to see what you’re missing.') : t('Compared with My parts — {pieces}', { pieces: t.plural(inventoryPieces, 'piece') })}{unconfirmed && <span className="lf-bt__wide"> · {unconfirmed}</span>}</p>
      </div>
      <div className="lf-bt__body">
        <div className="lf-bt__grid" data-cells={ready ? 5 : 3}>
          <div className="lf-bt__cell lf-bt__pct" data-cell="owned">
            <b className="lf-bt__big">{pct}%</b>
            <span className="lf-bt__label lf-bt__wide">{t('Pieces you own')}</span>
            <span className="lf-caption">{t('{have} of {need} pieces · {kinds} of {total} kinds', { have: t.num(s.havePieces), need: t.num(s.needPieces), kinds: t.num(s.haveKinds), total: t.num(s.kinds) })}</span>
            <Progress value={pct} tone={pct === 100 ? 'success' : 'neutral'} label={t('Pieces you own')} />
          </div>
          <div className="lf-bt__cell lf-bt__narrow">
            <b className="lf-bt__big">{t.plural(s.havePieces, 'piece')}</b>
            <span className="lf-bt__label">{t('Pieces you own')}</span>
            <span className="lf-caption">{t.plural(s.haveKinds, 'kind')}</span>
          </div>
          <div className="lf-bt__cell">
            <b className="lf-bt__big">{t.plural(s.missingPieces, 'piece')}</b>
            <span className="lf-bt__label"><span className="lf-bt__narrow">{t('Still needed')}</span><span className="lf-bt__wide">{t('Missing pieces')}</span></span>
            <span className="lf-caption">{t.plural(s.missingKinds + s.checkKinds, 'kind')}</span>
          </div>
          <div className="lf-bt__cell" data-tone={s.checkKinds ? 'warning' : undefined}>
            <b className="lf-bt__big">{t.plural(s.checkKinds, 'kind')}</b>
            <span className="lf-bt__label">{t('Needs a check')}</span>
            <span className="lf-caption">
              {s.checkKinds
                ? <><span className="lf-bt__narrow">{t.plural(ready?.checkPieces ?? 0, 'piece')}</span><span className="lf-bt__wide">{checkNote}</span></>
                : <><span className="lf-bt__narrow">{t('Nothing to choose')}</span><span className="lf-bt__wide">{t('Nothing to choose before buying')}</span></>}
            </span>
          </div>
          {checkNote && <p className="lf-caption lf-bt__narrow lf-bt__full">{checkNote}</p>}
          {ready && <>
            {unconfirmed && <p className="lf-caption lf-bt__narrow lf-bt__full">{unconfirmed}</p>}
            <div className="lf-bt__cell lf-bt__row lf-bt__rowfirst">
              <b className="lf-bt__big">{instructions || t('None yet')}</b>
              <span className="lf-bt__label">{t('Instructions')}</span>
              {instructions
                ? ready.instructions.steps > 0 && <span className="lf-caption lf-bt__wide">{t('Follow along on the 3D model')}</span>
                : <span className="lf-caption">{t('The creator hasn’t added a PDF or 3D steps.')}</span>}
            </div>
            <div className="lf-bt__cell lf-bt__row lf-bt__buy" data-unknown={b && b.total === null ? '' : undefined}>
              <b className="lf-bt__big">{!b ? t('Nothing to buy') : b.total !== null ? t('About {amount}', { amount: money(b.total, b.currency, t.locale) }) : t('Price unknown')}</b>
              <span className="lf-bt__label">{t('Buying the rest')} <span className="lf-bt__narrow"><Tag color="warning" dot>{t('Estimate')}</Tag></span><span className="lf-bt__wide">· {t('Estimate')}</span></span>
              {b && b.unknown > 0 && <span className="lf-caption"><span className="lf-bt__narrow">{t('Price unknown for {pieces}: left out, not counted as 0', { pieces: t.plural(b.unknownPieces, 'part') })}</span><span className="lf-bt__wide">{t('{pieces} left out of the total', { pieces: t.plural(b.unknownPieces, 'piece') })}</span></span>}
              {b && b.priced > 0 && <span className="lf-caption">{t('{x} of {n} kinds have a saved price', { x: t.num(b.priced), n: t.num(b.lines) })} · {b.oldest ? t('{kinds} for sale on BrickLink · stock as of {time}', { kinds: t.plural(b.priced, 'kind'), time: stamp(t, b.oldest) }) : t('{kinds} for sale on BrickLink', { kinds: t.plural(b.priced, 'kind') })}</span>}
              {b && b.noStock > 0 && <span className="lf-caption">{t('{kinds} with nothing for sale right now', { kinds: t.plural(b.noStock, 'kind') })}</span>}
              {usd && <span className="lf-caption">{usd}</span>}
            </div>
          </>}
        </div>
        {!empty && !missing && <p className="lf-caption">{t('You have every piece of this model.')}</p>}
        {commerce && missing && <p className="lf-caption">{t('Lefa can get the missing pieces for you — you see a firm price before you pay.')}</p>}
        {b && <HardToFind lines={b.hard} />}
      </div>
      {/* 휴대폰: 주 단추가 한 줄, 다음 줄에 저장 · ⋯. 넓은 화면: 머리 오른쪽에 ⋯ · 저장 · 주 단추 (row-reverse) */}
      <div className="lf-bt__actions">
        {/* My parts가 비어 있어도 살 수 있다 — 그때는 전부 모자란 것 */}
        {!commerce && missing && <ActionButton action={createWantedFromProject.bind(null, projectId, revisionId, 'plan')} variant="primary" size="md" icon={<Sparkles size={16} />}>{t('Plan purchase')}</ActionButton>}
        {commerce && missing && <ActionButton action={getPartsForProject.bind(null, projectId, revisionId)} variant="primary" size="md" icon={<ShoppingBag size={16} />}>{t('Get parts from Lefa')}</ActionButton>}
        {commerce && missing && <ActionButton action={createWantedFromProject.bind(null, projectId, revisionId, 'plan')} variant="secondary" size="md" icon={<Sparkles size={16} />}>{t('Plan purchase')}</ActionButton>}
        {empty
          ? <LinkButton href="/library?tab=parts" variant="secondary" icon={<Boxes size={16} />}>{t('Add my parts')}</LinkButton>
          : missing && <ActionButton action={createWantedFromProject.bind(null, projectId, revisionId)} variant="secondary" size="md" icon={<ListPlus size={16} />}>{t('Save as Wanted List')}</ActionButton>}
        <DropdownMenu aria-label={t('More')} width={260} trigger={<IconButton variant="ghost" icon={<MoreHorizontal size={16} />} aria-label={t('More')} />}>
          {missing && <MenuItem icon={<Download size={16} />} onClick={() => { location.href = exportHref('bricklink'); }}>{empty ? t('All parts · BrickLink XML') : t('Missing parts · BrickLink XML')}</MenuItem>}
          <MenuItem icon={<PackageCheck size={16} />} onClick={builtIt}>{t('I already own this model — add all to My parts')}</MenuItem>
        </DropdownMenu>
      </div>
      {b && <p className="lf-caption lf-bt__fine">
        {b.source ? `${t('Saved prices only — nothing was looked up when you opened this page.')} ${b.currency !== 'USD' && b.fx ? `${rateText(t, b.currency, b.fx)}. ` : ''}` : `${t('Prices aren’t connected yet, so there are no estimates.')} `}
        {t('Parts only: shipping, seller minimums and fees are not included. An estimate, not a quote.')}
      </p>}
    </section>
  );
}

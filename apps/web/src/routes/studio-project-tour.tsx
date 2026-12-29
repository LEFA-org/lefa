// 웹 투어 게시 전 미리보기 (S02 · 시안 04 · 05 · M04, /studio/projects/:id/tour). 작품 주인만. MEDIA_LAB_V2가 꺼져 있으면 404.
// 게시 전 · 해제 후: 관람객에게 보일 모습 · 놓이는 위치 · 밖에서 보이는 것 · 공개 범위 → 게시. 게시 중: 지금 저장한 버전과 다르면 나란히 견주고 바꾸기. 게시 해제는 확인 창
import { ChevronRight, Eye, Globe, Lock, RefreshCw, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, SegmentedControl, Tag, useToast } from 'ultima-ds';
import { publishTour, unpublishTour } from '@/actions/web-tours';
import { useConfirm } from '@/components/Confirm';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { pointName, TourBlock, TourStage, useNarrow } from '@/components/tour/TourBlock';
import { apiClientLoader } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import type { load } from '@api/loaders/studio-web-tour';
import type { TourDiff, TourView } from '@api/lib/web-tour-config';
import '@/styles/web-tour.css';

export const clientLoader = apiClientLoader<typeof load>('studio-web-tour');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Web tour');

const AUDIENCE = { public: 'Public', unlisted: 'Link-only', private: 'Only me' } as const;
const shortDay = (t: T, iso: string) => t.date(iso, { month: 'short', day: 'numeric' });

export default function StudioWebTour() {
  const d = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter(); const { toast } = useToast(); const confirm = useConfirm(); const narrow = useNarrow();
  const [busy, setBusy] = useState(false);
  const [device, setDevice] = useState('desktop');
  const [picked, setPicked] = useState(-1);
  const live = d.tour.status === 'published';
  const view: TourView | null = live ? d.published : d.draft?.view ?? null;
  const run = async (fn: () => Promise<{ error: string } | { ok: true }>, done: string) => {
    setBusy(true);
    try {
      const r = await fn();
      if ('error' in r) toast({ title: t(r.error), tone: 'danger' });
      else toast({ title: t(done), tone: 'success' });
      router.refresh();
    } finally { setBusy(false); }
  };
  const publish = () => run(() => publishTour(d.tour.id, d.draft!.hash), live ? 'Published version replaced' : 'Web tour published');
  const unpublish = async () => {
    if (!(await confirm({ title: t('Unpublish this web tour?'), description: t('It comes off the work page right away. Your original photos and the project aren’t deleted. Files people already saved can’t be taken back.'), confirmLabel: t.ctx('Unpublish', 'tour') }))) return;
    await run(() => unpublishTour(d.tour.id), 'Web tour unpublished');
  };
  const saveDraft = () => { toast({ title: t('Saved as a draft'), tone: 'success' }); router.push(`/studio/projects/${d.work.id}`); };
  const edit = d.tour.source && <LinkButton href={`/studio/media/projects/${d.tour.source.id}/edit`} variant="secondary">{t('Keep editing')}</LinkButton>;
  const problem = d.problem && (
    <Alert tone="warning" title={t(d.problem)} actions={d.tour.source ? <LinkButton size="sm" href={`/studio/media/projects/${d.tour.source.id}`}>{t('Open the project')}</LinkButton> : undefined}>{null}</Alert>
  );
  const crumbs = (
    <nav className="lf-mcrumbs lf-rd-crumbs" aria-label={t('Breadcrumb')}>
      <Link href="/studio/projects">{t('Works')}</Link><ChevronRight size={14} aria-hidden />
      <Link href={`/studio/projects/${d.work.id}`}>{d.work.title}</Link><ChevronRight size={14} aria-hidden />
      <span aria-current="page">{t('Publish preview')}</span>
    </nav>
  );

  // ── 게시 중
  if (live) {
    const differs = d.differs && !!d.draft && !!d.published && !!d.diff;
    return (
      <div className="lf-wtpub">
        {crumbs}
        <div className="lf-row lf-row--wrap" style={{ gap: 10, alignItems: 'center' }}>
          <h1 className="lf-title">{t('Web tour')}</h1>
          <span data-testid="tour-status"><Tag color="success" dot={false}><Globe size={12} aria-hidden /> {t.ctx('Published', 'tour')}</Tag></span>
          {differs && <Tag color="warning" dot={false}><TriangleAlert size={12} aria-hidden /> {t('Different from the published version')}</Tag>}
        </div>
        {differs && (
          <Alert tone="warning" title={t('Visitors still see the version you published on {date}', { date: shortDay(t, d.tour.publishedAt!) })} data-testid="tour-diff">
            {t('Your changes show only after “Replace published version”. Until then the published one stays as it is.')}
            {d.diff!.reordered && ` ${t('The order changed.')}`}
          </Alert>
        )}
        {problem}
        {differs ? (
          <div className="lf-wtpub__versions">
            <Version title={t('Version visitors see')} when={shortDay(t, d.tour.publishedAt!)} view={d.published!} diff={d.diff!} side="old" />
            <Version title={t('Saved version')} when={t.date(d.tour.source!.updatedAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} view={d.draft!.view} diff={d.diff!} side="new" />
          </div>
        ) : d.published && (
          <div className="lf-wtpub__frame"><TourBlock key="live" view={d.published} preview /></div>
        )}
        <div className="lf-wtpub__foot">
          <Button variant="danger" disabled={busy} onClick={() => void unpublish()}>{t.ctx('Unpublish', 'tour')}</Button>
          <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
            {!differs && <LinkButton href={`/projects/${d.work.id}`} variant="ghost">{t('View the work page')}</LinkButton>}
            {edit}
            {differs && <Button variant="primary" loading={busy} leadingIcon={<RefreshCw size={16} />} onClick={() => void publish()}>{t('Replace published version')}</Button>}
          </div>
        </div>
      </div>
    );
  }

  // ── 게시 전 · 게시 해제 후
  const titled = view?.points.length ?? 0;
  const actions = (
    <div className="lf-wtpub__actions">
      <Button variant="secondary" onClick={saveDraft}>{t('Keep as a draft')}</Button>
      <Button variant="primary" loading={busy} disabled={!d.draft} leadingIcon={<Globe size={16} />} onClick={() => void publish()}>{t('Publish tour')}</Button>
    </div>
  );
  return (
    <div className="lf-wtpub">
      {crumbs}
      <div>
        <h1 className="lf-title">{t('Check before you publish')}</h1>
        <p className="lf-muted" data-testid="tour-status">{t('Not public yet. Visitors see it only after you press Publish below.')}</p>
      </div>
      {problem}
      <div className="lf-wtpub__cols">
        <div className="lf-wtpub__col">
          {view && (
            <>
              <div className="lf-row lf-row--between lf-row--wrap">
                <h2 className="lf-h2">{t('How visitors see it')}</h2>
                {!narrow && <span className="lf-wtpub__seg"><SegmentedControl aria-label={t('Preview size')} value={device} onValueChange={setDevice} options={[{ value: 'desktop', label: t('Desktop') }, { value: 'phone', label: t('Phone') }]} /></span>}
              </div>
              <div className="lf-wtpub__frame" data-phone={(!narrow && device === 'phone') || undefined}>
                {narrow ? (
                  <div className="lf-wtour lf-stack" style={{ gap: 8 }}>
                    <TourStage view={view} at={picked} onPick={setPicked} />
                    {picked >= 0 && <>
                      <span><b>{pointName(t, view.points[picked]!.title, picked)}</b> <span className="lf-muted">{view.points[picked]!.description}</span></span>
                      <Button variant="secondary" onClick={() => setPicked(-1)}>{t('Whole view')}</Button>
                    </>}
                    <span className="lf-caption">{t('Tour of this work, in Overview under About')}</span>
                  </div>
                ) : <>
                  <p className="lf-caption" style={{ marginTop: 0 }}>{t('{title}, Overview tab, under About', { title: d.work.title })}</p>
                  <TourBlock key={d.draft!.hash} view={view} preview />
                </>}
              </div>
              {!narrow && <Alert tone="info" title={t('Only 2D photos and your words are published')}>{t('Original files aren’t sent and location data is removed from photos. Files people already saved can’t be taken back.')}</Alert>}
            </>
          )}
        </div>
        <div className="lf-wtpub__col">
          <section className="lf-panel lf-stack" aria-labelledby="tour-where">
            <b id="tour-where">{t('Where should it go?')}</b>
            {([['Web tour in the text', 'Under About in the Overview tab', true], ['Gallery', 'This doesn’t change', false], ['Cover photo', 'The current cover stays', false]] as const).map(([name, note, on]) => (
              <label key={name} className="lf-check lf-wtpub__place">
                <input type="checkbox" checked={on} disabled readOnly />
                <span className="lf-stack" style={{ gap: 0 }}><b>{t(name)}</b><span className="lf-caption">{t(note)}</span></span>
              </label>
            ))}
          </section>
          {view && (
            <section className="lf-panel lf-stack" aria-labelledby="tour-visible">
              <b id="tour-visible">{t('Visible to others')}</b>
              <ul className="lf-wtpub__rows">
                <li><Eye size={16} aria-hidden />{t('Photos: {n} (location data removed)', { n: view.images.length })}</li>
                <li><Eye size={16} aria-hidden />{t('Titles and descriptions of {n} points', { n: titled })}</li>
                <li><Eye size={16} aria-hidden />{t('The work’s name and your creator name')}</li>
              </ul>
              <b>{t('What stays private')}</b>
              <ul className="lf-wtpub__rows">
                <li><Lock size={16} aria-hidden />{t('Original photo files and download addresses')}</li>
                <li><Lock size={16} aria-hidden />{t('Private notes and other drafts')}</li>
              </ul>
            </section>
          )}
          <section className="lf-panel lf-stack" aria-labelledby="tour-audience" style={{ gap: 4 }}>
            <b id="tour-audience" data-testid="tour-audience">{t('Who can see it: {audience}', { audience: t(AUDIENCE[d.work.audience]) })}</b>
            <span className="lf-caption">{t(d.work.audience === 'private' ? 'It follows the work’s visibility. Until the work is public, only you can see the tour.' : 'It follows the work’s visibility.')}</span>
          </section>
          {!narrow && actions}
        </div>
      </div>
      {narrow && <div className="lf-wtpub__bar">{actions}</div>}
    </div>
  );
}

/** 게시 중 · 지금 저장한 버전 한 칸 (시안 05): 바뀐 포인트를 먼저 보여 준다 */
function Version({ title, when, view, diff, side }: { title: string; when: string; view: TourView; diff: TourDiff; side: 'old' | 'new' }) {
  const t = useT();
  const tag = (id: string): string | null => {
    if (side === 'old') return diff.removed.some((x) => x.id === id) ? t('Removed') : null;
    if (diff.added.some((x) => x.id === id)) return t('Newly added');
    const c = diff.changed.find((x) => x.id === id);
    return c ? [c.name && t('Title changed'), c.text && t('Description changed'), c.photo && t('Photo changed'), c.position && t('Focus moved')].filter(Boolean).join(', ') : null;
  };
  const first = side === 'new' ? diff.added[0]?.id ?? diff.changed[0]?.id : diff.changed[0]?.id ?? diff.removed[0]?.id;
  const [at, setAt] = useState(Math.max(0, view.points.findIndex((p) => p.id === first)));
  return (
    <section className="lf-panel lf-stack lf-wtour" aria-label={title} data-testid={`tour-version-${side}`}>
      <h2 className="lf-h2">{title}</h2>
      <span className="lf-caption">{when} · {t('{n} points', { n: view.points.length })}</span>
      <TourStage view={view} at={at} onPick={setAt} />
      <ol className="lf-wtour__list">
        {view.points.map((p, i) => (
          <li key={p.id}>
            <button type="button" className="lf-wtour__item lf-wtpub__item" data-changed={tag(p.id) ? true : undefined} aria-current={at === i ? 'step' : undefined} onClick={() => setAt(i)}>
              <span className="lf-wtour__num" data-outline aria-hidden>{i + 1}</span>
              <span className="lf-wtour__text"><b>{pointName(t, p.title, i)}</b>{p.description && <span className="lf-wtour__desc">{p.description}</span>}</span>
              {tag(p.id) && <Tag color="warning" dot={false}>{tag(p.id)}</Tag>}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

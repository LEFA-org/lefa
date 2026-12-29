// Studio › Media › New media: 작품 고르기 (MED12) → 이미지 · 회전 영상 (MED13 · MED14 · MEDM02).
// 이미지는 이 화면의 미리보기 뷰어로 바로 만들어 내려받고, 영상은 서버에 자리를 잡은 뒤 작업 화면(/studio/media/:id)에서 만든다.
// 다른 것을 만드는 중이면(busy) 만들기 버튼이 "Add to queue"가 된다 — 걸어 둔 것은 그것이 끝나면 차례로 시작한다 (lib/media/queue)
import { ArrowRight, Box, ChevronLeft, Clapperboard, Loader2, Search } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, Input, Tag, useToast } from 'ultima-ds';
import { cancelMedia, failMedia, finishMedia, mediaDownloaded, startMedia } from '@/actions/media';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { Editor, type MakeInput } from '@/components/media/Editor';
import { NewProject } from '@/components/media/NewProject';
import { QueuePanel } from '@/components/media/Queue';
import { apiClientLoader } from '@/lib/api';
import { useMediaOpened } from '@/lib/events';
import { useT, type T } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { QUEUE_MAX, enqueue, useMediaQueue } from '@/lib/media/queue';
import { startRun } from '@/lib/media/runner';
import { fileName, saveFile, saveResult, thumbOf } from '@/lib/media/store';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import type { ActiveJob, MediaWork } from '@api/lib/media-jobs';
import type { MediaKind } from '@api/lib/media-config';
import { outputSize } from '@api/lib/media-layout';
import type { load } from '@api/loaders/studio-media-new';

export const clientLoader = apiClientLoader<typeof load>('studio-media-new');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError'; // 없는 것 · 남의 것 · 오프라인 (MLST)
export const meta = () => studioTitle('New media');

type Data = Awaited<ReturnType<typeof load>>;
const VIS: Record<string, string> = { public: 'Public', unlisted: 'Link-only', private: 'Private' };
/** "v4 · Public" — 공개하지 않은 것은 상태로 */
export const workState = (t: T, w: Pick<MediaWork, 'status' | 'visibility' | 'version'>) =>
  [w.version ? `v${w.version}` : null, w.status === 'published' ? t(VIS[w.visibility] ?? w.visibility) : w.status === 'draft' ? t('Private draft') : w.status === 'archived' ? t('Archived') : t('Private')].filter(Boolean).join(' · ');

export default function NewMedia() {
  const d = useLoaderData<typeof clientLoader>();
  // v2가 꺼졌는데 작품에서 목적을 갖고 들어왔다 (Studio IA v2 S6) — 쓸 수 없는 화면이라 "Media Lab을 열었다"로 세지 않는다
  if (d.mode === 'unavailable') return <Unavailable back={d.back} toWork={d.toWork} />;
  return <><MediaOpened />{d.mode === 'wizard' && d.wizard ? <ForWork d={d.wizard}><NewProject works={d.wizard.works} samples={d.wizard.samples} brands={d.wizard.brands} tour={d.wizard.tour} entry={d.wizard.entry} loops={d.wizard.loops} /></ForWork> // Media Lab v2 (MLS02)
    : d.mode === 'pick' || !d.work ? <Pick d={d} /> : <Edit d={d as Data & { work: MediaWork }} />}</>;
}

/** 퍼널: Media Lab을 열었다 (작품에서 바로 온 경우도) */
function MediaOpened() { useMediaOpened(); return null; }

/**
 * 작품에서 왔을 때(?source=work&work=, "Make a video"): 그 작품에 이미 연결한 프로젝트를 먼저 알린다 (새로 만들지 않고 열 수 있게).
 * 그 작품이 아직 쓸 수 없으면(모델 · 사진이 없다) 왜 다른 것이 골라져 있는지 알린다
 */
function ForWork({ d, children }: { d: NonNullable<Data['wizard']>; children: ReactNode }) {
  const t = useT(); const sp = useSearchParams();
  const id = sp.get('source') === 'work' ? sp.get('work')?.toLowerCase() : null;
  const work = id ? d.works.find((w) => w.id === id) : undefined;
  if (!work) return children;
  const usable = work.model !== 'none' || work.photos > 0;
  return (
    <div className="lf-stack">
      {d.linked.length > 0 && (
        <Alert tone="info" icon={<Clapperboard size={16} />} title={t('You already have a video project for {title}', { title: work.title })} data-testid="linked-projects"
          actions={<>{d.linked.map((p) => <LinkButton key={p.id} href={`/studio/media/projects/${p.id}`} size="sm">{t('Open {title}', { title: p.title })}</LinkButton>)}</>}>
          {t('Open it to keep going, or make a new one below.')}
        </Alert>
      )}
      {!usable && (
        <Alert tone="warning" title={t('{title} has no 3D model or photos yet', { title: work.title })}>
          {t('Add a model or photos to the work first, or start from something else below.')}
        </Alert>
      )}
      {children}
    </div>
  );
}

/** Media Lab v2가 꺼져 있을 때 작품에서 온 새 작업 주소: 옛 편집기로 보내지 않고 알린 뒤 작품으로 돌려보낸다 (돌아갈 주소는 서버가 만든다) */
function Unavailable({ back, toWork }: { back: string; toWork: boolean }) {
  const t = useT();
  return (
    <div className="lf-stack lf-mnew">
      <h1 className="lf-title">{t('New media')}</h1>
      <Alert tone="info" title={t('This isn’t available yet')} data-testid="media-entry-unavailable"
        actions={<LinkButton href={back} variant="primary" size="sm" icon={<ChevronLeft size={16} />}>{toWork ? t('Back to your work') : t('Back to your works')}</LinkButton>}>
        {t('Editing from a work in Media Lab is coming soon. Nothing was made and your work hasn’t changed.')}
      </Alert>
    </div>
  );
}

function Pick({ d }: { d: Data }) {
  const t = useT(); const router = useRouter(); const sp = useSearchParams();
  const [q, setQ] = useState(''); const [chosen, setChosen] = useState<string | null>(null);
  const works = d.works.filter((w) => !q || w.title.toLowerCase().includes(q.toLowerCase()));
  const pick = d.works.find((w) => w.id === chosen) ?? null;
  const kind = sp.get('kind') === 'video' ? 'video' : 'image';
  const go = (id: string) => router.push(`/studio/media/new?work=${id}&kind=${kind}`);
  return (
    <div className="lf-stack lf-mnew">
      <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media Lab')}</Link><span aria-hidden>›</span><span aria-current="page">{t('New media')}</span></nav>
      {d.work === null && d.mode === 'edit' && <Alert tone="warning" title={t('That work wasn’t found.')}>{t('Pick one of your works below.')}</Alert>}
      <div className="lf-row lf-row--between lf-row--wrap" style={{ alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 4 }}>
          <h1 className="lf-title">{t('Pick a work')}</h1>
          <p className="lf-muted">{t('Images and videos are made from a work’s 3D model. The work can be public, link-only or private. Only you see them until you share them.')}</p>
        </div>
        <Input type="search" aria-label={t('Search your works')} placeholder={t('Search your works')} leadingIcon={<Search size={16} />} value={q} onChange={(e) => setQ(e.currentTarget.value)} style={{ width: 280 }} />
      </div>
      {d.works.length === 0 ? (
        <div className="lf-panel lf-stack" style={{ alignItems: 'center', textAlign: 'center' }}>
          <Box size={20} aria-hidden /><b>{t('No works yet')}</b><p className="lf-muted">{t('Add a work with a 3D model first, then make images and videos of it here.')}</p>
          <LinkButton href="/studio/projects/new" variant="primary">{t('New work')}</LinkButton>
        </div>
      ) : (
        <div className="lf-mworks" role="radiogroup" aria-label={t('Works')}>
          {works.map((w) => {
            const ok = w.model === 'ready';
            return (
              <label key={w.id} className="lf-mwork" data-on={chosen === w.id || undefined} data-off={!ok || undefined}>
                <input type="radio" name="media-work" value={w.id} className="lf-visually-hidden" disabled={!ok} checked={chosen === w.id} onChange={() => setChosen(w.id)} onDoubleClick={() => ok && go(w.id)} />
                <span className="lf-mwork__img">
                  {w.cover ? <img src={w.cover} alt="" loading="lazy" /> : <Box size={22} aria-hidden />}
                  <span className="lf-mwork__tag">{ok ? <Tag color="success">{t('3D ready')}</Tag> : w.model === 'converting' ? <Tag color="info">{t('Preparing 3D · {pct}%', { pct: w.progress ?? 0 })}</Tag> : <Tag color="neutral">{t('Photos only')}</Tag>}</span>
                </span>
                <b className="lf-clamp1">{w.title}</b>
                <span className="lf-caption">{ok ? workState(t, w) : w.model === 'converting' ? t('Ready once its 3D model is prepared') : t('No 3D model — add one in Work editor')}</span>
              </label>
            );
          })}
        </div>
      )}
      <div className="lf-mbar lf-mbar--pick">
        <div className="lf-stack lf-grow" style={{ gap: 2 }}>
          {pick ? <><b>{pick.title}</b><span className="lf-caption">{t('3D model v{v} · {n} pieces', { v: pick.version ?? 1, n: t.num(pick.parts ?? 0) })}</span></> : <span className="lf-caption">{t('Pick a work with a 3D model.')}</span>}
        </div>
        <LinkButton href="/studio/media" variant="ghost">{t('Cancel')}</LinkButton>
        <Button variant="primary" disabled={!pick} trailingIcon={<ArrowRight size={16} />} onClick={() => pick && go(pick.id)}>{t('Continue')}</Button>
      </div>
    </div>
  );
}

function Edit({ d }: { d: Data & { work: MediaWork } }) {
  const t = useT(); const router = useRouter(); const sp = useSearchParams(); const { toast } = useToast(); const { viewer } = useRoot();
  const w = d.work; const usage = d.usage!;
  const queueFull = useMediaQueue(viewer?.id ?? null).items.length >= QUEUE_MAX;
  const kind: MediaKind = sp.get('kind') === 'video' || (!sp.get('kind') && d.from?.kind === 'video') ? 'video' : 'image';
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<ActiveJob | null>(d.active);
  const [limitHit, setLimitHit] = useState(false);
  // ?mp=<Media Lab v2 프로젝트>: 그 프로젝트의 "Make an image or video"에서 왔다 — 만든 것이 프로젝트의 Exports에 붙는다 (서버가 내 프로젝트 · 이 작품인지 확인)
  const mediaProjectId = useRoot().mediaV2 ? sp.get('mp') : null;
  const u = usage[kind]; const over = u.limit !== null && u.used >= u.limit;
  const setKind = (k: MediaKind) => { const q = new URLSearchParams(sp); q.set('kind', k); router.replace(`/studio/media/new?${q}`, { scroll: false }); };
  const initial = useMemo(() => d.from ? { ...d.from, aspect: (sp.get('aspect') as never) ?? d.from.aspect, format: d.from.format as never } : sp.get('aspect') ? { aspect: sp.get('aspect') as never } : undefined, [d.from, sp]);

  if (w.model !== 'ready' || !w.revisionId) return (
    <div className="lf-stack">
      <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media Lab')}</Link><span aria-hidden>›</span><Link href="/studio/media/new">{t('New media')}</Link><span aria-hidden>›</span><span aria-current="page">{w.title}</span></nav>
      <Alert tone="info" title={t('{title} has no 3D model yet', { title: w.title })}
        actions={<><LinkButton href="/studio/media/new" variant="primary" size="sm">{t('Pick another work')}</LinkButton><LinkButton href={`/studio/projects/${w.id}`} size="sm">{t('Open Work editor')}</LinkButton></>}>
        {w.model === 'converting' ? t('Its 3D model is still being prepared. Come back when it’s ready.') : t('Add a model in Work editor › Overview, or pick another work.')}
      </Alert>
    </div>
  );

  const make = async (m: MakeInput) => {
    // 다른 것을 만드는 중인 걸 이미 알고 눌렀다 = "Add to queue". 그래도 먼저 시작해 본다 (그 사이 끝났으면 바로 만든다)
    const queueing = !!active;
    setBusy(true); setLimitHit(false);
    const labels = { title: w.title, byline: t('by {name}', { name: d.creator }) };
    try {
      const r = await startMedia({ projectId: w.id, kind: m.kind, aspect: m.aspect, format: m.format, settings: m.settings, mediaProjectId });
      if ('error' in r) {
        if (r.code === 'busy' && r.active) {
          setActive(r.active);
          if (queueing && viewer) {
            const ok = enqueue(viewer.id, { projectId: w.id, mediaProjectId, kind: m.kind, aspect: m.aspect, format: m.format, settings: m.settings, title: w.title, labels }) === 'added';
            toast(ok ? { title: t('Added to the queue'), description: t('It starts when “{title}” is done.', { title: r.active.title }), tone: 'success' } : { title: t('The queue is full'), tone: 'danger' });
          }
        } else if (r.code === 'limit') setLimitHit(true);
        else toast({ title: t(r.error), tone: 'danger' });
        return;
      }
      setActive(null);
      if (m.kind === 'video') {
        startRun({ id: r.jobId, token: r.token, kind: 'video', aspect: m.aspect, format: m.format, revisionId: r.revisionId, settings: m.settings, labels, title: w.title });
        router.push(`/studio/media/${r.jobId}`);
        return;
      }
      // 이미지: 이 미리보기 그대로 출력 크기로
      const size = outputSize('image', m.aspect);
      try {
        const { checkFile, renderImage } = await import('@/lib/media/render');
        const blob = await renderImage(m.model.viewer, { bounds: m.model.bounds, size, background: m.settings.background, text: m.settings.text, labels, format: m.format as 'png' | 'jpg' });
        const bad = await checkFile(blob, { format: m.format, size }); if (bad) throw new Error(bad);
        const fin = await finishMedia(r.token, { format: m.format, width: size.width, height: size.height, bytes: blob.size });
        if ('error' in fin) throw new Error(fin.error);
        const bmp = await createImageBitmap(blob); const thumb = thumbOf(bmp, size.width, size.height); bmp.close();
        await saveResult({ jobId: r.jobId, blob, name: w.title, thumb, at: Date.now() });
        saveFile(blob, fileName(w.title, m.aspect, m.format)); void mediaDownloaded(r.jobId);
        toast({ title: t('Image downloaded'), description: t('It’s also in Media on this device.'), tone: 'success' });
        router.refresh();
      } catch (e) {
        await failMedia(r.token, e instanceof Error ? e.message : String(e)).catch(() => undefined);
        toast({ title: t('Couldn’t make the image'), description: t(e instanceof Error ? e.message : 'Something went wrong.'), tone: 'danger' });
      }
    } finally { setBusy(false); }
  };

  const stopActive = async () => {
    if (!active) return;
    await cancelMedia(active.id); setActive(null);
  };
  const notices = <>
    {active && (
      <Alert tone="info" title={t('One at a time')} actions={<><LinkButton href={`/studio/media/${active.id}`} size="sm">{t('Open it')}</LinkButton><Button size="sm" variant="ghost" onClick={stopActive}>{t('Cancel that one and start')}</Button></>}>
        {queueFull ? t('“{title} · {aspect}” is still rendering ({pct}%), and the queue is full ({max}). Remove one from the queue or wait.', { title: active.title, aspect: active.aspect, pct: active.progress, max: QUEUE_MAX })
          : t('“{title} · {aspect}” is still rendering ({pct}%). Add this one to the queue and it starts when that one is done.', { title: active.title, aspect: active.aspect, pct: active.progress })}
      </Alert>
    )}
    <QueuePanel />
    {(over || limitHit) && (
      <Alert tone="warning" title={kind === 'video' ? t('You’ve made all {n} videos for this month', { n: u.limit ?? 0 }) : t('You’ve made all {n} images for this month', { n: u.limit ?? 0 })}>
        {t('Your limit resets on {date}. Downloads of what you already made still work.', { date: t.date(u.resetsAt, { month: 'short', day: 'numeric' }) })}
      </Alert>
    )}
  </>;
  const workPanel = (
    <section className="lf-mpanel lf-mworkcard" aria-label={t('Work')}>
      <h2 className="lf-mpanel__title lf-hide-mobile">{t('Work')}</h2>
      <div className="lf-row" style={{ gap: 12 }}>
        <span className="lf-mworkcard__img">{w.cover ? <img src={w.cover} alt="" /> : <Box size={18} aria-hidden />}</span>
        <span className="lf-stack lf-grow" style={{ gap: 2 }}><b className="lf-clamp1">{w.title}</b><span className="lf-caption">{t('3D model {state}', { state: workState(t, w) })}</span></span>
        <LinkButton href={`/studio/media/new?kind=${kind}`} variant="ghost" size="sm">{t('Change')}</LinkButton>
      </div>
    </section>
  );
  const usageLine = u.limit === null ? t('No monthly limit') : kind === 'video'
    ? t('Uses 1 of your {limit} videos this month · {used} used', { limit: u.limit, used: u.used })
    : t('Images this month: {used} of {limit}', { used: u.used, limit: u.limit });
  return (
    <div className="lf-stack lf-mnew" style={{ gap: 12 }}>
      <div className="lf-row lf-row--between">
        <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}>
          <Link href="/studio/media/new" className="lf-mcrumbs__back" aria-label={t('Back')}><ChevronLeft size={18} /></Link>
          <Link href="/studio/media" className="lf-hide-mobile">{t('Media Lab')}</Link><span aria-hidden className="lf-hide-mobile">›</span>
          <Link href={`/studio/media/new?kind=${kind}`} className="lf-hide-mobile">{t('New media')}</Link><span aria-hidden className="lf-hide-mobile">›</span>
          <span aria-current="page">{w.title}</span>
        </nav>
        {busy && <Loader2 size={16} className="lf-spin" aria-label={t('Working…')} />}
      </div>
      <Editor key={w.id} mode="studio" kind={kind} onKind={setKind} work={{ id: w.id, title: w.title, revisionId: w.revisionId!, camera: w.camera, parts: w.parts }} creator={d.creator}
        initial={initial} workPanel={workPanel} notices={notices} usage={usageLine} busy={busy} disabled={over || (!!active && queueFull)} queue={!!active}
        onMake={make} onCancel={() => router.push('/studio/media')} />
    </div>
  );
}

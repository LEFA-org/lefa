// Media Lab v2 · 파일 확인 (D4 MLS03a 변환 중 · MLS03b 경고 · MLS03c 실패). 고정한 모델 버전의 실제 변환 상태를 읽는다 — 숫자는 변환 결과에 있을 때만 보인다(지어내지 않는다).
// 경고(그려지지 않는 부품 · 조립 단계 없음)는 계속 갈 수 있고, 실패(파일을 못 읽음)는 막는다. 변환 중이면 몇 초마다 다시 읽는다. 주인만, MEDIA_LAB_V2가 꺼져 있으면 404
import { AlertTriangle, ArrowRight, Box, CheckCircle2, Image as ImageIcon, Loader2, Video, XCircle } from 'lucide-react';
import { useEffect } from 'react';
import { useLoaderData } from 'react-router';
import { Progress } from 'ultima-ds';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { assetName } from '@/components/media/MyMedia';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import type { load } from '@api/loaders/studio-media-project-check';

export const clientLoader = apiClientLoader<typeof load>('studio-media-project-check');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError'; // 없는 것 · 남의 것 · 오프라인 (MLST)
export const meta = () => studioTitle('Checking your files');

export default function MediaProjectCheck() {
  const { project: p } = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter();
  const m = p.model; const state = m?.state ?? null;
  useEffect(() => { if (state !== 'converting') return; const i = setInterval(() => router.refresh(), 3000); return () => clearInterval(i); }, [state, router]);
  const failedFiles = p.assets.filter((a) => a.status === 'failed');
  const notes = m?.state === 'ready' ? (m.unmatched && m.unmatched.undrawn > 0 ? 1 : 0) + (m.steps === false ? 1 : 0) : 0;
  const blocked = state === 'failed' || state === 'missing' || (!m && !p.assets.some((a) => a.status === 'ready'));
  const overview = `/studio/media/projects/${p.id}`;

  const [title, sub] = state === 'converting' ? [t('Getting your model ready'), t('We’re reading the file. You can leave this page; it keeps going.')]
    : state === 'failed' ? [t('We couldn’t read this model'), t('The file may be damaged or use something we can’t read yet. Your work isn’t changed.')]
    : state === 'missing' ? [t('The model version this project used is gone'), t('It was deleted from the work. Start a new project from the work to use its current model.')]
    : state === 'ready' ? [notes ? t('Your model is ready, with {n}', { n: t.plural(notes, 'note') }) : t('Your model is ready'), notes ? t('You can go on. These only change how the video looks.') : t('Nothing is missing. You can go on.')]
    : failedFiles.length ? [t('{n} couldn’t be added', { n: t.plural(failedFiles.length, 'file') }), t('The others are ready. You can go on without them.')]
    : [t('Your files are ready'), t('You can go on.')];

  return (
    <div className="lf-stack lf-mv2 lf-mcheck">
      <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media')}</Link><span aria-hidden>›</span><Link href={overview}>{p.title}</Link><span aria-hidden>›</span><span aria-current="page">{t('Checking your files')}</span></nav>
      <div className="lf-stack" style={{ gap: 4 }}><h1 className="lf-title">{title}</h1><p className="lf-muted">{sub}</p></div>
      <div className="lf-mcheck__grid">
        <div className="lf-mcheck__stage">{p.cover ? <img src={p.cover} alt="" /> : <Box size={28} aria-hidden />}</div>
        <section className="lf-panel lf-stack" aria-labelledby="mc-found" role={state === 'converting' ? 'status' : undefined}>
          <b id="mc-found">{t('What we found')}</b>
          <ul className="lf-mcheck__list">
            {state === 'converting' && <li><Loader2 size={16} className="lf-spin" aria-hidden /><span className="lf-stack" style={{ gap: 6, flex: 1 }}>{t('Reading the model · {pct}%', { pct: m!.pct ?? 0 })}<Progress value={m!.pct ?? 0} label={t('Progress')} /></span></li>}
            {state === 'failed' && <li data-tone="danger"><XCircle size={16} aria-hidden /><span className="lf-stack" style={{ gap: 2 }}>{t('The model file couldn’t be read')}{m!.failure && <span className="lf-caption">{m!.failure}</span>}</span></li>}
            {state === 'missing' && <li data-tone="danger"><XCircle size={16} aria-hidden />{t('The model version was deleted')}</li>}
            {state === 'ready' && <li data-tone="success"><CheckCircle2 size={16} aria-hidden />{m!.parts ? t('Model read: {n} parts', { n: t.num(m!.parts) }) : t('Model read')}</li>}
            {state === 'ready' && m!.unmatched && m!.unmatched.undrawn > 0 && (
              <li data-tone="warning"><AlertTriangle size={16} aria-hidden /><span className="lf-stack" style={{ gap: 2 }}>
                {t('{n} have no 3D shape', { n: t.plural(m!.unmatched.undrawn, 'part') })}
                <span className="lf-caption">{t('They will be left out of the video.')}{m!.unmatched.skipped.length ? ` ${t('Parts: {list}', { list: m!.unmatched.skipped.map((s) => s.designation).join(', ') })}` : ''}</span>
              </span></li>
            )}
            {state === 'ready' && m!.steps === false && (
              <li data-tone="warning"><AlertTriangle size={16} aria-hidden /><span className="lf-stack" style={{ gap: 2 }}>{t('No build steps in this file')}<span className="lf-caption">{t('Building up will be a visual effect, not your real build order.')}</span></span></li>
            )}
            {p.assets.map((a, i) => (
              <li key={a.id} data-tone={a.status === 'failed' ? 'danger' : 'success'}>
                {a.status === 'failed' ? <XCircle size={16} aria-hidden /> : a.kind === 'video' ? <Video size={16} aria-hidden /> : <ImageIcon size={16} aria-hidden />}
                <span className="lf-stack" style={{ gap: 2 }}>{assetName(t, a, i)}{a.status === 'failed' && <span className="lf-caption">{t(a.error ?? 'Something went wrong.')}</span>}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="lf-mwiz__bar">
        <span />
        <span className="lf-row lf-row--wrap">
          {state === 'failed' && p.work && <LinkButton href={`/studio/projects/${p.work.id}`}>{t('Open the work')}</LinkButton>}
          <LinkButton href="/studio/media/new">{t('Use another file')}</LinkButton>
          {!blocked && <LinkButton href={overview} variant="primary" icon={<ArrowRight size={16} />}>{t('Continue')}</LinkButton>}
          {blocked && <LinkButton href={overview}>{t('Go to the project')}</LinkButton>}
        </span>
      </div>
    </div>
  );
}

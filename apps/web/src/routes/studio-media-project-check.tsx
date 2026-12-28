// Media Lab v2 · 파일 확인 (D4 MLS03a 변환 중 · MLS03b 경고 · MLS03c 실패). 고정한 모델 버전의 실제 변환 상태를 읽는다 — 숫자는 변환 결과에 있을 때만 보인다(지어내지 않는다).
// 경고(그려지지 않는 부품 · 조립 단계 없음 · 큰 모델)는 계속 갈 수 있고, 실패(파일을 못 읽음)는 막는다. 새 프로젝트에서 왔으면(?auto=1) 변환이 끝나고 알릴 것이 없을 때 저절로 편집기로 넘어간다 — 알릴 것이 있으면 Continue. 변환 중이면 다시 읽는다 — 3초에서 시작해 15초까지 늘리고,
// 탭이 가려져 있으면 쉬고, 화면을 떠나면 멈춘다. 워커가 바빠 아직 시작하지 않았으면(waiting) 그렇다고 말한다. 주인만, MEDIA_LAB_V2가 꺼져 있으면 404
import { AlertTriangle, ArrowRight, Box, CheckCircle2, Circle, FileX2, Image as ImageIcon, Info, Loader2, Music, Video, XCircle } from 'lucide-react';
import { useEffect, useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { Progress } from 'ultima-ds';
import { cancelMediaProjectConversion } from '@/actions/media-projects';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { assetName } from '@/components/media/MyMedia';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { Alert, Button, Dialog, useToast } from '@/ui';
import { MEDIA_CONFIG } from '@api/lib/media-config';
import { CHECK_POLL, checkAutoContinues, convertSteps, slowConversion } from '@api/lib/media-project-config';
import type { load } from '@api/loaders/studio-media-project-check';
import '@/styles/media-w2d.css';
import { versionSwitchable } from '@/lib/media/model-version';
import { countText } from '@/lib/media/count-text';

export const clientLoader = apiClientLoader<typeof load>('studio-media-project-check');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError'; // 없는 것 · 남의 것 · 오프라인 (MLST)
export const meta = () => studioTitle('Checking your files');

export default function MediaProjectCheck() {
  const { project: p, facts } = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter(); const auto = useSearchParams().get('auto') === '1';
  const m = p.model; const state = m?.state ?? null;
  // 변환 중이면 다시 읽는다: 간격을 조금씩 늘리고(느린 워커에 요청을 쌓지 않게), 탭이 가려져 있으면 쉬었다가 돌아오면 바로. 떠나면(언마운트) 멈춘다
  useEffect(() => {
    if (state !== 'converting') return;
    let wait: number = CHECK_POLL.firstMs; let timer: ReturnType<typeof setTimeout> | undefined; let stopped = false;
    const tick = () => {
      if (stopped) return;
      if (document.visibilityState === 'hidden') { timer = undefined; return; }
      router.refresh(); wait = Math.min(CHECK_POLL.maxMs, Math.round(wait * CHECK_POLL.factor)); timer = setTimeout(tick, wait);
    };
    const onShow = () => { if (document.visibilityState === 'visible' && !timer && !stopped) tick(); };
    timer = setTimeout(tick, wait);
    document.addEventListener('visibilitychange', onShow);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', onShow); };
  }, [state, router]);
  const failedFiles = p.assets.filter((a) => a.status === 'failed');
  const large = state === 'ready' && (m!.parts ?? 0) > MEDIA_CONFIG.largeModelParts;
  const notes = state === 'ready' ? (m!.unmatched && m!.unmatched.undrawn > 0 ? 1 : 0) + (m!.steps === false ? 1 : 0) + (large ? 1 : 0) : 0;
  const blocked = state === 'failed' || state === 'missing' || (!m && !p.assets.some((a) => a.status === 'ready' && a.kind !== 'audio'));
  const overview = `/studio/media/projects/${p.id}`;
  const editor = `${overview}/edit`;
  // Continue 링크(변환 중에도 보인다)는 ?auto=1 없이 /edit로 가는 보통 이동(push)이다 — 눌러서 간 경우는 이 화면이 기록에 남아 뒤로 가면 돌아온다. 저절로 가는 쪽(아래 goOn)만 replace
  // 새 프로젝트에서 왔고 다 읽었고 알릴 것이 없으면 편집기로 (replace — 뒤로 가기가 이 화면으로 되돌아오지 않게).
  // 한계: 편집기에서 뒤로 한 번이면 이 화면이 아니라 새 프로젝트 화면(입력은 비어 있다)으로 간다 — 이 화면을 기록에서 바꿔 넣었기 때문이다
  const goOn = checkAutoContinues({ auto, state, notes, failedFiles: failedFiles.length });
  useEffect(() => { if (goOn) router.replace(editor); }, [goOn, editor, router]);
  const uploaded = !!m?.uploaded;
  // 올린 파일의 변환을 창작자가 멈췄다 (S-1) — 실패와 다른 말로
  const cancelled = state === 'failed' && uploaded && m!.failureStep === 'cancelled';
  const slow = state === 'converting' && slowConversion(m!.since, Date.now());
  const photosReady = p.assets.some((a) => a.status === 'ready' && a.kind !== 'audio');

  const [title, sub] = state === 'converting' ? [t('Getting your model ready'), t('We’re reading the file. You can leave this page; it keeps going.')]
    : cancelled ? [t('You cancelled reading this file'), t('Nothing was kept from it. Your original file wasn’t changed.')]
    : state === 'failed' && uploaded ? [t('We couldn’t read this file'), t('Nothing was changed. Your original file is still safe.')]
    : state === 'failed' ? [t('We couldn’t read this model'), t('The file may be damaged or use something we can’t read yet. Your work isn’t changed.')]
    : state === 'missing' ? [t('The model version this project used is gone'), t('It was deleted from the work. Start a new project from the work to use its current model.')]
    : state === 'ready' ? [notes ? countText(t, notes, 'Your model is ready, with {n} note', 'Your model is ready, with {n} notes') : t('Your model is ready'), notes ? t('You can go on. These only change how the video looks.') : t('Nothing is missing. You can go on.')]
    : failedFiles.length ? [countText(t, failedFiles.length, '{n} file couldn’t be added', '{n} files couldn’t be added'), t('The others are ready. You can go on without them.')]
    : [t('Your files are ready'), t('You can go on.')];
  const facts1 = state === 'ready' ? [m!.parts ? t('{n} parts', { n: t.num(m!.parts) }) : null, facts.steps ? t.plural(facts.steps, 'step') : null, facts.size].filter(Boolean).join(' · ') : '';

  return (
    <div className="lf-stack lf-mv2 lf-mcheck">
      <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media Lab')}</Link><span aria-hidden>›</span><Link href={overview}>{p.title}</Link><span aria-hidden>›</span><span aria-current="page">{t('Checking your files')}</span></nav>
      <div className="lf-stack" style={{ gap: 4 }}><h1 className="lf-title">{title}</h1><p className="lf-muted">{sub}</p></div>
      <div className="lf-mcheck__grid">
        <div className="lf-mcheck__stage">
          {state === 'failed' && uploaded ? <span className="lf-stack lf-mcheck__file"><FileX2 size={32} aria-hidden /><b>{m!.fileName ?? m!.title}</b></span>
            : p.cover ? <img src={p.cover} alt="" /> : <Box size={28} aria-hidden />}
        </div>
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          <section className="lf-panel lf-stack" aria-labelledby="mc-found" role={state === 'converting' ? 'status' : undefined}>
            <b id="mc-found">{state === 'converting' ? t('Progress') : state === 'failed' && uploaded ? t('What happened') : t('What we found')}</b>
            <ul className="lf-mcheck__list">
              {state === 'converting' && m!.stage === 'waiting' && (
                <li><Loader2 size={16} className="lf-spin" aria-hidden /><span className="lf-stack" style={{ gap: 2 }}>{t('Waiting to start')}<span className="lf-caption">{t('Lefa is reading other models right now. Yours starts soon.')}</span></span></li>
              )}
              {state === 'converting' && m!.stage !== 'waiting' && convertSteps(m!.stage, m!.pct ?? 0).map((s) => (
                <li key={s.label} data-tone={s.state === 'done' ? 'success' : undefined}>
                  {s.state === 'done' ? <CheckCircle2 size={16} aria-hidden /> : s.state === 'now' ? <Loader2 size={16} className="lf-spin" aria-hidden /> : <Circle size={16} aria-hidden />}
                  <span className="lf-stack" style={{ gap: 6, flex: 1 }}>{s.state === 'now' ? t('{step} · {pct}%', { step: t(s.label), pct: s.pct }) : t(s.label)}{s.state === 'now' && <Progress value={s.pct} label={t('Progress')} />}</span>
                </li>
              ))}
              {cancelled && <li data-tone="warning"><XCircle size={16} aria-hidden /><span className="lf-stack" style={{ gap: 2 }}>{t('Reading the file was cancelled')}<span className="lf-caption">{t('Try another file, or upload this one again to start over.')}</span></span></li>}
              {state === 'failed' && !cancelled && <li data-tone="danger"><XCircle size={16} aria-hidden /><span className="lf-stack" style={{ gap: 2 }}>{t('The model file couldn’t be read')}{m!.failure && <span className="lf-caption">{t(m!.failure)}</span>}</span></li>}
              {state === 'missing' && <li data-tone="danger"><XCircle size={16} aria-hidden />{t('The model version was deleted')}</li>}
              {state === 'ready' && <li data-tone="success"><CheckCircle2 size={16} aria-hidden /><span className="lf-stack" style={{ gap: 2 }}>{m!.parts ? t('Model read: {n} parts', { n: t.num(m!.parts) }) : t('Model read')}{facts1 && <span className="lf-caption" data-testid="mc-facts">{[m!.title, facts1].join(' · ')}</span>}</span></li>}
              {state === 'ready' && m!.unmatched && m!.unmatched.undrawn > 0 && (
                <li data-tone="warning"><AlertTriangle size={16} aria-hidden /><span className="lf-stack" style={{ gap: 2 }}>
                  {t('{n} have no 3D shape', { n: t.plural(m!.unmatched.undrawn, 'part') })}
                  <span className="lf-caption">{t('They will be left out of the video.')}{m!.unmatched.skipped.length ? ` ${t('Parts: {list}', { list: m!.unmatched.skipped.map((s) => s.designation).join(', ') })}` : ''}</span>
                </span></li>
              )}
              {state === 'ready' && m!.steps === false && (
                <li data-tone="warning"><AlertTriangle size={16} aria-hidden /><span className="lf-stack" style={{ gap: 2 }}>{t('No build steps in this file')}<span className="lf-caption">{t('Building up will be a visual effect, not your real build order.')}</span></span></li>
              )}
              {large && (
                <li data-tone="warning"><AlertTriangle size={16} aria-hidden /><span className="lf-stack" style={{ gap: 2 }}>{t('This model is large ({n} pieces)', { n: t.num(m!.parts!) })}<span className="lf-caption">{t('Rendering may be slow on this device. A smaller size is faster.')}</span></span></li>
              )}
              {p.assets.map((a, i) => (
                <li key={a.id} data-tone={a.status === 'failed' ? 'danger' : 'success'}>
                  {a.status === 'failed' ? <XCircle size={16} aria-hidden /> : a.kind === 'video' ? <Video size={16} aria-hidden /> : a.kind === 'audio' ? <Music size={16} aria-hidden /> : <ImageIcon size={16} aria-hidden />}
                  <span className="lf-stack" style={{ gap: 2 }}>{assetName(t, a, i)}{a.status === 'failed' && <span className="lf-caption">{t(a.error ?? 'Something went wrong.')}</span>}</span>
                </li>
              ))}
            </ul>
            {slow && <p className="lf-caption" data-testid="mc-slow">{t('This is taking longer than usual. It keeps going, and the project shows up in Media when it’s ready.')}</p>}
          </section>
          {state === 'converting' && photosReady && (
            <section className="lf-panel lf-row" style={{ alignItems: 'flex-start' }}><Info size={18} aria-hidden />
              <span className="lf-stack" style={{ gap: 2 }}><b>{t('Your photos are ready already')}</b><span className="lf-caption">{t('You can start choosing a template while the model finishes.')}</span></span></section>
          )}
          {state === 'failed' && uploaded && (
            <section className="lf-panel lf-row" style={{ alignItems: 'flex-start' }}><Info size={18} aria-hidden />
              <span className="lf-stack" style={{ gap: 2 }}><b>{t('You can still make a video without the 3D file')}</b><span className="lf-caption">{t('Add photos or videos of the build and use a template that works with them.')}</span></span></section>
          )}
        </div>
      </div>
      <div className="lf-mwiz__bar">
        <span />
        <span className="lf-row lf-row--wrap">
          {state === 'converting' && uploaded && <CancelConversion projectId={p.id} />}
          {state === 'failed' && p.work && <LinkButton href={`/studio/projects/${p.work.id}`}>{t('Open the work')}</LinkButton>}
          {versionSwitchable(p) && <LinkButton href={`${overview}/model`} data-testid="check-use-another-version">{t('Use another version')}</LinkButton>}
          {state === 'failed' && uploaded ? <>
            <LinkButton href="/studio/media">{t('Back')}</LinkButton>
            <LinkButton href="/studio/media/new?source=upload" variant="primary">{t('Try another file')}</LinkButton>
          </> : <LinkButton href="/studio/media/new">{t('Use another file')}</LinkButton>}
          {!blocked && <LinkButton href={editor} variant="primary" icon={<ArrowRight size={16} />}>{t('Continue')}</LinkButton>}
          {blocked && !(state === 'failed' && uploaded) && <LinkButton href={overview}>{t('Go to the project')}</LinkButton>}
        </span>
      </div>
    </div>
  );
}

/** 올린 모델 파일의 변환 멈추기 (MLST "Model is still converting → Cancel conversion · Keep going"). 멈추면 화면을 다시 읽는다 — 취소된 파일로 보인다 */
function CancelConversion({ projectId }: { projectId: string }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition();
  const [open, setOpen] = useState(false); const [error, setError] = useState<string | null>(null);
  const submit = () => start(async () => {
    const r = await cancelMediaProjectConversion(projectId);
    if (r && 'ok' in r) { setOpen(false); toast({ title: t('Stopped reading the file'), tone: 'success' }); router.refresh(); return; }
    setError(r?.error ?? 'Something went wrong.');
  });
  return (
    <>
      <Button className="lf-mw2d-cancel" onClick={() => { setError(null); setOpen(true); }}>{t('Cancel')}</Button>
      {open && (
        <Dialog open onOpenChange={(o) => { if (!o) setOpen(false); }} title={t('Stop reading this file?')} dismissible={false}
          description={t('We stop getting the model ready and keep nothing from it. Your original file isn’t changed, and photos or music you added stay.')}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)}>{t('Keep going')}</Button><Button variant="danger" loading={pending} onClick={submit}>{t('Cancel conversion')}</Button></>}>
          {error ? <Alert tone="danger" title={t(error)} /> : null}
        </Dialog>
      )}
    </>
  );
}

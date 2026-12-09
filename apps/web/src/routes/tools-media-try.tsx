// Media Lab › Try with a sample (MED02 · MED03 · MEDM05, GLB-07): 로그인 없이 샘플 작품으로만. 하루 횟수는 서버가 센다(trySample).
// 결과는 서버 · 작업 목록에 남지 않고 바로 내려받는다. 샘플 이미지에는 창작자 이름이 늘 들어가고, 원작자 표기(credit)가 있으면 그 아래 줄에 늘 들어간다
// 샘플 작품이 없으면 어디서도 이리로 링크하지 않는다 — 주소로 바로 열면 짧은 안내와 Media Lab으로 돌아가는 링크
import { Box, Lock, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { Button, Dialog, Progress } from 'ultima-ds';
import { trySample } from '@/actions/media';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { Editor, type MakeInput } from '@/components/media/Editor';
import { apiLoader } from '@/lib/api.server';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import { fileName, saveFile } from '@/lib/media/store';
import { useRouter, useSearchParams } from '@/lib/navigation';
import type { MediaKind } from '@api/lib/media-config';
import { outputSize, turntable } from '@api/lib/media-layout';
import type { load } from '@api/loaders/tools-media-try';

export { ToolsMediaError as ErrorBoundary } from '@/components/media/ToolsMediaError'; // MEDIA_LAB=0이면 준비 중 안내
export const loader = apiLoader<typeof load>('tools-media-try');
export const meta = () => title('Try Media Lab', { description: 'Try Media Lab with a sample build — no account needed.' });

export default function TryMediaLab() {
  const d = useLoaderData<typeof loader>(); const t = useT(); const router = useRouter(); const sp = useSearchParams();
  const [tries, setTries] = useState(d.tries); const [limitOpen, setLimitOpen] = useState(false);
  const [busy, setBusy] = useState(false); const [progress, setProgress] = useState<{ frame: number; frames: number; abort: AbortController } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sample = d.samples.find((s) => s.id === sp.get('sample')) ?? d.samples[0] ?? null;
  const kind: MediaKind = sp.get('kind') === 'video' ? 'video' : 'image';
  const nav = (o: { sample?: string; kind?: MediaKind }) => { const q = new URLSearchParams(sp); for (const [k, v] of Object.entries(o)) q.set(k, v); router.replace(`/tools/media/try?${q}`, { scroll: false }); };
  const signup = d.signedIn ? '/studio/media/new' : '/signup?next=/studio/media/new';
  const used = tries.used >= tries.limit;

  const make = async (m: MakeInput) => {
    if (!sample) return;
    setBusy(true); setError(null);
    try {
      const r = await trySample(sample.id, m.kind);
      if (r.tries) setTries(r.tries);
      if ('error' in r) { if (r.code === 'limit') setLimitOpen(true); else setError(r.error); return; }
      const labels = { title: m.settings.text.title ? sample.title : '', byline: t('by {name}', { name: sample.creator }), credit: sample.credit ?? '' };
      const { checkFile, renderImage } = await import('@/lib/media/render');
      const base = { bounds: m.model.bounds, background: m.settings.background, text: { ...m.settings.text, byline: true, credit: !!sample.credit }, labels };
      if (m.kind === 'image') {
        const size = outputSize('image', m.aspect);
        const blob = await renderImage(m.model.viewer, { ...base, size, format: 'png' });
        const bad = await checkFile(blob, { format: 'png', size }); if (bad) throw new Error(bad);
        saveFile(blob, fileName(sample.title, m.aspect, 'png'));
        return;
      }
      if (!m.path) throw new Error('This browser can’t make videos. Try a recent Chrome, Edge or Safari, or make an image instead.');
      const { renderTurntable } = await import('@/lib/media/video');
      const size = outputSize('video', m.aspect); const abort = new AbortController();
      setProgress({ frame: 0, frames: turntable(m.settings.speed).frames, abort });
      const v = await renderTurntable(m.model.viewer, { ...base, size, speed: m.settings.speed, clockwise: m.settings.clockwise, path: m.path, start: m.model.viewer.getCamera() },
        (p) => setProgress((x) => (x ? { ...x, frame: p.frame } : x)), abort.signal);
      const bad = await checkFile(v.blob, { format: v.format, size, seconds: turntable(m.settings.speed).seconds }); if (bad) throw new Error(bad);
      saveFile(v.blob, fileName(sample.title, m.aspect, v.format));
    } catch (e) {
      if (!(e instanceof Error && e.name === 'Cancelled')) setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); setProgress(null); }
  };

  return (
    <main className="lf-mtry">
      {!d.signedIn && sample && (
        <div className="lf-mtry__banner" role="note"><Sparkles size={16} aria-hidden /><span>{t('You’re trying Media Lab with a sample build. Sign up free to use your own works.')}</span><Link href={signup} className="lf-link">{t('Sign up free')}</Link></div>
      )}
      <nav className="lf-mcrumbs lf-hide-mobile" aria-label={t('Breadcrumb')}><Link href="/tools">{t('Tools')}</Link><span aria-hidden>›</span><Link href="/tools/media">{t('Media Lab')}</Link><span aria-hidden>›</span><span aria-current="page">{t('Try with a sample')}</span></nav>
      <h1 className="lf-visually-hidden">{t('Try Media Lab with a sample')}</h1>
      {!sample ? (
        <div className="lf-panel lf-stack" style={{ alignItems: 'flex-start' }} data-testid="no-samples">
          <b>{t('No sample builds right now')}</b>
          <p className="lf-muted">{d.signedIn ? t('You can still make images and videos from your own builds.') : t('Sign up free to make images and videos from your own builds.')}</p>
          <div className="lf-row lf-row--wrap">
            <LinkButton href={signup} variant="primary">{d.signedIn ? t('New project') : t('Sign up free')}</LinkButton>
            <LinkButton href="/tools/media">{t('Back to Media Lab')}</LinkButton>
          </div>
        </div>
      ) : (
        <div className="lf-mtry__grid">
          <aside className="lf-mtry__samples">
            <h2 className="lf-mpanel__title lf-hide-mobile">{t('Sample builds')}</h2>
            <p className="lf-caption lf-hide-mobile">{t('Shared by their creators for trying Media Lab.')}</p>
            <div className="lf-mtry__list" role="radiogroup" aria-label={t('Sample builds')}>
              {d.samples.map((s) => (
                <label key={s.id} className="lf-mtry__sample" data-on={s.id === sample.id || undefined}>
                  <input type="radio" name="media-sample" className="lf-visually-hidden" checked={s.id === sample.id} onChange={() => nav({ sample: s.id })} />
                  <span className="lf-mtry__thumb">{s.cover ? <img src={s.cover} alt="" loading="lazy" /> : <Box size={18} aria-hidden />}</span>
                  <span className="lf-stack" style={{ gap: 0 }}><b className="lf-clamp1">{s.title}</b><span className="lf-caption">{t('by {name}', { name: s.creator })}</span>{s.credit && <span className="lf-caption" data-testid="sample-credit">{s.credit}</span>}</span>
                </label>
              ))}
            </div>
            {!d.signedIn && (
              <div className="lf-panel lf-stack lf-hide-mobile" style={{ gap: 6, padding: 14 }}>
                <b className="lf-row"><Lock size={14} aria-hidden />{t('Your own work')}</b>
                <span className="lf-caption">{t('Sign up free to use your own builds.')}</span>
                <div><LinkButton href={signup} size="sm">{t('Sign up free')}</LinkButton></div>
              </div>
            )}
          </aside>
          <Editor key={sample.id} mode="sample" kind={kind} onKind={(k) => nav({ kind: k })} creator={sample.creator} credit={sample.credit}
            work={{ id: sample.id, title: sample.title, revisionId: sample.revisionId, camera: sample.camera, parts: sample.parts }}
            notices={error ? <p className="lf-caption" role="alert" data-tone="danger">{t(error)}</p> : null}
            usage={<span data-testid="sample-tries">{t('Sample tries today: {used} of {limit}', { used: tries.used, limit: tries.limit })}</span>}
            busy={busy} disabled={false} onMake={(m) => (used ? setLimitOpen(true) : make(m))} />
        </div>
      )}
      {sample && <p className="lf-caption lf-show-mobile">{t('Samples are shared by their creators for trying Media Lab. Sign up free to use your own works.')}</p>}

      <Dialog open={limitOpen} onOpenChange={setLimitOpen} size="sm" title={t('You’ve used today’s sample tries')}
        description={t('Sign up free to make images and videos from your own builds. Or come back tomorrow for more samples.')}
        footer={<><Button variant="ghost" onClick={() => setLimitOpen(false)}>{t('Not now')}</Button>{!d.signedIn && <LinkButton href="/login?next=/studio/media/new">{t('Log in')}</LinkButton>}<LinkButton href={signup} variant="primary">{d.signedIn ? t('Use your own work') : t('Sign up free')}</LinkButton></>}>
        <p className="lf-caption">{t('Free accounts: {videos} videos and {images} images a month', { videos: d.limits.videos, images: d.limits.images })}</p>
      </Dialog>
      <Dialog open={!!progress} onOpenChange={(o) => { if (!o) progress?.abort.abort(); }} size="sm" dismissible={false} title={t('Making your video')}
        footer={<Button variant="secondary" onClick={() => progress?.abort.abort()}>{t('Cancel')}</Button>}>
        {progress && <div className="lf-stack" style={{ gap: 8 }}>
          <Progress value={progress.frame} max={progress.frames} label={t('Progress')} />
          <span className="lf-caption" aria-live="polite">{t('Rendering frames · {n} of {total}', { n: progress.frame, total: progress.frames })}</span>
          <span className="lf-caption">{t('Keep this tab open — the video is made on this device.')}</span>
        </div>}
      </Dialog>
    </main>
  );
}

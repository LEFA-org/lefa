// Media Lab › Templates › 상세 (MLP03 · IA-03): 장면 · 필요한 것 · 결과 형식, "Use this template"(Studio의 새 미디어로) · "Try it with the sample"(지금의 샘플 체험).
// 그림은 실제 렌더 정지 화면이고 영상이 아니라서 재생 표시는 없다. 공개 화면 — MEDIA_LAB_V2가 켜져 있을 때만, 없는 slug는 404
import { AlertTriangle, ArrowRight, CheckCircle2, CircleDashed, Play } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { PREVIEW_CREDIT, PURPOSE_NAME, previewOf, templateHref } from '@/components/media/Templates';
import { apiLoader } from '@/lib/api.server';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import { useRoot } from '@/lib/root';
import { MEDIA_CONFIG } from '@api/lib/media-config';
import type { MediaTemplateNeedKind } from '@api/lib/media-templates-public';
import type { load } from '@api/loaders/tools-media-template';

export const loader = apiLoader<typeof load>('tools-media-template');
export const meta = ({ loaderData: data }: { loaderData?: Awaited<ReturnType<typeof load>> }) =>
  title(data ? `${data.template.name} · Media Lab` : 'Media Lab', { description: data?.template.description });

/** 필요한 것의 이름 — 노트는 템플릿 데이터에 */
const NEED: Record<MediaTemplateNeedKind, string> = {
  model: 'A 3D model', model_or_photos: 'A 3D model, or photos and videos', cover: 'A cover image', details: 'Your work’s details',
  names: 'Your work name and creator name', steps: 'Build steps in the file', submodels: 'Submodels in the file', link: 'Where to get the instructions', music: 'Music isn’t included',
};

export default function MediaTemplate() {
  const { template: tpl } = useLoaderData<typeof loader>(); const t = useT(); const { viewer } = useRoot();
  const img = previewOf(tpl.slug, 'tall');
  return (
    <main className="lf-page lf-mlp lf-mlp--detail">
      <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}>
        <Link href="/tools">{t('Tools')}</Link><span aria-hidden>›</span><Link href="/tools/media">{t('Media Lab')}</Link><span aria-hidden>›</span>
        <Link href="/tools/media/templates">{t('Templates')}</Link><span aria-hidden>›</span><span aria-current="page">{tpl.name}</span>
      </nav>
      <div className="lf-mlp__detail">
        <figure className="lf-mlp__figure">
          {img && <img src={img} alt={t('A still of the sample model in the {name} look', { name: tpl.name })} width={540} height={960} />}
          <figcaption className="lf-caption">{t(PREVIEW_CREDIT)}</figcaption>
        </figure>
        <div className="lf-stack" style={{ gap: 20 }}>
          <span className="lf-caption">{t(PURPOSE_NAME[tpl.purpose])} · {t('about {n} s', { n: tpl.durationS })}</span>
          <h1 className="lf-mlab__title" style={{ margin: 0 }}>{tpl.name}</h1>
          <p className="lf-mlab__lead">{t(tpl.description)}</p>
          <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-labelledby="mlp-scenes">
            <h2 className="lf-h2" id="mlp-scenes">{t('Scenes')}</h2>
            <ol className="lf-mlp__scenes">
              {tpl.scenes.map((s, i) => (
                <li key={s.name}><span className="lf-mlp__n" aria-hidden>{i + 1}</span><span><b>{t(s.name)}</b> <span className="lf-muted">{t('{n} s', { n: s.seconds })} · {t(s.summary)}</span></span></li>
              ))}
            </ol>
          </section>
          <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-labelledby="mlp-needs">
            <h2 className="lf-h2" id="mlp-needs">{t('What it needs')}</h2>
            <ul className="lf-checks">
              {tpl.needs.map((n) => (
                <li key={n.kind}>
                  {n.kind === 'music' ? <AlertTriangle size={16} aria-hidden className="lf-warn-icon" /> : n.optional ? <CircleDashed size={16} aria-hidden className="lf-mlp__neutral" /> : <CheckCircle2 size={16} aria-hidden />}
                  <span className="lf-stack" style={{ gap: 2 }}>
                    <span>{t(NEED[n.kind])}{n.optional && n.kind !== 'music' ? <span className="lf-caption"> · {t('optional')}</span> : null}</span>
                    <span className="lf-caption">{t(n.note)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
            <span className="lf-muted">{t('Output')}</span>
            <ul className="lf-mlp__chips" aria-label={t('Output')}>
              <li>{t('MP4 · up to {p}p', { p: String(MEDIA_CONFIG.video.shortSide) })}</li>
              {tpl.aspects.map((a) => <li key={a}>{a}</li>)}
            </ul>
          </div>
          <div className="lf-row lf-row--wrap">
            <LinkButton href={templateHref(tpl.slug, !!viewer)} variant="primary" trailing={<ArrowRight size={16} />}>{t('Use this template')}</LinkButton>
            <LinkButton href="/tools/media/try" icon={<Play size={16} />}>{t('Try it with the sample')}</LinkButton>
          </div>
          <p className="lf-caption">{t('The sample makes a still image or a turntable video, not this template yet.')}</p>
        </div>
      </div>
    </main>
  );
}

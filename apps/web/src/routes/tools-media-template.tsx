// Media Lab › Templates › 상세 (MLP03 · IA-03): 장면 · 필요한 것 · 결과 형식, "Use this template"(Studio의 새 미디어로) · "Try it with the sample"(지금의 샘플 체험 — 샘플 작품이 없으면 숨긴다).
// 그림은 실제 렌더 정지 화면이고 영상이 아니라서 재생 표시는 없다. 공개 화면 — MEDIA_LAB_V2가 켜져 있을 때만, 없는 slug는 404
import { AlertTriangle, ArrowRight, CheckCircle2, CircleDashed, Play } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { LoopGroupProvider, useTemplateLoop } from '@/components/media/TemplateLoop';
import { LoopShot, PREVIEW_CREDIT, PURPOSE_NAME, loopInputOf, previewOf, templateHref } from '@/components/media/Templates';
import { apiLoader } from '@/lib/api.server';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import { useRoot } from '@/lib/root';
import { MEDIA_CONFIG } from '@api/lib/media-config';
import type { load } from '@api/loaders/tools-media-template';

export { ToolsMediaError as ErrorBoundary } from '@/components/media/ToolsMediaError'; // MEDIA_LAB=0이면 준비 중 안내
export const loader = apiLoader<typeof load>('tools-media-template');
export const meta = ({ loaderData: data }: { loaderData?: Awaited<ReturnType<typeof load>> }) =>
  title(data ? `${data.template.name} · Media Lab` : 'Media Lab', { description: data?.template.description });

/** 필요한 것의 이름 — 노트는 템플릿 데이터에 */

/** 그림 칸: 미리보기 묶음 안에서 (탭이 숨겨지면 멈추고 마지막에 뷰어를 닫는 것은 묶음이 맡는다) */
function DetailShot({ slug, name, preview, fallback }: { slug: string; name: string; preview: Parameters<typeof loopInputOf>[1]; fallback: string | null }) {
  const t = useT();
  const input = loopInputOf(slug, preview, '9:16');
  const loop = useTemplateLoop({ id: slug, input, surface: 'public' });
  return <LoopShot slug={slug} name={name} input={input} fallback={fallback} shape="tall" loop={loop} alt={t('A still of the sample model in the {name} look', { name })} />;
}

export default function MediaTemplate() {
  const { template: tpl, hasSamples, preview } = useLoaderData<typeof loader>(); const t = useT(); const { viewer } = useRoot();
  const img = previewOf(tpl.slug, 'tall');
  return (
    <LoopGroupProvider surface="public">
    <main className="lf-page lf-mlp lf-mlp--detail">
      <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}>
        <Link href="/tools">{t('Tools')}</Link><span aria-hidden>›</span><Link href="/tools/media">{t('Media Lab')}</Link><span aria-hidden>›</span>
        <Link href="/tools/media/templates">{t('Templates')}</Link><span aria-hidden>›</span><span aria-current="page">{t(tpl.name)}</span>
      </nav>
      <div className="lf-mlp__detail">
        <figure className="lf-mlp__figure">
          <DetailShot slug={tpl.slug} name={t(tpl.name)} preview={preview} fallback={img} />
          <figcaption className="lf-caption" data-testid="preview-credit">{preview ? t('Preview model: {credit}', { credit: preview.credit?.replace(/^Model:\s*/, '') ?? `${preview.title}, ${preview.creator}` }) : t(PREVIEW_CREDIT)}</figcaption>
        </figure>
        <div className="lf-stack" style={{ gap: 20 }}>
          <span className="lf-caption">{t(PURPOSE_NAME[tpl.purpose])} · {t('about {n} s', { n: tpl.durationS })}</span>
          <h1 className="lf-mlab__title" style={{ margin: 0 }}>{t(tpl.name)}</h1>
          <p className="lf-mlab__lead">{t(tpl.description)}</p>
          <section className="lf-panel lf-stack" style={{ gap: 10 }} aria-labelledby="mlp-scenes">
            <h2 className="lf-h2" id="mlp-scenes">{t('Scenes')}</h2>
            <ol className="lf-mlp__scenes">
              {tpl.scenes.map((s, i) => (
                <li key={s.name}><span className="lf-mlp__n" aria-hidden>{i + 1}</span><span><b>{t.ctx(s.name, 'scene')}</b> <span className="lf-muted">{t('{n} s', { n: s.seconds })} · {t(s.summary)}</span></span></li>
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
                    <span>{t(n.label)}{n.optional && n.kind !== 'music' ? <span className="lf-caption"> · {t('optional')}</span> : null}</span>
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
            {hasSamples && <LinkButton href="/tools/media/try" icon={<Play size={16} />}>{t('Try it with the sample')}</LinkButton>}
          </div>
          {hasSamples && <p className="lf-caption">{t('The sample makes a still image or a turntable video, not this template yet.')}</p>}
        </div>
      </div>
      <p className="lf-caption" data-testid="lego-trademark">{t('LEGO® is a trademark of the LEGO Group, which doesn’t sponsor or endorse Lefa.')}</p>
    </main>
    </LoopGroupProvider>
  );
}

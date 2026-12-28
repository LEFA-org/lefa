// Media Lab › Templates (MLP02 · IA-02): 목적으로 거르는 칩(주소 ?purpose=, 링크라 JS 없이도 된다) · 템플릿 카드. 공개 화면 — MEDIA_LAB_V2가 켜져 있을 때만
import { Info } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { LoopGroupProvider } from '@/components/media/TemplateLoop';
import { PREVIEW_CREDIT, PURPOSE_NAME, TemplateCard } from '@/components/media/Templates';
import { apiLoader } from '@/lib/api.server';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import { useSearchParams } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { MEDIA_TEMPLATE_PURPOSES, type MediaTemplatePurpose } from '@api/lib/media-templates-public';
import type { load } from '@api/loaders/tools-media-templates';

export { ToolsMediaError as ErrorBoundary } from '@/components/media/ToolsMediaError'; // MEDIA_LAB=0이면 준비 중 안내
export const loader = apiLoader<typeof load>('tools-media-templates');
export const meta = () => title('Media Lab templates', { description: 'Video templates for showing a brick build, sorted by purpose: showcase, build steps, instructions and technical details.' });

export default function MediaTemplates() {
  const { templates, preview } = useLoaderData<typeof loader>(); const t = useT(); const { viewer } = useRoot(); const sp = useSearchParams();
  const raw = sp.get('purpose');
  const purpose = (MEDIA_TEMPLATE_PURPOSES as readonly string[]).includes(raw ?? '') ? (raw as MediaTemplatePurpose) : null;
  const shown = purpose ? templates.filter((x) => x.purpose === purpose) : templates;
  const chip = (p: MediaTemplatePurpose | null, label: string) => (
    <li key={p ?? 'all'}><Link href={p ? `/tools/media/templates?purpose=${p}` : '/tools/media/templates'} className="lf-mlp__filter" aria-current={p === purpose ? 'true' : undefined} scroll={false} replace>{label}</Link></li>
  );
  return (
    <main className="lf-page lf-mlp lf-mlp--list">
      <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/tools">{t('Tools')}</Link><span aria-hidden>›</span><Link href="/tools/media">{t('Media Lab')}</Link><span aria-hidden>›</span><span aria-current="page">{t('Templates')}</span></nav>
      <header className="lf-stack" style={{ gap: 8 }}>
        <span className="lf-caption">{t('Templates')}</span>
        <h1 className="lf-mlab__title">{t('Pick a place to start')}</h1>
        <p className="lf-muted">{t('Every template makes a first version you can change. Nothing here needs an account to look at.')}</p>
      </header>
      <nav aria-label={t('Filter by purpose')}>
        <ul className="lf-mlp__filters">{chip(null, t('All'))}{MEDIA_TEMPLATE_PURPOSES.map((p) => chip(p, t(PURPOSE_NAME[p])))}</ul>
      </nav>
      <p className="lf-visually-hidden" aria-live="polite">{t('{n} templates', { n: shown.length })}</p>
      <LoopGroupProvider surface="public"><div className="lf-mlp__grid" data-testid="media-templates">{shown.map((tpl) => <TemplateCard key={tpl.slug} tpl={tpl} signedIn={!!viewer} headingLevel={2} preview={preview} />)}</div></LoopGroupProvider>
      <aside className="lf-panel lf-mlp__note">
        <Info size={18} aria-hidden />
        <div className="lf-stack" style={{ gap: 2 }}>
          <b>{t('Instructions templates use your cover image and details for now')}</b>
          <span className="lf-caption">{t('Pages from a PDF come later. A template that needs more than you have will tell you what to add.')}</span>
        </div>
      </aside>
      <p className="lf-caption" data-testid="preview-credit">{preview ? t('Preview model: {credit}', { credit: preview.credit?.replace(/^Model:\s*/, '') ?? `${preview.title}, ${preview.creator}` }) : t(PREVIEW_CREDIT)}</p>
      <p className="lf-caption" data-testid="lego-trademark">{t('LEGO® is a trademark of the LEGO Group, which doesn’t sponsor or endorse Lefa.')}</p>
    </main>
  );
}

import { DocPage } from '@/components/DocPage';
import { FONT_NOTICES, OFL_1_1 } from '@/lib/open-source-notices';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';

export const meta = () => title('Open-source notices');
export default function Licenses() {
  const t = useT();
  return (
    <DocPage title={t('Open-source notices')}>
      <p>{t('Lefa sends the open-source fonts below to your browser. Each one is used under the SIL Open Font License 1.1, which asks us to show its copyright notice and the license text.')}</p>
      <p>{t('Wanted Sans is the typeface of the whole site. The others are text styles in Media Lab, and your browser only downloads one when a video uses it. This page lists fonts only; other software Lefa is built with isn’t listed here yet.')}</p>

      <h2>{t('Fonts')}</h2>
      {FONT_NOTICES.map((f) => (
        <section key={f.pkg} aria-label={f.name}>
          <h3>{f.name}</h3>
          <dl className="lf-doc__facts">
            <dt>{t('Copyright notice')}</dt><dd>{f.copyright}</dd>
            <dt>{t('License')}</dt><dd>SIL Open Font License 1.1 ({f.spdx})</dd>
            <dt>{t('Package')}</dt><dd>{f.pkg} {f.version}</dd>
            <dt>{t('Source page')}</dt><dd><a href={f.url} target="_blank" rel="noopener noreferrer">{f.url}</a></dd>
          </dl>
        </section>
      ))}

      <h2>{t('SIL Open Font License 1.1')}</h2>
      <p>{t('The same license applies to every font above. It is shown in English, word for word as it comes with the fonts.')}</p>
      <pre className="lf-doc__license" lang="en">{OFL_1_1}</pre>
    </DocPage>
  );
}

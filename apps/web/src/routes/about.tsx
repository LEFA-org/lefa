import Link from '@/components/Link';
import { DocPage, rich } from '@/components/DocPage';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';

export const meta = () => title('About');
export default function About() {
  const t = useT();
  return (
    <DocPage title={t('About Lefa')}>
      <p>{t('Lefa is where people share LEGO® builds in 3D. Rotate a model, click any part to see what it is, change its pose, and pin a comment to the exact part you mean.')}</p>
      <h2>{t('What you can do')}</h2>
      <ul>
        <li>{t('Post progress and finished builds, with photos or a 3D model from BrickLink Studio, LDraw or Litor.')}</li>
        <li>{t('Leave comments pinned to parts. They follow the part through poses and new versions.')}</li>
        <li>{rich(t('Keep the parts you own in <0>My parts</0>, see what you’re missing for any build, and export a Wanted List for BrickLink or Rebrickable.'), [(s) => <Link href="/library?tab=parts">{s}</Link>])}</li>
      </ul>
      <p>{rich(t('Lefa isn’t affiliated with the LEGO Group. LEGO® is a trademark of the LEGO Group. Part data comes from the <0>LDraw parts library</0> (CC BY 4.0).'), [(s) => <a href="https://library.ldraw.org" target="_blank" rel="noopener noreferrer">{s}</a>])}</p>
    </DocPage>
  );
}

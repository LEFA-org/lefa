import Link from '@/components/Link';
import { DocPage, rich } from '@/components/DocPage';
import { useT } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { title } from '@/lib/meta';

export const meta = () => title('Help');
export default function Help() {
  const t = useT(); const { litor } = useRoot();
  return (
    <DocPage title={t('Help')}>
      <h2>{t('Which files can I upload?')}</h2>
      <p>{rich(t('Studio (.io) and LDraw (.ldr, .mpd), up to 64 MB. Open your work in <0>Studio</0> and upload the model; it’s converted in a few seconds.'), [(s) => <Link href="/studio/projects">{s}</Link>])}</p>
      <h2>{t('How do pinned comments work?')}</h2>
      <p>{t('On the 3D model, click a part and choose “Comment here”. The pin stays on that part when the pose changes. When the creator posts a new version, pins on parts that changed are marked “Needs a check”.')}</p>
      <h2>{t('How does “Build this” know what I have?')}</h2>
      <p>{rich(t('It compares a work’s parts list with <0>My parts</0>. Import a BrickLink or Rebrickable list, add parts by hand, or use “I built this”. Lines we can’t match to one part for sure aren’t counted until you confirm them.'), [(s) => <Link href="/library?tab=parts">{s}</Link>])}</p>
      {litor && <>
      <h2>{t('Publishing from Litor')}</h2>
      <p>{rich(t('Create a token in <0>Settings › Connections</0>, then publish new versions and read pinned feedback from Litor or the lefa command.'), [(s) => <Link href="/settings/connections">{s}</Link>])}</p>
      </>}
    </DocPage>
  );
}

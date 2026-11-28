import type { Metadata } from 'next';
import Link from 'next/link';
import { DocPage } from '@/components/DocPage';

export const metadata: Metadata = { title: 'Help' };
export default function Help() {
  return (
    <DocPage title="Help">
      <h2>Which files can I upload?</h2>
      <p>Studio (.io), LDraw (.ldr, .mpd) and Litor (.litor), up to 64 MB. Open your project in <Link href="/studio/projects">Studio</Link> and upload the model; it’s converted in a few seconds.</p>
      <h2>How do pinned comments work?</h2>
      <p>On the 3D model, click a part and choose “Comment here”. The pin stays on that part when the pose changes. When the creator posts a new version, pins on parts that changed are marked “Needs a check”.</p>
      <h2>How does “Build this” know what I have?</h2>
      <p>It compares a project’s parts list with <Link href="/library?tab=parts">My parts</Link>. Import a BrickLink or Rebrickable list, add parts by hand, or use “I built this”. Lines we can’t match to one part for sure aren’t counted until you confirm them.</p>
      <h2>Publishing from Litor</h2>
      <p>Create a token in <Link href="/settings/connections">Settings › Connections</Link>, then publish new versions and read pinned feedback from Litor or the lefa command.</p>
    </DocPage>
  );
}

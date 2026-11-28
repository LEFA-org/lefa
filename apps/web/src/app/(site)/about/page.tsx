import type { Metadata } from 'next';
import Link from 'next/link';
import { DocPage } from '@/components/DocPage';

export const metadata: Metadata = { title: 'About' };
export default function About() {
  return (
    <DocPage title="About Lefa">
      <p>Lefa is where people share LEGO® builds in 3D. Rotate a model, click any part to see what it is, change its pose, and pin a comment to the exact part you mean.</p>
      <h2>What you can do</h2>
      <ul>
        <li>Post progress and finished builds, with photos or a 3D model from Studio, LDraw or Litor.</li>
        <li>Leave comments pinned to parts. They follow the part through poses and new versions.</li>
        <li>Keep the parts you own in <Link href="/library?tab=parts">My parts</Link>, see what you’re missing for any build, and export a Wanted List for BrickLink or Rebrickable.</li>
      </ul>
      <p>Lefa isn’t affiliated with the LEGO Group. LEGO® is a trademark of the LEGO Group. Part data comes from the <a href="https://library.ldraw.org" target="_blank" rel="noopener noreferrer">LDraw parts library</a> (CC BY 4.0).</p>
    </DocPage>
  );
}

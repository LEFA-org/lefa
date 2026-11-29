import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { SelectionBar, SourceCard, StepHead } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { Alert, Radio, Tag } from '@/ui';
import type { load } from '@api/loaders/studio-import-new';

export const clientLoader = apiClientLoader<typeof load>('studio-import-new');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('New import');

const ALL: [string, string, string, boolean?][] = [
  ['instagram', 'Instagram', 'Upload your “Download your information” archive (JSON).'],
  ['files', 'Local files', 'Photos, folders and ZIP files from your computer.'],
  ['flickr', 'Flickr', 'Import your LEGO photography.', true],
  ['rebrickable', 'Rebrickable', 'Link your existing MOCs.', true],
  ['url', 'External link', 'Attach a post or portfolio page.', true],
];
const WAYS: Record<string, [string, string, boolean][]> = {
  instagram: [['Upload an archive', 'Download your information from Instagram (JSON) and upload the ZIP.', false], ['Connect your account', 'Read posts directly from Instagram.', true], ['Link one post', 'Paste a post link.', true]],
  files: [['Photos and folders', 'Each folder becomes a suggested project.', false], ['A ZIP of photos', 'Folders inside the ZIP are kept.', false]],
};

// IMP-02 어디서 가져올지
export default function ImportNew() {
  const { target } = useLoaderData<typeof clientLoader>();
  const [src, setSrc] = useState<'instagram' | 'files'>('instagram');
  const q = target ? `?project=${target.id}` : '';
  return (
    <div className="lf-stack lf-im-page" style={{ gap: 20 }}>
      <StepHead step={0} title="Where are your creations?" sub="Choose where you want to import your creations from." />
      {target && <Alert tone="info" title={`Adding to “${target.title}”`}>What you import goes into this project’s gallery and build log.</Alert>}
      <div className="lf-im-sources lf-im-sources--wide">{ALL.map(([k, t, s, soon]) => <SourceCard key={k} source={k} title={t} sub={s} soon={soon} selected={src === k} onClick={() => setSrc(k as 'instagram' | 'files')} />)}</div>
      <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="How to import">
        <h2 className="lf-h2" style={{ fontSize: 16 }}>How do you want to import from {src === 'instagram' ? 'Instagram' : 'your computer'}?</h2>
        <div role="radiogroup" className="lf-stack" style={{ gap: 10 }}>
          {WAYS[src]!.map(([l, d, soon], i) => (
            <div key={l} className="lf-im-way" aria-disabled={soon || undefined}>
              <Radio name="way" checked={i === 0} disabled={soon} readOnly label={<span className="lf-row" style={{ gap: 6 }}>{l}{soon && <Tag color="neutral">Coming soon</Tag>}</span>} />
              <span className="lf-caption">{d}</span>
            </div>
          ))}
        </div>
      </section>
      <SelectionBar left={src === 'instagram' ? 'Instagram · Upload an archive' : 'Local files'}
        back={<LinkButton href="/studio/import" variant="ghost">Cancel</LinkButton>}
        next={<LinkButton href={`/studio/import/new/${src}${q}`} variant="primary">Continue</LinkButton>} />
    </div>
  );
}

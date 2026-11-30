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
  ['rebrickable', 'Rebrickable', 'Link your existing MOCs.'],
  ['url', 'External link', 'Attach a post, video or portfolio page.'],
];
const WAYS: Record<string, [string, string, boolean][]> = {
  instagram: [['Upload an archive', 'Download your information from Instagram (JSON) and upload the ZIP.', false], ['Connect your account', 'Read posts directly from Instagram.', true], ['Link one post', 'Paste a post link. Only the link is kept.', false]],
  files: [['Photos and folders', 'Each folder becomes a suggested project.', false], ['A ZIP of photos', 'Folders inside the ZIP are kept.', false]],
  rebrickable: [['Link a MOC', 'Paste the MOC page address. Instructions you sell there stay there.', false]],
  url: [['Link one page', 'A post, a video or a portfolio page. Only the link is kept.', false]],
};
type Src = 'instagram' | 'files' | 'rebrickable' | 'url';

// IMP-02 어디서 가져올지
export default function ImportNew() {
  const { target } = useLoaderData<typeof clientLoader>();
  const [src, setSrc] = useState<Src>('instagram'); const [way, setWay] = useState(0);
  // 링크로 붙이는 길: 링크 화면으로, 나머지는 파일 올리기로
  const linkWay = src === 'rebrickable' || src === 'url' || (src === 'instagram' && way === 2);
  const q = target ? `?project=${target.id}` : '';
  return (
    <div className="lf-stack lf-im-page" style={{ gap: 20 }}>
      <StepHead step={0} title="Where are your creations?" sub="Choose where you want to import your creations from." />
      {target && <Alert tone="info" title={`Adding to “${target.title}”`}>What you import goes into this project’s gallery and build log.</Alert>}
      <div className="lf-im-sources lf-im-sources--wide">{ALL.map(([k, t, s, soon]) => <SourceCard key={k} source={k} title={t} sub={s} soon={soon} selected={src === k} onClick={() => { setSrc(k as Src); setWay(0); }} />)}</div>
      <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label="How to import">
        <h2 className="lf-h2" style={{ fontSize: 16 }}>How do you want to import from {src === 'instagram' ? 'Instagram' : src === 'rebrickable' ? 'Rebrickable' : src === 'url' ? 'the web' : 'your computer'}?</h2>
        <div role="radiogroup" className="lf-stack" style={{ gap: 10 }}>
          {WAYS[src]!.map(([l, d, soon], i) => (
            <div key={l} className="lf-im-way" aria-disabled={soon || undefined}>
              <Radio name="way" checked={i === way} disabled={soon} onChange={() => setWay(i)} label={<span className="lf-row" style={{ gap: 6 }}>{l}{soon && <Tag color="neutral">Coming soon</Tag>}</span>} />
              <span className="lf-caption">{d}</span>
            </div>
          ))}
        </div>
      </section>
      <SelectionBar left={`${ALL.find(([k]) => k === src)![1]} · ${WAYS[src]![way]![0]}`}
        back={<LinkButton href="/studio/import" variant="ghost">Cancel</LinkButton>}
        next={<LinkButton href={linkWay ? `/studio/import/link${q}` : `/studio/import/new/${src}${q}`} variant="primary">Continue</LinkButton>} />
    </div>
  );
}

import { marked } from 'marked';
import { useParams } from 'react-router-dom';
import { Link } from '@/components/Link';
import { useTitle } from '@/lib/api';
import { LEGAL_DOCS } from '@/lib/labels';
import { NotFound } from '@/pages/NotFound';

// Policy drafts are bundled from docs/policies at build time (repository files, not user content).
const POLICIES = import.meta.glob<string>('../../../../docs/policies/*.md', { query: '?raw', import: 'default', eager: true });

function load(doc: string): string | null {
  // Allow-list only: never resolve a file from arbitrary input.
  if (!LEGAL_DOCS.some((d) => d.slug === doc)) return null;
  return POLICIES[`../../../../docs/policies/${doc}.md`] ?? null;
}

export function PolicyPage() {
  const { doc = '' } = useParams();
  useTitle(LEGAL_DOCS.find((d) => d.slug === doc)?.title ?? '정책');
  const md = load(doc);
  if (md === null) return <NotFound />;
  const html = marked.parse(md, { gfm: true, async: false });
  return (
    <>
      <p><Link href="/legal">← 정책 목록</Link></p>
      <article className="prose" dangerouslySetInnerHTML={{ __html: html }} />
      <p style={{ marginTop: 'var(--lefa-space-6)' }}><Link href="/legal/report">권리 침해·콘텐츠 신고하기</Link></p>
    </>
  );
}

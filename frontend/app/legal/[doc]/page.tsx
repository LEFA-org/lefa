import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { marked } from 'marked';
import { LEGAL_DOCS } from '@/lib/labels';

const POLICY_DIR = join(process.cwd(), '..', 'docs', 'policies');

async function load(doc: string): Promise<string | null> {
  // Allow-list only: never build a path from arbitrary input.
  if (!LEGAL_DOCS.some((d) => d.slug === doc)) return null;
  try {
    return await readFile(join(POLICY_DIR, `${doc}.md`), 'utf8');
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  return { title: LEGAL_DOCS.find((d) => d.slug === doc)?.title ?? '정책' };
}

export default async function PolicyPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const md = await load(doc);
  if (md === null) notFound();
  // Source is a file from this repository (trusted), not user content.
  const html = await marked.parse(md, { gfm: true });
  return (
    <>
      <p><Link href="/legal">← 정책 목록</Link></p>
      <article className="prose" dangerouslySetInnerHTML={{ __html: html }} />
      <p style={{ marginTop: 'var(--lefa-space-6)' }}><Link href="/legal/report">권리 침해·콘텐츠 신고하기</Link></p>
    </>
  );
}

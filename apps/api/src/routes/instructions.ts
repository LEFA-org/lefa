import { Readable } from 'node:stream';
import { getViewer } from '@api/lib/auth';
import { lookupPdf } from '@api/lib/guide/pdfs';
import { projectById } from '@api/lib/queries/project';
import { exists, stream } from '@api/lib/storage';

// GET /api/projects/:id/instructions?v=<버전 번호 | none>&download=1 — 설명서 PDF (10-06, docs/instructions-versions.md).
// v를 적지 않으면 현재 모델 버전의 PDF만: 다른 버전의 것을 대신 내주지 않는다 (없으면 404와 어느 버전에 있는지).
// 내려받기(attachment)는 만든 사람이 "Download instructions and parts list"를 허락했을 때만 — 아니면 브라우저에서 열어 보기(inline)만
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  const p = await projectById(viewer?.id ?? null, (await params).id);
  if (!p) return new Response('Not found', { status: 404 });
  const q = new URL(req.url).searchParams;
  const found = await lookupPdf(viewer?.id ?? null, p, q.get('v'));
  if (!found.ok) return new Response(found.error, { status: 404, headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' } });
  const size = await exists(found.key);
  if (size === null) return new Response('Not found', { status: 404 });
  const attach = q.get('download') === '1' && (p.permissions.allowDownloads || p.isOwner);
  const name = `${p.title.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'instructions'}${found.number ? `-v${found.number}` : ''}.pdf`;
  return new Response(Readable.toWeb(stream(found.key)) as ReadableStream, {
    headers: {
      'content-type': 'application/pdf', 'content-length': String(size), 'x-content-type-options': 'nosniff',
      'content-disposition': `${attach ? 'attachment' : 'inline'}; filename="${name}"`,
      // 만든 사람이 PDF를 내리거나 바꾸면 곧바로 반영된다
      'cache-control': 'private, no-store', vary: 'Cookie',
      // 링크 공개 · 공개 전 프로젝트의 설명서는 검색엔진이 색인하지 않는다 (S1)
      ...(p.listed ? {} : { 'x-robots-tag': 'noindex' }),
    },
  });
}

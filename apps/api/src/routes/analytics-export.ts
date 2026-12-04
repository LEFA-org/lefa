import { analyticsCsv } from '@api/lib/analytics-export';
import { load } from '@api/loaders/studio-stats';
import { NotFound, Redirect } from '@api/request';

// GET /api/analytics/export?tab=&days=&compare=&work= — Studio › Analytics 보고서 CSV (S3 · ANL-08).
// 화면과 같은 로더를 같은 검색어로 부른다: 주인만(로그인하지 않았으면 401, 남의 · 없는 작품은 404), 화면이 숨기는 숫자는 파일에도 없다
export async function GET(req: Request) {
  const url = new URL(req.url);
  const sp: Record<string, string | undefined> = Object.fromEntries(url.searchParams);
  try {
    const data = await load({ params: {}, sp, url: new URL(`/studio/stats${url.search}`, url) });
    const { csv, filename } = analyticsCsv(data);
    return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${filename}"`, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  } catch (e) {
    if (e instanceof Redirect) return new Response('Log in to export your numbers.', { status: 401, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    if (e instanceof NotFound) return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    throw e;
  }
}

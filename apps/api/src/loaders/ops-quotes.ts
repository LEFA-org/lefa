import { commerceOn } from '@api/lib/commerce/flag';
import { notFound } from '@api/request';
import { requireStaff } from '@api/lib/auth';
import { opsQuoteCounts, opsQuotes } from '@api/lib/commerce/queries';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  if (!commerceOn()) notFound(); // 직접 판매는 꺼져 있다 (lib/commerce/flag)
  await requireStaff(); // 레이아웃과 화면 데이터는 함께 읽힌다 — 여기서도 막는다
  const s = sp.s === 'all' ? 'all' : sp.s === 'firm' ? 'firm' : 'reviewing';
  const [list, counts, waiting] = await Promise.all([opsQuotes(s), opsQuoteCounts(), s === 'reviewing' ? null : opsQuotes('reviewing')]);
  // 가장 오래 기다린 확인 요청 (목록은 오래된 것부터)
  const oldest = (s === 'reviewing' ? list : waiting!)[0]?.createdAt ?? null;
  return { s, list, counts, oldest };
}

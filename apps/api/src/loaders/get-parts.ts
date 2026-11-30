import { commerceOn } from '@api/lib/commerce/flag';
import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { latestQuote } from '@api/lib/commerce/queries';
import { catalog } from '@api/lib/parts/catalog';
import { partInfo } from '@api/lib/parts/lookup';
import { wantedList } from '@api/lib/queries/parts';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  if (!commerceOn()) notFound(); // 직접 판매는 꺼져 있다 (lib/commerce/flag)
  const id = params.id!;
  const v = await requireViewer(`/get-parts/${id}`);
  const [list, quote, cat] = await Promise.all([wantedList(v.id, id), latestQuote(v.id, id), catalog()]);
  if (!list) notFound();
  // 견적을 받을 수 있는 줄인지 (카탈로그는 서버에만 있다): 색이 없거나 모르는 부품 번호면 먼저 고쳐야 한다
  const open = list.lines.filter((l) => l.qty > l.received).map((l) => {
    const check = !partInfo(cat, l.part).known ? 'part' as const : l.color === 16 || !cat.colors[String(l.color)] ? 'colour' as const : 'ready' as const;
    return { ...l, ok: check === 'ready', check };
  }).sort((a, b) => Number(a.ok) - Number(b.ok));
  return { id, list, quote, open };
}

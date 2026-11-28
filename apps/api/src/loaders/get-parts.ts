import { notFound } from '@api/request';
import { requireViewer } from '@api/lib/auth';
import { latestQuote } from '@api/lib/commerce/queries';
import { catalog } from '@api/lib/parts/catalog';
import { partInfo } from '@api/lib/parts/lookup';
import { wantedList } from '@api/lib/queries/parts';
import type { LoadArgs } from '@api/wire';

export async function load({ params }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/get-parts/${id}`);
  const [list, quote, cat] = await Promise.all([wantedList(v.id, id), latestQuote(v.id, id), catalog()]);
  if (!list) notFound();
  // 견적을 받을 수 있는 줄인지 (카탈로그는 서버에만 있다)
  const open = list.lines.filter((l) => l.qty > l.received).map((l) => ({ ...l, ok: partInfo(cat, l.part).known && l.color !== 16 && !!cat.colors[String(l.color)] }));
  return { id, list, quote, open };
}

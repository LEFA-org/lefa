import { and, eq } from 'drizzle-orm';
import { revisions, wantedLists } from '@lefa/db';
import { requireViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { catalog, colorInfo } from '@api/lib/parts/catalog';
import { CURRENCIES, marketSource } from '@api/lib/parts/market';
import { DEFAULT_PREFS, type Plan, type PlanPrefs } from '@api/lib/parts/optimize';
import { latestPlan, modelUsage } from '@api/lib/parts/plan';
import { wantedList } from '@api/lib/queries/parts';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Wanted List › Plan purchase: 최근 계획과 그 설정, 시세 출처, 이 목록이 3D 모델에 이어져 가시성을 쓸 수 있는지
export async function load({ params }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/library/wanted/${id}/plan`);
  const l = await wantedList(v.id, id); if (!l) notFound();
  const [row] = await db.select({ revisionId: wantedLists.revisionId }).from(wantedLists).where(eq(wantedLists.id, id));
  let model: { linked: boolean; visibility: boolean; hidden: number } = { linked: false, visibility: false, hidden: 0 };
  if (row?.revisionId) {
    const [rv] = await db.select({ key: revisions.packageKey }).from(revisions).where(and(eq(revisions.id, row.revisionId), eq(revisions.status, 'ready')));
    const u = rv?.key ? await modelUsage(rv.key).catch(() => null) : null;
    model = { linked: !!rv?.key, visibility: !!u?.usage, hidden: u?.usage ? [...u.usage.values()].reduce((s, x) => s + x.hidden, 0) : 0 };
  }
  const p = await latestPlan(id);
  const cat = await catalog();
  // 색 견본: 계획에 나온 LDraw 색의 RGB
  const rgb: Record<number, string> = {};
  for (const ln of (p?.plan as Plan | null)?.lines ?? []) { rgb[ln.color] = colorInfo(cat, ln.color).rgb; for (const b of ln.buys) if (b.color !== null) rgb[b.color] = colorInfo(cat, b.color).rgb; }
  return {
    list: { id: l.id, name: l.name, projectId: l.projectId, projectTitle: l.projectTitle, pieces: l.pieces - l.received, kinds: l.lines.filter((x) => x.qty > x.received).length },
    plan: p ? { id: p.id, status: p.status, prefs: p.prefs as PlanPrefs, currency: p.currency, progress: p.progress, plan: p.plan as Plan | null, market: p.market, error: p.error, createdAt: p.createdAt.toISOString() } : null,
    defaults: DEFAULT_PREFS, currencies: CURRENCIES, source: marketSource(), model, rgb,
  };
}

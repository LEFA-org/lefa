// 핀이 붙은 부품의 이름 · 색 (댓글의 부품 칩 "Technic Beam 7 · Black"). 패키지는 바뀌지 않으니 버전마다 한 번만 읽는다
import { sql } from 'drizzle-orm';
import { parsePackageFile } from '@lefa/model-package';
import { db } from './db';
import { partsVisible } from './queries/revisions';
import { singleFlight } from './shared-state';
import { readText } from './storage';

export type PartLabel = { name: string; designation: string; color: string; rgb: string; instance: number; of: number };
type Index = { byId: Map<string, PartLabel>; steps: number };

const cache = new Map<string, Index | null>(); // 값만 둔다 (Promise는 요청 사이에 나누지 않는다 — Workers)
const flight = singleFlight<Index | null>('part-labels');

async function build(revisionId: string): Promise<Index | null> {
  const [rv] = await db.execute(sql`select package_key from revisions where id = ${revisionId} and status = 'ready'`) as unknown as { package_key: string | null }[];
  if (!rv?.package_key) return null;
  const parts = parsePackageFile('parts', JSON.parse(await readText(`${rv.package_key}/parts.json`)));
  const colors = new Map(parts.colors.map((c) => [c.code, c]));
  const seen = new Map<number, number>(); const total = new Map<number, number>();
  for (const i of parts.instances) total.set(i.part, (total.get(i.part) ?? 0) + 1);
  const byId = new Map<string, PartLabel>();
  const stepSet = new Set<number>();
  for (const i of parts.instances) {
    const p = parts.parts[i.part]!; const c = colors.get(i.color);
    const k = (seen.get(i.part) ?? 0) + 1; seen.set(i.part, k);
    byId.set(i.id, { name: p.name, designation: p.designation, color: c?.name ?? `Colour ${i.color}`, rgb: c?.rgb ?? '#888888', instance: k, of: total.get(i.part)! });
    if (i.step != null) stepSet.add(i.step);
  }
  return { byId, steps: stepSet.size };
}

function index(revisionId: string): Promise<Index | null> {
  if (cache.has(revisionId)) return Promise.resolve(cache.get(revisionId)!);
  return flight(revisionId, async () => {
    const value = await build(revisionId).catch(() => null);
    cache.set(revisionId, value);
    if (cache.size > 64) cache.delete(cache.keys().next().value!);
    return value;
  });
}

/** 버전별 부품 id → 이름표. viewerId에게 부품 목록을 보여 주지 않는 버전은 비운다 (칩은 핀 번호만 보인다) */
export async function partLabels(viewerId: string | null, wanted: { revisionId: string; partId: string }[]): Promise<Map<string, PartLabel>> {
  const out = new Map<string, PartLabel>();
  for (const revisionId of await partsVisible(viewerId, wanted.map((w) => w.revisionId))) {
    const ix = await index(revisionId); if (!ix) continue;
    for (const w of wanted) if (w.revisionId === revisionId) { const l = ix.byId.get(w.partId); if (l) out.set(`${revisionId}:${w.partId}`, l); }
  }
  return out;
}

/** 조립 단계 수 (단계 정보가 없으면 0) */
export async function stepCount(revisionId: string): Promise<number> {
  return (await index(revisionId))?.steps ?? 0;
}

// 버전 비교 (04-08, Studio S05 compare): 두 버전의 parts.json을 안정 부품 ID로 견준다 — 더해진 것 · 빠진 것 · 바뀐 것(움직임 · 색 · 다른 부품).
// 3D 화면의 "누가 어디서 바뀌었나"(색칠 · 초점)와 같은 ID 목록을 준다. 핀 영향은 지금 버전의 핀이 B로 갈 때 (pinImpact — Publish가 하는 것과 같은 계산)
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import { revisions } from '@lefa/db';
import { parsePackageFile } from '@lefa/model-package';
import { diffInstances, pinImpact } from '@lefa/pipeline/revisions';
import { db } from './db';
import { storagePath } from './storage';

type PartsFile = ReturnType<typeof parsePackageFile<'parts'>>;
const partsOf = async (key: string) => parsePackageFile('parts', JSON.parse(await readFile(join(storagePath(key), 'parts.json'), 'utf8'))) as PartsFile;
export type ChangeRow = { kind: 'added' | 'removed' | 'changed'; change: 'moved' | 'recolored' | 'replaced' | null; name: string; color: string; rgb: string | null; count: number; idsA: string[]; idsB: string[] };

export async function compareVersions(projectId: string, a: number, b: number) {
  const rows = await db.select().from(revisions).where(and(eq(revisions.projectId, projectId)));
  const ra = rows.find((r) => r.number === a); const rb = rows.find((r) => r.number === b);
  if (!ra || !rb) return { error: 'Pick two versions of this project.' as const };
  if (ra.status !== 'ready' || rb.status !== 'ready' || !ra.packageKey || !rb.packageKey) return { error: 'Both versions need to be converted to compare them.' as const };
  const [pa, pb] = await Promise.all([partsOf(ra.packageKey), partsOf(rb.packageKey)]);
  const designation = (p: PartsFile, i: number) => p.parts[i]?.designation ?? '?';
  const name = (p: PartsFile, i: number) => p.parts[i]?.name ?? designation(p, i);
  const colorOf = (p: PartsFile, c: number) => p.colors.find((x) => x.code === c);
  const diff = diffInstances(pa, pb.instances.map((i) => ({ id: i.id, designation: designation(pb, i.part), color: i.color, transform: i.transform })));
  const inA = new Map(pa.instances.map((i) => [i.id, i])); const inB = new Map(pb.instances.map((i) => [i.id, i]));
  const added = pb.instances.filter((i) => !inA.has(i.id)).map((i) => i.id);
  const groups = new Map<string, ChangeRow>();
  const put = (kind: ChangeRow['kind'], change: ChangeRow['change'], file: PartsFile, inst: { id: string; part: number; color: number }, side: 'A' | 'B', other?: string) => {
    const c = colorOf(file, inst.color);
    const k = `${kind}:${change}:${designation(file, inst.part)}:${inst.color}`;
    const g = groups.get(k) ?? { kind, change, name: name(file, inst.part), color: c?.name ?? `Colour ${inst.color}`, rgb: c?.rgb ?? null, count: 0, idsA: [], idsB: [] };
    g.count++; (side === 'A' ? g.idsA : g.idsB).push(inst.id); if (other) (side === 'A' ? g.idsB : g.idsA).push(other);
    groups.set(k, g);
  };
  for (const id of added) put('added', null, pb, inB.get(id)!, 'B');
  for (const id of diff.removed) put('removed', null, pa, inA.get(id)!, 'A');
  for (const [list, why] of [[diff.replaced, 'replaced'], [diff.recolored, 'recolored'], [diff.moved, 'moved']] as const) for (const id of list) put('changed', why, pb, inB.get(id)!, 'B', id);
  const changes = [...groups.values()].sort((x, y) => ['changed', 'removed', 'added'].indexOf(y.kind) - ['changed', 'removed', 'added'].indexOf(x.kind) || y.count - x.count);
  const impact = await pinImpact(db, projectId, { revisionId: rb.id });
  return {
    a: { id: ra.id, number: ra.number, label: ra.label }, b: { id: rb.id, number: rb.number, label: rb.label },
    summary: { added: added.length, removed: diff.removed.length, changed: diff.replaced.length + diff.recolored.length + diff.moved.length, parts: pb.instances.length },
    changes,
    pins: { from: impact.from, ready: impact.ready, total: impact.total, stay: impact.pins.filter((p) => p.outcome === 'stay').length, move: impact.pins.filter((p) => p.outcome === 'move').length, orphaned: impact.pins.filter((p) => p.outcome === 'orphaned').length,
      list: impact.pins.filter((p) => p.outcome !== 'stay').map((p) => ({ number: p.number, body: p.body, reason: p.reason, outcome: p.outcome })) },
  };
}

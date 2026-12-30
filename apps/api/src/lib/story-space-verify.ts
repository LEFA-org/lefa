// 선택형 3D 스토리의 버전 검증 (서버 전용 — diffInstances가 DB · 저장소를 읽는 패키지에 있다).
// 위치 · 모양이 비슷한 부품으로 대신하지 않는다. 지름길은 같은 버전 id뿐이다 (model_hash가 같아도 표를 따른다)
import type { PartsFile } from '@lefa/model-package';
import { diffInstances } from '@lefa/pipeline/revisions';
import type { PointStatus, SpacePoint } from './story-space-config';

/** 버전 하나의 부품 목록. idSource는 manifest.json의 id_source */
export type PointSource = { revisionId: string; idSource: 'litor' | 'file_order'; parts: PartsFile };

/** from = 포인트를 저장한 버전(source.revisionId), to = 대상 버전. 읽지 못했으면 null */
export function verifyPoint(point: Pick<SpacePoint, 'id' | 'source' | 'capture'>, from: PointSource | null, to: PointSource | null): PointStatus {
  const base = { pointId: point.id, captureStale: !!to && !!point.capture && point.capture.revisionId !== to.revisionId };
  const broken = (reason: PointStatus['reason'], partIds?: string[]): PointStatus => ({ ...base, status: 'broken', reason, ...(partIds ? { partIds } : {}) });
  const ok: PointStatus = { ...base, status: 'ok' };
  const { revisionId, partIds } = point.source;
  if (!to) return broken('no_model');
  if (!partIds.length) return ok;
  if (to.revisionId === revisionId) {
    const present = new Set(to.parts.instances.map((i) => i.id));
    const missing = partIds.filter((id) => !present.has(id));
    return missing.length ? broken('removed', missing) : ok;
  }
  if (!from || from.revisionId !== revisionId) return broken('no_model');
  if (from.idSource !== 'litor' || to.idSource !== 'litor') return broken('no_stable_id');

  const diff = diffInstances(from.parts, to.parts.instances.map((i) => ({ id: i.id, designation: to.parts.parts[i.part]?.designation ?? '', color: i.color, transform: i.transform })));
  const source = new Set(from.parts.instances.map((i) => i.id));
  const pick = (list: string[]) => { const set = new Set(list); return partIds.filter((id) => set.has(id)); };
  // 저장한 버전에도 없던 id는 같은 부품인지 알 수 없다
  const removed = [...pick(diff.removed), ...partIds.filter((id) => !source.has(id))]; const replaced = pick(diff.replaced);
  if (removed.length || replaced.length) return broken(removed.length ? 'removed' : 'replaced', [...removed, ...replaced]);
  const moved = pick(diff.moved); const recolored = pick(diff.recolored);
  if (moved.length || recolored.length) return { ...base, status: 'changed', reason: moved.length ? 'moved' : 'recolored', partIds: [...new Set([...moved, ...recolored])] };
  return ok;
}

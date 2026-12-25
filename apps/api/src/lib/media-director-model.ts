// 디렉터 템플릿의 처음 모습(initialSnapshot)이 쓰는 모델 정보 (영상 연출 3.2): 버전 패키지의 parts.json · analysis.json · manifest를 서버에서 읽어
// 웹이 불러오는 것과 같은 ModelInfo(modelInfoOf)로 만든다 — 같은 모델이면 서버와 Quick Create가 같은 디테일을 고른다. 변환 · API는 그대로
import { sql } from 'drizzle-orm';
import { parsePackageFile } from '@lefa/model-package';
import { db } from './db';
import { isUuid } from './analytics-events';
import { glbJsonEnd, modelInfoOf, partBoxesFromGlb, type Bounds, type Box6, type ModelInfo } from './media-scene';
import { read, readText } from './storage';

type Exec = Pick<typeof db, 'execute'>;

/** model.glb(저장소 키)의 머리 + JSON 청크만 읽어 부품 종류별 로컬 상자 (웹 loadModelData와 같은 값). 읽지 못하면 null — 그 모델은 예전 방향 그대로 */
export async function readGlbPartBoxes(key: string, partCount: number): Promise<(Box6 | null)[] | null> {
  try {
    const head = await read(key, { start: 0, end: 19 });
    const end = head.length === 20 ? glbJsonEnd(head) : null; if (end === null) return null;
    const buf = await read(key, { start: 0, end: end - 1 });
    return buf.length === end ? partBoxesFromGlb(buf, partCount) : null;
  } catch { return null; }
}

/** 버전의 모델 정보. 준비되지 않았거나 읽지 못하면 null (디테일 없이 만든다). 가시성이 없는 옛 패키지면 visibility 없이 */
export async function directorModelOf(revisionId: string | null, x: Exec = db): Promise<ModelInfo | null> {
  if (!revisionId || !isUuid(revisionId)) return null;
  const [r] = await x.execute(sql`select package_key from revisions where id = ${revisionId} and status = 'ready' and package_key is not null`) as unknown as { package_key: string }[];
  if (!r) return null;
  try {
    const dir = r.package_key;
    const [parts, manifest, analysis, boxes, connections] = await Promise.all([
      readText(`${dir}/parts.json`).then((t) => parsePackageFile('parts', JSON.parse(t))),
      readText(`${dir}/manifest.json`).then((t) => JSON.parse(t) as { model?: { bounds?: Bounds } }),
      readText(`${dir}/analysis.json`).then((t) => parsePackageFile('analysis', JSON.parse(t))).catch(() => null),
      readText(`${dir}/manifest.json`).then((t) => (JSON.parse(t) as { counts?: { unique_parts?: number } }).counts?.unique_parts ?? 0).then((n) => readGlbPartBoxes(`${dir}/model.glb`, n)).catch(() => null),
      readText(`${dir}/connections.json`).then((t) => parsePackageFile('connections', JSON.parse(t))).catch(() => null),
    ]);
    const bounds = manifest.model?.bounds; if (!bounds) return null;
    return modelInfoOf(bounds, parts.instances, { colors: parts.colors, parts: boxes ? parts.parts.map((p, i) => (boxes[i] ? { ...p, box: boxes[i] } : p)) : parts.parts, submodels: parts.submodels ?? [], visibility: analysis?.visibility?.instances ?? null, links: connections?.edges.map((e) => ({ a: e.a, b: e.b, kind: e.kind })) ?? null });
  } catch { return null; }
}

// 3D 패키지 파일에서 받는 사람에게 필요 없는 것을 지운다 (routes/revision-files · routes/public-files). 모양 · 단계 · 서브모델 묶음은 그대로라 뷰어는 똑같이 돈다.
/* eslint-disable @typescript-eslint/no-explicit-any -- 저장된 JSON을 고쳐 다시 보낸다 */
import { glbJsonEnd } from './media-scene/approach';
import { read, stream } from './storage';

/** 부품 목록을 숨긴 작품의 parts.json: 이름 · 번호 · 색 이름 · 작가가 적은 서브모델 이름을 지운다 */
export function withoutPartsInfo(file: any): any {
  file.parts = file.parts.map(() => ({ designation: '', name: 'Hidden part', category: '' }));
  file.colors = file.colors.map((c: any) => ({ code: c.code, name: '', rgb: c.rgb, alpha: c.alpha }));
  if (file.submodels) file.submodels = file.submodels.map((s: any) => ({ id: s.id, name: '' }));
  return file;
}

/** 주인이 아닌 사람에게 보내는 manifest.json: 작품 이름(옛 제목일 수 있다) · 원본 파일 이름 · 해시와 못 맞춘 부품 번호를 지운다 (개수와 그릴 수 없는 부품 id는 남긴다) */
export function withoutSourceInManifest(manifest: any): any {
  if (manifest.model) manifest.model = { ...manifest.model, name: '', source_name: '', source_hash: '' };
  if (manifest.unmatched?.skipped) manifest.unmatched.skipped = manifest.unmatched.skipped.map((x: any) => ({ designation: '', count: x.count }));
  return manifest;
}

/** 주인이 아닌 사람에게 보내는 revision.json: parent_hash는 앞 버전 원본 파일의 해시다. 뷰어는 비어 있지 않은지로 '바뀐 점' 단추를 띄우므로 고정값을 둔다 */
export function withoutSourceInDiff(diff: any): any {
  if (diff.parent_hash) diff.parent_hash = 'hidden';
  return diff;
}

/**
 * model.glb의 머리 + JSON 청크(head = 파일 앞부분, BIN 청크 앞까지)에서 장면 · 노드 · 메시 이름을 지운 새 머리. 이름은 부품 번호와 작품 이름이고,
 * 뷰어는 이름이 아니라 extras(part · levels · instances)를 읽는다. rootsOnly면 작품 이름이 든 장면 · 뿌리 노드만 지운다(부품 목록을 보여 주는 작품). JSON 길이가 바뀌므로 머리의 파일 전체 길이도 고친다. BIN 청크는 그대로 이어 붙이면 된다
 */
export function unnamedGlbHead(head: Uint8Array, rootsOnly = false): Uint8Array | null {
  if (head.length < 20) return null;
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(16, true) !== 0x4e4f534a || 20 + view.getUint32(12, true) !== head.length) return null;
  let doc: any;
  try { doc = JSON.parse(new TextDecoder().decode(head.subarray(20))); } catch { return null; }
  const roots = (doc.scenes ?? []).flatMap((s: any) => s.nodes ?? []).map((i: number) => doc.nodes?.[i]);
  for (const list of rootsOnly ? [doc.scenes, roots] : [doc.scenes, doc.nodes, doc.meshes]) for (const item of list ?? []) delete item?.name;
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const length = Math.ceil(json.length / 4) * 4;
  const out = new Uint8Array(20 + length).fill(0x20); // JSON 청크는 4바이트에 맞춰 빈칸으로 채운다
  out.set(head.subarray(0, 20)); out.set(json, 20);
  const next = new DataView(out.buffer);
  next.setUint32(8, view.getUint32(8, true) - head.length + out.length, true);
  next.setUint32(12, length, true);
  return out;
}

/** model.glb에서 이름(rootsOnly면 작품 이름만, 아니면 부품 번호까지)을 뺀 응답 몸. 머리와 JSON 청크만 읽어 고치고 나머지는 저장소에서 흘려보낸다. 읽지 못하는 파일이면 null (그대로 내보내지 않는다) */
export async function unnamedGlb(key: string, size: number, rootsOnly: boolean): Promise<{ body: ReadableStream<Uint8Array>; size: number } | null> {
  const start = await read(key, { start: 0, end: 19 });
  const end = start.length === 20 ? glbJsonEnd(start) : null;
  if (end === null || end > size) return null;
  const head = unnamedGlbHead(await read(key, { start: 0, end: end - 1 }), rootsOnly);
  if (!head) return null;
  const rest = size > end ? (await stream(key, { start: end, end: size - 1 })).getReader() : null;
  const total = head.length + size - end;
  const joined = new ReadableStream<Uint8Array>({
    start(c) { c.enqueue(head); if (!rest) c.close(); },
    async pull(c) { if (!rest) return; const { done, value } = await rest.read(); if (done) c.close(); else c.enqueue(value); },
    cancel: (reason) => rest?.cancel(reason),
  });
  // Workers는 길이를 아는 스트림이어야 content-length를 보낸다 (받는 동안의 퍼센트 표시). Node에는 없다
  const Fixed = (globalThis as { FixedLengthStream?: new (n: number) => TransformStream<Uint8Array, Uint8Array> }).FixedLengthStream;
  return { body: Fixed ? joined.pipeThrough(new Fixed(total)) : joined, size: total };
}

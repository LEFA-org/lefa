// 승인본의 3D 파일: 부품 이름 · 번호와 원본 파일 정보를 늘 지운다 (모양 · 단계는 그대로라 뷰어는 똑같이 돈다).
// unnamedGlb는 routes/revision-files의 것과 같다 (fix/revision-files-leak) — 합친 뒤 한 곳으로
import { glbJsonEnd } from './media-scene/approach';
import { unnamedGlbHead, withoutPartsInfo, withoutSourceInManifest } from './package-redact';
import { read, stream } from './storage';

/** 승인본이 내보내는 3D 파일. connections · rig · analysis · revision 등은 내보내지 않는다 */
export const PUBLIC_MODEL_FILES = ['manifest.json', 'model.glb', 'parts.json'] as const;

/** model.glb에서 부품 번호 · 작품 이름을 뺀 응답 몸. 읽지 못하는 파일이면 null (그대로 내보내지 않는다) */
export async function unnamedGlb(key: string, size: number): Promise<{ body: ReadableStream<Uint8Array>; size: number } | null> {
  const start = await read(key, { start: 0, end: 19 });
  const end = start.length === 20 ? glbJsonEnd(start) : null;
  if (end === null || end > size) return null;
  const head = unnamedGlbHead(await read(key, { start: 0, end: end - 1 }));
  if (!head) return null;
  const rest = size > end ? (await stream(key, { start: end, end: size - 1 })).getReader() : null;
  const total = head.length + size - end;
  const joined = new ReadableStream<Uint8Array>({
    start(c) { c.enqueue(head); if (!rest) c.close(); },
    async pull(c) { if (!rest) return; const { done, value } = await rest.read(); if (done) c.close(); else c.enqueue(value); },
    cancel: (reason) => rest?.cancel(reason),
  });
  const Fixed = (globalThis as { FixedLengthStream?: new (n: number) => TransformStream<Uint8Array, Uint8Array> }).FixedLengthStream;
  return { body: Fixed ? joined.pipeThrough(new Fixed(total)) : joined, size: total };
}

/** manifest.json: 원본 파일 이름 · 해시, 모델 이름, 못 맞춘 부품 번호를 지우고 내보내는 파일만 적는다 */
export function publicManifest(manifest: any): any { // eslint-disable-line @typescript-eslint/no-explicit-any -- 저장된 JSON
  const m = withoutSourceInManifest(manifest);
  if (m.model) m.model = { ...m.model, name: '' };
  m.files = (m.files ?? []).filter((f: { path: string }) => (PUBLIC_MODEL_FILES as readonly string[]).includes(f.path));
  return m;
}
export const publicParts = withoutPartsInfo;

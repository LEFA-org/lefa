// 큰 파일을 조각으로 올리는 브라우저 쪽 (서버: apps/api/src/routes/uploads.ts · 설정: apps/api/src/lib/big-upload-config.ts).
// 액션을 부를 때(lib/api call · lib/media/upload rpcUpload) 요청에 실을 파일의 합이 한도(inlineTotalBytes)를 넘으면, 큰 파일부터 먼저 조각으로 올리고
// 요청에는 "lefa-upload:<id>" 참조만 담는다 — 서버가 그 참조를 내 파일로 바꿔 액션에 넘긴다 (액션 코드는 그냥 File을 받는다).
// Node 서버도, Cloudflare Worker도 같은 길이다 (저장소만 로컬 디스크 / R2 바인딩).
import { RPC_HEADER } from '@api/wire';
import { BIG_UPLOAD, UPLOAD_CLASSES, partCount, uploadClassOf, uploadRef } from '@api/lib/big-upload-config';

const HEADERS = { [RPC_HEADER]: '1' };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api(method: string, path: string, body?: BodyInit, json = false): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(path, { method, body, headers: json ? { ...HEADERS, 'content-type': 'application/json' } : HEADERS, credentials: 'same-origin' });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, data };
}
const message = (d: Record<string, unknown>) => (typeof d.error === 'string' ? d.error : 'The upload failed.');

/** 파일 하나를 조각으로 올린다. 끝나면 서버가 정한 id. 도중에 실패하면 올린 조각을 서버에서 치운다 */
export async function uploadBig(file: File, o: { purpose?: 'import-archive'; importId?: string; onBytes?: (sent: number) => void } = {}): Promise<{ id: string }> {
  const start = await api('POST', '/api/uploads', JSON.stringify({ name: file.name, type: file.type, size: file.size, purpose: o.purpose, importId: o.importId }), true);
  if (start.status !== 200) throw new Error(message(start.data));
  const id = String(start.data.id); const partBytes = Number(start.data.partBytes) || BIG_UPLOAD.partBytes; const n = Number(start.data.parts) || partCount(file.size, partBytes);
  try {
    const parts: { partNumber: number; etag: string }[] = []; let sent = 0;
    for (let p = 1; p <= n; p++) {
      const chunk = file.slice((p - 1) * partBytes, Math.min(file.size, p * partBytes));
      let etag = '';
      for (let attempt = 0; ; attempt++) {
        try {
          const r = await api('PUT', `/api/uploads/${id}/parts/${p}`, chunk);
          if (r.status === 200) { etag = String(r.data.etag); break; }
          if (r.status < 500 || attempt >= 3) throw new Error(message(r.data)); // 서버가 거절한 것은 다시 해도 같다
        } catch (e) { if (attempt >= 3 || (e instanceof Error && !(e instanceof TypeError))) throw e; } // 연결이 끊긴 것(TypeError)만 다시
        await sleep(500 * 2 ** attempt);
      }
      parts.push({ partNumber: p, etag }); sent += chunk.size; o.onBytes?.(sent);
    }
    const done = await api('POST', `/api/uploads/${id}/complete`, JSON.stringify({ parts }), true);
    if (done.status !== 200) throw new Error(message(done.data));
    return { id };
  } catch (e) {
    void api('DELETE', `/api/uploads/${id}`).catch(() => {});
    throw e;
  }
}

/**
 * 액션 인자 중 FormData의 파일이 한도를 넘으면 큰 것부터 조각으로 올리고 그 자리를 참조로 바꾼 인자를 돌려준다 (넘지 않으면 그대로).
 * 서버가 올릴 수 없는 종류(알 수 없는 확장자)나 이미 한도를 넘는 크기는 건드리지 않는다 — 액션이 자기 말로 거절한다.
 * onBytes: 지금까지 조각으로 올린 바이트 (진행 표시용)
 */
export async function externalizeBigFiles(args: unknown[], onBytes?: (total: number) => void): Promise<{ args: unknown[]; uploaded: number }> {
  let uploaded = 0; const out: unknown[] = [];
  for (const a of args) {
    if (!(a instanceof FormData)) { out.push(a); continue; }
    const files = [...a].filter((e): e is [string, File] => e[1] instanceof File && e[1].size > 0);
    let inline = files.reduce((n, [, f]) => n + f.size, 0);
    if (inline <= BIG_UPLOAD.inlineTotalBytes) { out.push(a); continue; }
    const pick = new Set<File>();
    for (const [, f] of [...files].sort((x, y) => y[1].size - x[1].size)) {
      if (inline <= BIG_UPLOAD.inlineTotalBytes) break;
      const cls = uploadClassOf(f.name);
      if (!cls || f.size > UPLOAD_CLASSES[cls].max) continue;
      pick.add(f); inline -= f.size;
    }
    if (!pick.size) { out.push(a); continue; }
    const refs = new Map<File, string>(); const made: string[] = [];
    try {
      for (const f of pick) {
        const base = uploaded;
        const { id } = await uploadBig(f, { onBytes: (s) => onBytes?.(base + s) });
        made.push(id); refs.set(f, uploadRef(id)); uploaded += f.size;
      }
    } catch (e) {
      for (const id of made) void api('DELETE', `/api/uploads/${id}`).catch(() => {});
      throw e;
    }
    const next = new FormData();
    for (const [k, v] of a) next.append(k, v instanceof File && refs.has(v) ? refs.get(v)! : v);
    out.push(next);
  }
  return { args: out, uploaded };
}

// 큰 업로드 (조각) — 웹이 20MB를 넘을 수 있는 파일을 올릴 때 쓴다. 로직은 lib/big-upload.ts, 설정은 lib/big-upload-config.ts.
//   POST   /api/uploads                  { name, type, size, purpose?, importId? } → { id, partBytes, parts }
//   PUT    /api/uploads/:id/parts/:n     조각 하나 (본문 그대로, Content-Length 필수) → { etag }
//   POST   /api/uploads/:id/complete     { parts: [{ partNumber, etag }] } → { id, name, type, size }
//   DELETE /api/uploads/:id              올리다 말기
// 모두 로그인한 사람만, x-lefa-rpc 머리가 있어야 한다 (다른 사이트의 폼이 부르지 못하게). 서명 URL은 쓰지 않는다 — 조각은 이 API가 받아 저장소(R2 바인딩 · 로컬 디스크)로 넘긴다.
import { getViewer } from '@api/lib/auth';
import { abortUpload, finishUpload, startUpload, uploadPart, type UploadFail } from '@api/lib/big-upload';

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const failed = (f: UploadFail) => json({ error: f.error, code: f.code }, f.status);

async function gate(req: Request): Promise<{ id: string } | Response> {
  if (req.headers.get('x-lefa-rpc') !== '1') return new Response('Forbidden', { status: 403 });
  const v = await getViewer();
  return v ? { id: v.id } : json({ error: 'Log in first.', code: 'login' }, 401);
}
/** 작은 JSON 본문 (64KB까지). 길이를 말하지 않는 요청(chunked)도 있어서 읽으면서 센다 */
async function small(req: Request): Promise<Record<string, unknown> | null> {
  const MAX = 65_536;
  if (Number(req.headers.get('content-length') ?? '0') > MAX || !req.body) return null;
  const reader = req.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      size += r.value.byteLength;
      if (size > MAX) { await reader.cancel().catch(() => {}); return null; }
      chunks.push(r.value);
    }
    const b = JSON.parse(await new Blob(chunks as BlobPart[]).text());
    return b && typeof b === 'object' && !Array.isArray(b) ? b as Record<string, unknown> : null;
  } catch { return null; }
}

export async function START(req: Request) {
  const g = await gate(req); if (g instanceof Response) return g;
  const b = await small(req); if (!b) return json({ error: 'Bad request.', code: 'bad_request' }, 400);
  const r = await startUpload(g.id, b);
  return r.ok ? json({ id: r.id, partBytes: r.partBytes, parts: r.parts }) : failed(r);
}

export async function PART(req: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const g = await gate(req); if (g instanceof Response) return g;
  const { id, n } = await params;
  const cl = req.headers.get('content-length');
  const r = await uploadPart(g.id, id, Number(n), cl !== null && /^\d+$/.test(cl) ? Number(cl) : null, req.body);
  return r.ok ? json({ etag: r.etag }) : failed(r);
}

export async function COMPLETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await gate(req); if (g instanceof Response) return g;
  const b = await small(req); if (!b) return json({ error: 'Bad request.', code: 'bad_request' }, 400);
  const r = await finishUpload(g.id, (await params).id, b.parts);
  return r.ok ? json({ id: r.id, name: r.name, type: r.type, size: r.size }) : failed(r);
}

export async function ABORT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await gate(req); if (g instanceof Response) return g;
  await abortUpload(g.id, (await params).id);
  return json({ ok: true });
}

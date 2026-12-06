// 프로젝트에 파일 더하기의 브라우저 쪽 (ML-004 · API-04): 보내기 전에 확장자 · MIME · 크기를 같은 규칙(uploadKindOf)으로 보고,
// 영상은 첫 화면 그림(포스터) · 길이를 그려 함께 보낸다(lib/video-still). 보내는 동안의 진행은 XMLHttpRequest의 upload 진행으로 —
// 액션 부르기(lib/api call)와 같은 봉투 · 머리를 쓰지만 fetch는 올리는 진행을 알려 주지 않아서 이 길만 따로 둔다
import { decode, encode, RPC_HEADER, type Envelope } from '@api/wire';
import { uploadKindOf, type UploadKind } from '@api/lib/media-project-config';
import { videoStill } from '@/lib/video-still';

/** 액션 하나를 파일과 함께 부른다. onProgress: 0..1 (보낸 바이트) */
export function rpcUpload<T>(mod: string, fn: string, args: unknown[], onProgress: (f: number) => void): Promise<T> {
  const f = new FormData();
  const marked = args.map((a, i) => {
    if (!(a instanceof FormData)) return a;
    for (const [k, v] of a) f.append(`__${i}:${k}`, v);
    return { __form: i };
  });
  f.set('__args', encode(marked));
  return new Promise<T>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', `/api/rpc/${mod}/${fn}`);
    x.withCredentials = true;
    x.setRequestHeader(RPC_HEADER, '1'); x.setRequestHeader('idempotency-key', crypto.randomUUID());
    x.upload.onprogress = (e) => { if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total); };
    x.onerror = () => reject(new Error('Couldn’t upload. Check your connection and try again.'));
    x.onload = () => {
      try {
        const env = decode<Envelope<T>>(x.responseText);
        if ('data' in env) resolve(env.data);
        else reject(new Error('error' in env ? env.error : 'Something went wrong.'));
      } catch { reject(new Error(x.status === 413 ? 'These files are too large to send at once. Add fewer at a time.' : 'Something went wrong.')); }
    };
    x.send(f);
  });
}

export type Picked = { file: File; kind: UploadKind };
/** 고른 파일을 나눈다: 보낼 것 · 받을 수 없는 것(이유: 영어 키 + params) */
export function sortFiles(files: File[], only?: UploadKind): { ok: Picked[]; refused: { error: string; params: Record<string, string | number> }[] } {
  const ok: Picked[] = []; const refused: { error: string; params: Record<string, string | number> }[] = [];
  for (const file of files) { const k = uploadKindOf(file, only); if (k.ok) ok.push({ file, kind: k.kind }); else refused.push({ error: k.error, params: k.params }); }
  return { ok, refused };
}

/** 브라우저로 녹화한 WebM처럼 머리에 길이가 없는 영상: 끝으로 한 번 옮겨 길이를 알아낸다 (못 알면 null) */
async function measuredDuration(file: File): Promise<number | null> {
  const url = URL.createObjectURL(file); const v = document.createElement('video');
  v.muted = true; v.preload = 'metadata'; v.src = url;
  try {
    return await new Promise<number | null>((res) => {
      const tm = setTimeout(() => res(null), 8000);
      const check = () => { if (Number.isFinite(v.duration) && v.duration > 0) { clearTimeout(tm); res(v.duration); } };
      v.addEventListener('loadedmetadata', () => { check(); if (!Number.isFinite(v.duration)) v.currentTime = 1e101; }, { once: true });
      v.addEventListener('durationchange', check);
      v.addEventListener('error', () => { clearTimeout(tm); res(null); }, { once: true });
    });
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}

/** 보낼 폼: files · 같은 순서의 posters(영상의 첫 화면, 못 그리면 빈 값) · durations(초, 모르면 빈 값) · role */
export async function uploadForm(list: Picked[], role?: 'logo'): Promise<FormData> {
  const form = new FormData();
  for (const p of list) {
    form.append('files', p.file);
    const still = p.kind === 'video' ? await videoStill(p.file) : null;
    form.append('posters', still?.poster ? new File([still.poster], 'poster.jpg', { type: 'image/jpeg' }) : '');
    const secs = still?.duration ?? (p.kind === 'video' ? await measuredDuration(p.file) : null);
    form.append('durations', secs ? String(secs) : '');
  }
  if (role) form.append('role', role);
  return form;
}

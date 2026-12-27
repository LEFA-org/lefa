// 프로젝트에 파일 더하기의 브라우저 쪽 (ML-004 · API-04 · 새 프로젝트의 사진과 동영상): 보내기 전에 확장자 · MIME · 크기를 같은 규칙(uploadKindOf)으로 보고,
// 영상은 첫 화면 그림(포스터) · 길이를 그려 함께 보낸다(lib/video-still). 음원은 이 브라우저에서 먼저 풀어 본다 — 들을 수 없으면 보내지 않고 알리고,
// 길이는 'durations'로 함께 보낸다 (서버가 머리로 알 수 없는 MP3 · OGG의 길이). 보내는 동안의 진행은 XMLHttpRequest의 upload 진행으로 —
// 액션 부르기(lib/api call)와 같은 봉투 · 머리를 쓰지만 fetch는 올리는 진행을 알려 주지 않아서 이 길만 따로 둔다
import { decode, encode, RPC_HEADER, type Envelope } from '@api/wire';
import { uploadKindOf, type UploadKind } from '@api/lib/media-project-config';
import { decodeAudioFile } from '@/components/media/editor/usePreviewAudio';
import { videoStill } from '@/lib/video-still';
import { externalizeBigFiles } from '@/lib/big-upload';
import { localizeReply, serverMessage } from '@/lib/server-message';

/** 액션 하나를 파일과 함께 부른다. onProgress: 0..1 (보낸 바이트) */
export async function rpcUpload<T>(mod: string, fn: string, args0: unknown[], onProgress: (f: number) => void): Promise<T> {
  // 요청에 싣기엔 큰 파일은 먼저 조각으로 올리고 요청에는 참조만 (lib/big-upload). 진행은 올린 바이트 전체에 대한 비율로 이어 간다
  const total = args0.reduce<number>((n, a) => n + (a instanceof FormData ? [...a].reduce((m, [, v]) => m + (v instanceof File ? v.size : 0), 0) : 0), 0);
  const { args, uploaded } = await externalizeBigFiles(args0, (sent) => onProgress(total ? sent / total : 0));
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
    x.upload.onprogress = (e) => { if (e.lengthComputable && e.total > 0) onProgress(uploaded ? Math.min(1, (uploaded + e.loaded) / Math.max(total, uploaded + e.total)) : e.loaded / e.total); };
    x.onerror = () => reject(new Error('Couldn’t upload. Check your connection and try again.'));
    x.onload = () => {
      try {
        const env = decode<Envelope<T>>(x.responseText);
        if ('data' in env) resolve(localizeReply(document.documentElement.lang, env.data));
        else reject(new Error(serverMessage(document.documentElement.lang, 'error' in env ? env.error : 'Something went wrong.')));
      } catch { reject(new Error(x.status === 413 ? 'These files are too large to send at once. Add fewer at a time.' : 'Something went wrong.')); }
    };
    x.send(f);
  });
}

export type Picked = { file: File; kind: UploadKind };
export type Refused = { error: string; params: Record<string, string | number> };
/** 고른 파일을 나눈다: 보낼 것 · 받을 수 없는 것(이유: 영어 키 + params) */
export function sortFiles(files: File[], only?: UploadKind | readonly UploadKind[]): { ok: Picked[]; refused: { error: string; params: Record<string, string | number> }[] } {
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

/** 보낼 폼: files · 같은 순서의 posters(영상의 첫 화면, 못 그리면 빈 값) · durations(초, 모르면 빈 값) · role. 이 브라우저에서 들을 수 없는 음원은 빼고 이유를 돌려준다 (보낼 것이 없으면 form = null) */
export async function uploadForm(list: Picked[], role?: 'logo'): Promise<{ form: FormData | null; refused: Refused[] }> {
  const form = new FormData(); const refused: Refused[] = []; let n = 0;
  for (const p of list) {
    let poster: Blob | null = null; let secs: number | null = null;
    if (p.kind === 'audio') {
      secs = await decodeAudioFile(p.file);
      if (secs === null) { refused.push({ error: '{name} couldn’t be played in this browser. Try an MP3, M4A or WAV file.', params: { name: p.file.name } }); continue; }
    } else if (p.kind === 'video') {
      const still = await videoStill(p.file);
      poster = still?.poster ?? null; secs = still?.duration ?? await measuredDuration(p.file);
    }
    form.append('files', p.file);
    form.append('posters', poster ? new File([poster], 'poster.jpg', { type: 'image/jpeg' }) : '');
    form.append('durations', secs ? String(secs) : '');
    n++;
  }
  if (role) form.append('role', role);
  return { form: n ? form : null, refused };
}

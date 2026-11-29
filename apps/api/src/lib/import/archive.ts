// 압축 파일 읽기 — Instagram "내 정보 다운로드"(JSON) 압축과, 사진을 모은 압축. 필요한 항목만 꺼낸다 (큰 압축도 메모리에 다 올리지 않는다)
import yauzl from 'yauzl';

export type ZipEntry = yauzl.Entry;

/**
 * 압축 안전 한도 (06-06). 압축 안의 이름으로 디스크에 쓰지 않으므로(꺼낸 것은 무작위 이름) 경로 탈출은 생기지 않지만, 그런 이름이 있으면 압축째 거절한다.
 * yauzl은 적힌 크기와 실제 크기가 다르면 읽기를 멈춘다 — 그래서 적힌 크기 · 압축률로 폭탄을 미리 거를 수 있다
 */
export const ZIP_LIMITS = {
  entries: 200_000, // Instagram 압축은 메시지 첨부까지 들어 수만 개가 될 수 있다
  ratio: 200, ratioFrom: 10 * 1024 * 1024, // 10MB가 넘는데 200배 넘게 줄어든 항목은 폭탄으로 본다 (사진 · 영상은 거의 줄지 않는다)
  mediaPerPost: 20, // Instagram 캐러셀 한도
  extractBytes: 10 * 1024 ** 3, // 작업 하나가 꺼내는 사진 · 영상 합계
};
export type Zip = { entries: Map<string, ZipEntry>; read: (e: ZipEntry, max?: number) => Promise<Buffer>; close: () => void };

export function openZip(path: string): Promise<Zip> {
  return new Promise((resolve, reject) => {
    yauzl.open(path, { lazyEntries: true, autoClose: false, validateEntrySizes: true }, (err, zip) => {
      if (err || !zip) return reject(new Error('This file isn’t a ZIP archive we can read.'));
      const entries = new Map<string, ZipEntry>(); let n = 0;
      zip.on('entry', (e: ZipEntry) => {
        if (++n > ZIP_LIMITS.entries) { zip.close(); reject(new Error(`This archive has more than ${ZIP_LIMITS.entries.toLocaleString('en')} files.`)); return; }
        if (!e.fileName.endsWith('/')) entries.set(e.fileName, e); zip.readEntry();
      });
      // yauzl은 절대 경로 · ../ 이름을 오류로 낸다
      zip.on('error', (e: Error) => reject(new Error(/path|file name/i.test(e.message) ? 'This archive has a file with an unsafe name, so we didn’t open it.' : 'This archive is damaged. Download it again and retry.')));
      zip.on('end', () => resolve({
        entries,
        read: (e, max = 200 * 1024 * 1024) => new Promise((res, rej) => {
          if (e.uncompressedSize > max) return rej(new Error(`${e.fileName.split('/').pop()} is too large.`));
          if (e.uncompressedSize > ZIP_LIMITS.ratioFrom && e.uncompressedSize > e.compressedSize * ZIP_LIMITS.ratio) return rej(new Error(`${e.fileName.split('/').pop()} looks wrong (it expands far too much), so we skipped it.`));
          zip.openReadStream(e, (er, s) => {
            if (er || !s) return rej(er ?? new Error('read failed'));
            const parts: Buffer[] = []; s.on('data', (c: Buffer) => parts.push(c)); s.on('end', () => res(Buffer.concat(parts))); s.on('error', rej);
          });
        }),
        close: () => zip.close(),
      }));
      zip.readEntry();
    });
  });
}

/** Instagram JSON은 UTF-8 바이트를 \u00xx로 적는다 — 한글 · 이모지가 깨진 채로 온다 */
export const fixText = (s: unknown): string => {
  if (typeof s !== 'string') return '';
  try { return /[\u0080-ÿ]/.test(s) && !/[^\u0000-ÿ]/.test(s) ? Buffer.from(s, 'latin1').toString('utf8') : s; } catch { return s; }
};

export type IgPost = { externalId: string; caption: string; takenAt: Date | null; media: string[] };
type IgMedia = { uri?: string; creation_timestamp?: number; title?: string };
type IgPostJson = { media?: IgMedia[]; title?: string; creation_timestamp?: number };

/** 압축 안 경로 찾기 — 압축 맨 위에 폴더가 하나 더 있을 수 있다 */
export function resolveEntry(entries: Map<string, ZipEntry>, uri: string): ZipEntry | undefined {
  const clean = uri.replace(/^\/+/, '');
  if (entries.has(clean)) return entries.get(clean);
  for (const [name, e] of entries) if (name.endsWith(`/${clean}`)) return e;
  return undefined;
}

/** Instagram 게시물 목록 (posts_1.json, posts_2.json …). HTML 형식이면 안내와 함께 실패 */
export async function instagramPosts(zip: Zip): Promise<{ posts: IgPost[]; username: string | null }> {
  const files = [...zip.entries.keys()].filter((n) => /(^|\/)(content|media)\/posts_\d+\.json$/.test(n)).sort();
  if (!files.length) {
    const html = [...zip.entries.keys()].some((n) => /posts_\d+\.html$/.test(n));
    throw new Error(html ? 'This archive is in HTML format. Download your information again and choose JSON as the format.' : 'We couldn’t find any posts in this archive. Make sure it’s an Instagram “Download your information” file with posts included.');
  }
  const posts: IgPost[] = [];
  for (const f of files) {
    const list = JSON.parse((await zip.read(zip.entries.get(f)!, 64 * 1024 * 1024)).toString('utf8')) as IgPostJson[] | { media?: IgPostJson[] };
    for (const p of Array.isArray(list) ? list : list.media ?? []) {
      const media = (p.media ?? []).filter((m) => m.uri);
      if (!media.length) continue;
      const ts = p.creation_timestamp ?? media[0]!.creation_timestamp;
      posts.push({
        externalId: `ig:${ts ?? 0}:${media[0]!.uri!.split('/').pop()}`,
        caption: fixText(p.title ?? media[0]!.title ?? ''),
        takenAt: ts ? new Date(ts * 1000) : null,
        media: media.slice(0, ZIP_LIMITS.mediaPerPost).map((m) => m.uri!),
      });
    }
  }
  let username: string | null = null;
  const info = [...zip.entries.keys()].find((n) => /personal_information\/personal_information\.json$/.test(n));
  if (info) {
    try {
      const j = JSON.parse((await zip.read(zip.entries.get(info)!, 4 * 1024 * 1024)).toString('utf8')) as { profile_user?: { string_map_data?: Record<string, { value?: string }> }[] };
      username = fixText(j.profile_user?.[0]?.string_map_data?.['Username']?.value) || null;
    } catch { /* 없어도 된다 */ }
  }
  return { posts: posts.sort((a, b) => (a.takenAt?.getTime() ?? 0) - (b.takenAt?.getTime() ?? 0)), username };
}

export const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;
export const VIDEO_EXT = /\.(mp4|webm)$/i;

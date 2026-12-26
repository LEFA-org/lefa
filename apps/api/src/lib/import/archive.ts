// 압축 파일 읽기 — Instagram "내 정보 다운로드"(JSON) 압축과, 사진을 모은 압축. 필요한 항목만 꺼낸다 (큰 압축도 메모리에 다 올리지 않는다)
import yauzl from '#platform/yauzl'; // Workers에서는 읽지 않는 자리가 들어온다 (platform/yauzl.workers.ts)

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
      if (err || !zip) return reject(new Error('This file isn’t a ZIP archive we can read. Upload the .zip file as you downloaded it, without unpacking it — a .tar, .rar or a single JSON file won’t work, and a file that was cut off during the upload can’t be read either. If Instagram gave you several parts, upload each part.'));
      const entries = new Map<string, ZipEntry>(); let n = 0;
      zip.on('entry', (e: ZipEntry) => {
        if (++n > ZIP_LIMITS.entries) { zip.close(); reject(new Error(`This archive has more than ${ZIP_LIMITS.entries.toLocaleString('en')} files, which is more than one import can read. Download your information again for a shorter date range, and leave out messages.`)); return; }
        if (!e.fileName.endsWith('/')) entries.set(e.fileName, e); zip.readEntry();
      });
      // yauzl은 절대 경로 · ../ 이름을 오류로 낸다
      zip.on('error', (e: Error) => reject(new Error(/path|file name/i.test(e.message) ? 'This archive has a file with an unsafe name (a path that points outside the archive), so we didn’t open it. Download it again straight from the source and upload it without re-zipping it.' : 'This archive is damaged — the download may have been cut off before it finished. Download it again and retry.')));
      zip.on('end', () => resolve({
        entries,
        read: (e, max = 200 * 1024 * 1024) => new Promise((res, rej) => {
          if (e.uncompressedSize > max) return rej(new Error(`${e.fileName.split('/').pop()} is larger than ${Math.round(max / 1024 ** 2)} MB, which is the most we read from one file in an archive, so it was skipped.`));
          if (e.uncompressedSize > ZIP_LIMITS.ratioFrom && e.uncompressedSize > e.compressedSize * ZIP_LIMITS.ratio) return rej(new Error(`${e.fileName.split('/').pop()} looks wrong (it expands far too much), so we skipped it.`));
          zip.openReadStream(e, (er, s) => {
            if (er || !s) return rej(er ?? new Error(`${e.fileName.split('/').pop()} couldn’t be read from the archive — it may be damaged.`));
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

/** 압축 안 경로 찾기 — 압축 맨 위에 폴더가 하나 더 있을 수 있다 */
export function resolveEntry(entries: Map<string, ZipEntry>, uri: string): ZipEntry | undefined {
  const clean = uri.replace(/^\/+/, '');
  if (entries.has(clean)) return entries.get(clean);
  for (const [name, e] of entries) if (name.endsWith(`/${clean}`)) return e;
  return undefined;
}

export const IMAGE_EXT = /\.(jpe?g|png|webp|gif)$/i;
export const VIDEO_EXT = /\.(mp4|webm)$/i;

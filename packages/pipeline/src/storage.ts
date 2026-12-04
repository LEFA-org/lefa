// 로컬 디스크 스토리지. 배포에서는 같은 함수 모양으로 S3 호환 저장소로 바꾼다
import { createReadStream, existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, normalize, resolve, sep } from 'node:path';

/** 저장소 루트: 위로 올라가며 pnpm-workspace.yaml을 찾는다 (번들 위치와 무관하게) */
export const repoRoot = (() => {
  let d = process.cwd();
  while (!existsSync(join(d, 'pnpm-workspace.yaml'))) { const up = dirname(d); if (up === d) return process.cwd(); d = up; }
  return d;
})();

export const storageRoot = (() => {
  const dir = process.env.STORAGE_DIR ?? '.storage';
  return isAbsolute(dir) ? dir : resolve(repoRoot, dir);
})();

export function storagePath(key: string): string {
  const p = normalize(join(storageRoot, key));
  if (!p.startsWith(storageRoot + sep)) throw new Error('storage key escapes the root');
  return p;
}

export async function put(key: string, bytes: Uint8Array): Promise<void> {
  const p = storagePath(key);
  await mkdir(dirname(p), { recursive: true });
  await writeFile(p, bytes);
}

export const read = (key: string) => readFile(storagePath(key));

export async function exists(key: string): Promise<number | null> {
  try { return (await stat(storagePath(key))).size; } catch { return null; }
}

/** range: 바이트 start ~ end (끝 포함) — 동영상 이어 보기 (HTTP Range) */
export const stream = (key: string, range?: { start: number; end: number }) => createReadStream(storagePath(key), range);

export const remove = (key: string) => rm(storagePath(key), { recursive: true, force: true });
/** 폴더 바로 아래 이름들 (없으면 빈 목록) */
export const children = (key: string): Promise<string[]> => readdir(storagePath(key)).catch(() => []);

/** 디렉터리 하나를 통째로 키 아래로 옮긴다 */
export async function putDir(key: string, from: string): Promise<void> {
  const p = storagePath(key);
  await rm(p, { recursive: true, force: true });
  await mkdir(dirname(p), { recursive: true });
  await cp(from, p, { recursive: true });
}

/** 공개 미디어 주소 (권한이 필요한 3D 패키지는 /api/revisions/... 로 나간다) */
export const mediaUrl = (key: string) => `/files/${key}`;

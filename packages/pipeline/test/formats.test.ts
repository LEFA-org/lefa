// 05-01: 올릴 수 있는 형식마다(.ldr은 convert.test) 변환 성공 · 실패와 원본 보존 — .mpd(여러 파일) · .io(Studio 압축) · .litor(Litor 프로젝트)
// 실제 litor-pack과 LDraw 라이브러리, 테스트 DB가 있어야 돈다 (CI에는 변환기가 없어 건너뛴다)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, DEFAULT_PERMISSIONS, profiles, projects, revisions, users } from '@lefa/db';
import { convertRevision, exists, litorPackBin, put, readPackage, repoRoot, storagePath } from '../src';

const ldraw = process.env.LDRAW_DIR ?? join(homedir(), 'ldraw');
const litorFixture = resolve(repoRoot, '../litor/crates/litor_build/tests/fixtures/projects/v3-steps.litor');
const ready = existsSync(litorPackBin()) && existsSync(join(ldraw, 'parts/3001.dat')) && !!process.env.DATABASE_URL_TEST;

const BRICK = (x: number, color = 4) => `1 ${color} ${x} 0 0 1 0 0 0 1 0 0 0 1 3001.dat`;
const MPD = ['0 FILE main.ldr', '0 Main', '1 16 0 0 0 1 0 0 0 1 0 0 0 1 wall.ldr', BRICK(0, 1), '', '0 FILE wall.ldr', '0 Wall', BRICK(0), BRICK(40), ''].join('\n');

/** zip 압축 하나 (Studio .io 꼴) */
function zipOf(files: Record<string, string>): Uint8Array {
  const dir = mkdtempSync(join(tmpdir(), 'lefa-io-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  execFileSync('zip', ['-q', 'model.io', ...Object.keys(files)], { cwd: dir });
  return readFileSync(join(dir, 'model.io'));
}

describe.skipIf(!ready)('converting each supported format', () => {
  const { db, client } = connect(process.env.DATABASE_URL_TEST);
  let projectId = ''; let n = 0;

  beforeAll(async () => {
    const [u] = await db.insert(users).values({ email: `formats-${Date.now()}@test.local`, passwordHash: 'x' }).returning();
    await db.insert(profiles).values({ userId: u!.id, displayName: 'Formats' });
    const [p] = await db.insert(projects).values({ ownerId: u!.id, slug: `formats-${Date.now()}`, title: 'Formats', permissions: DEFAULT_PERMISSIONS }).returning();
    projectId = p!.id;
  });
  afterAll(() => client.end());

  async function convert(name: string, bytes: Uint8Array) {
    n++;
    const key = `sources/formats/${projectId}/${n}/${name}`;
    await put(key, bytes);
    const [r] = await db.insert(revisions).values({ projectId, number: n, source: 'web_upload', sourceFileKey: key, sourceFileName: name }).returning();
    const result = await convertRevision(db, r!.id);
    const [row] = await db.select().from(revisions).where(eq(revisions.id, r!.id));
    // 성공해도 실패해도 올린 원본은 그대로 남는다
    expect(await exists(key)).toBe(bytes.length); // exists는 크기를 준다
    expect(new Uint8Array(readFileSync(storagePath(key)))).toEqual(new Uint8Array(bytes));
    return { result, row: row! };
  }

  it('an .mpd with a submodel converts every part in it', async () => {
    const { result, row } = await convert('house.mpd', new TextEncoder().encode(MPD));
    expect(result.ok).toBe(true);
    expect(row).toMatchObject({ status: 'ready', partCount: 3 });
    expect((await readPackage(storagePath(row.packageKey!))).parts.instances).toHaveLength(3);
  });

  it('a Studio .io archive converts its model.ldr', async () => {
    const { row } = await convert('wall.io', zipOf({ 'model.ldr': [BRICK(0), BRICK(40)].join('\n'), 'thumbnail.png': '' }));
    expect(row).toMatchObject({ status: 'ready', partCount: 2 });
  });

  // v3 = 단계가 있는 예전 Litor 프로젝트 (안정 부품 ID 이전이라 file_order). 더 새 버전은 그 버전을 아는 litor-pack이 필요하다
  it.skipIf(!existsSync(litorFixture))('a Litor project converts with its building steps', async () => {
    const { row } = await convert('model.litor', readFileSync(litorFixture));
    expect(row).toMatchObject({ status: 'ready', partCount: 5 });
    expect(row.capabilities).toMatchObject({ view3d: true, steps: true });
  });

  it('a broken file fails with a reason and leaves no package', async () => {
    const cases: [string, Uint8Array][] = [
      ['empty.io', zipOf({ 'readme.txt': 'no model here' })],
      ['broken.io', new TextEncoder().encode('this is not a zip')],
      ['broken.litor', new TextEncoder().encode('{"not": "a litor project"')],
      ['nothing.mpd', new TextEncoder().encode('0 FILE main.ldr\n0 nothing\n')],
    ];
    for (const [name, bytes] of cases) {
      const { result, row } = await convert(name, bytes);
      expect(result.ok, name).toBe(false);
      expect(row.status, name).toBe('failed');
      expect(row.failure?.message, name).toBeTruthy();
      expect(row.packageKey, name).toBeNull();
    }
  });
});

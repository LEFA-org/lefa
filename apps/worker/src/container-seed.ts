// 컨테이너 시험용: 샘플 3D 파일을 저장소에 올리고 변환 작업(convert_revision)을 jobs에 넣는다 — scripts/worker-container-check.sh 가 쓴다
// 사용: tsx src/container-seed.ts <3D 파일> [개수]   (DATABASE_URL · STORAGE_DRIVER=s3 · S3_* 는 환경 변수로)
import { basename } from 'node:path';
import { readFile } from 'node:fs/promises';
import { connect, projects, revisions, users } from '@lefa/db';
import { enqueue, put } from '@lefa/pipeline';

const file = process.argv[2]; const count = Number(process.argv[3] ?? 1);
if (!file) throw new Error('usage: container-seed.ts <file> [count]');
const { db, client } = connect(process.env.DATABASE_URL, { max: 2 });
const [u] = await db.insert(users).values({ email: `cfbox-${Date.now()}@lefa.local`, passwordHash: 'x' }).returning();
const bytes = await readFile(file);
const ids: string[] = [];
for (let n = 0; n < count; n++) {
  const [pr] = await db.insert(projects).values({ ownerId: u!.id, slug: `cfbox-${Date.now()}-${n}`, title: `Container check ${n + 1}`, status: 'draft', kind: 'buildable', permissions: { viewModel: 'everyone', viewParts: 'everyone', sourceFile: 'not_shared', allowDownloads: true, allowComments: true, allow3dComments: true, license: 'CC BY-NC 4.0' } }).returning();
  const key = `sources/${pr!.id}/1/${basename(file)}`;
  await put(key, bytes);
  const [rv] = await db.insert(revisions).values({ projectId: pr!.id, number: 1, label: 'First upload', source: 'web_upload', sourceFileKey: key, sourceFileName: basename(file) }).returning();
  await enqueue(db, 'convert_revision', { revisionId: rv!.id, makeCurrent: true });
  ids.push(rv!.id);
}
console.log(JSON.stringify({ revisions: ids }));
await client.end();

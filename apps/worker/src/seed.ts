// 데모 데이터. 사진은 seed/photos (CC BY / BY-SA, 출처는 seed/CREDITS.md와 media.credit).
// 창작자는 가상의 데모 계정이다 — 사진 작가를 사칭하지 않는다.
import { randomBytes, scrypt as scryptCb } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { eq } from 'drizzle-orm';
import { connect } from '@lefa/db';
import * as s from '@lefa/db/schema';
import { convertRevision, put, readPackage, repoRoot, storagePath, writeCatalog } from '@lefa/pipeline';
import { lefaEnv, seedAllowed } from '../../api/src/lib/env';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const here = dirname(fileURLToPath(import.meta.url));
export const DEMO_PASSWORD = 'lefa-demo-1';

async function hash(pw: string) { const salt = randomBytes(16); return `scrypt$${salt.toString('base64')}$${(await scrypt(pw, salt, 64)).toString('base64')}`; }

/** JPEG 크기: SOF 마커를 찾아 읽는다 (의존성 없이) */
export function jpegSize(b: Buffer): { width: number; height: number } {
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1]!; const len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  throw new Error('not a JPEG');
}

const CREATORS = [
  { key: 'mira', name: 'Mira Kang', bio: 'I build animals with their machinery showing, mixing Technic and System parts. Most of my instructions are free.', location: 'Lyon, France', links: [{ kind: 'website', label: 'mirakang.dev', url: 'https://mirakang.dev' }, { kind: 'social', label: 'Flickr', url: 'https://flickr.com/photos/mirakang' }, { kind: 'other', label: 'Rebrickable', url: 'https://rebrickable.com/users/mirakang' }] },
  { key: 'theo', name: 'Theo Park', bio: 'Mechs, spiders and trucks — the more joints, the better.', location: 'Busan', links: [] },
  { key: 'jun', name: 'Jun Lee', bio: 'A small Classic Space ship every week, and the hangars to park them in.', location: 'Berlin', links: [{ kind: 'social', label: 'Flickr', url: 'https://flickr.com/junlee' }] },
  { key: 'sana', name: 'Sana Ito', bio: 'Famous buildings and fantasy dioramas. Always experimenting with trees and rocks.', location: 'Kyoto', links: [] },
  { key: 'noah', name: 'Noah Kim', bio: 'Board games and chess sets in bricks.', location: 'Seoul', links: [] },
];
// 사진 번호 → 작품
const PROJECTS: { photo: number; owner: string; title: string; category: string; kind: 'showcase' | 'buildable'; description: string; tags: string[] }[] = [
  { photo: 0, owner: 'mira', title: 'Steampunk Elephant', category: 'Creatures', kind: 'buildable', description: 'A steampunk elephant with an engine room on its back. The legs swing on Technic pin joints, the trunk bends on chained links, and the engine room roof opens.', tags: ['steampunk', 'technic', 'moc', 'elephant'] },
  { photo: 8, owner: 'mira', title: 'Clockwork Dragon', category: 'Creatures', kind: 'showcase', description: 'A dragon on a rock spire, breathing a column of fire made of transparent orange pieces.', tags: ['dragon', 'creature'] },
  { photo: 1, owner: 'theo', title: 'Dieselpunk Wolf Spider', category: 'Mecha', kind: 'showcase', description: 'Eight legs, four propellers and a pilot who regrets everything.', tags: ['dieselpunk', 'mecha'] },
  { photo: 4, owner: 'theo', title: 'Long-Nose Truck', category: 'Vehicles', kind: 'buildable', description: 'A Technic truck with working steering and a tilting cab.', tags: ['technic', 'truck'] },
  { photo: 2, owner: 'jun', title: 'Egg Fighter', category: 'Space', kind: 'buildable', description: 'A one-seat fighter with a bubble canopy. Fits in your palm.', tags: ['space', 'classic-space'] },
  { photo: 3, owner: 'jun', title: 'Classic Space Dropship', category: 'Space', kind: 'showcase', description: 'Blue and grey, swept wings, a cargo bay that drops a rover.', tags: ['classic-space'] },
  { photo: 7, owner: 'jun', title: 'Neo Classic Hangar', category: 'Space', kind: 'buildable', description: 'A hangar with a working crane and space for two ships.', tags: ['classic-space', 'diorama'] },
  { photo: 11, owner: 'jun', title: 'Nomad Rover', category: 'Space', kind: 'showcase', description: 'A six-wheeled rover for long trips across the moon.', tags: ['space', 'rover'] },
  { photo: 5, owner: 'sana', title: 'Great Pyramid', category: 'Architecture', kind: 'buildable', description: 'Micro scale, with the three small queen’s pyramids.', tags: ['architecture', 'micro'] },
  { photo: 9, owner: 'sana', title: 'Himeji Castle', category: 'Architecture', kind: 'buildable', description: 'The White Heron castle on its stone base, in about 3,000 parts.', tags: ['architecture', 'castle'] },
  { photo: 6, owner: 'sana', title: 'Return of the King', category: 'Castle', kind: 'showcase', description: 'A diorama where everything inside the walls is built, so from above the village streets connect.', tags: ['castle', 'diorama'] },
  { photo: 10, owner: 'noah', title: 'Holiday Chess Set', category: 'Games', kind: 'buildable', description: 'A full chess set with a board that folds into a box.', tags: ['games', 'chess'] },
];
const PERMS = (kind: string): s.ProjectPermissions => ({ viewModel: 'everyone', viewParts: 'everyone', sourceFile: 'not_shared', allowDownloads: kind === 'buildable', allowComments: true, allow3dComments: true, license: 'CC BY-NC 4.0' });

async function rmStorage() {
  const { remove } = await import('@lefa/pipeline');
  for (const d of ['media/seed', 'packages', 'sources']) await remove(d);
}

export async function seed(url = process.env.DATABASE_URL) {
  // 시드는 사용자를 비운다 — 스테이징 · 운영에서는 돌지 않게 (정말 필요하면 LEFA_ALLOW_SEED=1)
  if (!seedAllowed()) throw new Error(`Refusing to seed: this is ${lefaEnv()} (LEFA_ENV/NODE_ENV). It would delete every account.`);
  const { db, client } = connect(url);
  await client`truncate users, media, projects, posts, comments, notifications, jobs, suppliers, rate_hits restart identity cascade`;
  await rmStorage();
  // 부품 카탈로그 (내 부품 · BrickLink 내보내기에 쓴다). LDraw 라이브러리가 없으면 건너뛴다
  await writeCatalog().then((r) => console.log(`  catalog: ${r.parts} parts, ${r.colors} colours`), (e) => console.log(`  catalog skipped — ${(e as Error).message}`));
  const pw = await hash(DEMO_PASSWORD);
  const ids: Record<string, string> = {};
  for (const c of [...CREATORS, { key: 'alex', name: 'Alex Rivera', bio: 'Learning to build bigger things.', location: '', links: [] }]) {
    const [u] = await db.insert(s.users).values({ email: `${c.key}@lefa.local`, passwordHash: pw }).returning();
    ids[c.key] = u!.id;
    await db.insert(s.profiles).values({ userId: u!.id, handle: c.key, displayName: c.name, bio: c.bio, location: c.location, links: c.links as s.ProfileLink[] });
  }
  const credits = JSON.parse(await readFile(join(here, '../seed/photos.json'), 'utf8')) as { file: string; credit: string }[];
  const mediaIds: string[] = [];
  for (const [i, c] of credits.entries()) {
    const bytes = await readFile(join(here, '../seed', c.file));
    const key = `media/seed/${String(i).padStart(2, '0')}.jpg`;
    await put(key, bytes);
    const { width, height } = jpegSize(bytes);
    const owner = PROJECTS.find((p) => p.photo === i)!.owner;
    const [m] = await db.insert(s.media).values({ ownerId: ids[owner]!, kind: 'image', storageKey: key, mime: 'image/jpeg', width, height, bytes: bytes.length, credit: c.credit }).returning();
    mediaIds[i] = m!.id;
  }
  const day = 86400_000; const now = Date.now();
  const projectIds: Record<string, string> = {};
  for (const [n, p] of PROJECTS.entries()) {
    const published = new Date(now - (n + 1) * 2.3 * day);
    const [pr] = await db.insert(s.projects).values({ ownerId: ids[p.owner]!, slug: p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), title: p.title, description: p.description, category: p.category, tags: p.tags,
      status: 'published', kind: p.kind, coverMediaId: mediaIds[p.photo]!, publishedCoverMediaId: mediaIds[p.photo]!, permissions: PERMS(p.kind), rights: { by: ids[p.owner]!, at: published.toISOString(), via: 'studio' }, publishedAt: published, createdAt: published, updatedAt: published }).returning();
    projectIds[p.title] = pr!.id;
    await db.insert(s.projectMedia).values({ projectId: pr!.id, mediaId: mediaIds[p.photo]!, position: 0 });
    await db.insert(s.projectMediaPublished).values({ projectId: pr!.id, mediaId: mediaIds[p.photo]!, position: 0 });
  }
  // 프로필 머리 사진 · 고정한 프로젝트 (C02) — 창작자마다 첫 프로젝트 사진, 프로젝트가 둘 이상이면 셋까지 고정
  for (const c of CREATORS) {
    const mine = PROJECTS.filter((p) => p.owner === c.key);
    if (!mine.length) continue;
    await db.update(s.profiles).set({ coverMediaId: mediaIds[mine[0]!.photo]!, featuredProjectIds: mine.length > 1 ? mine.slice(0, 3).map((p) => projectIds[p.title]!) : [] }).where(eq(s.profiles.userId, ids[c.key]!));
  }
  const POSTS: { by: string; kind: 'progress' | 'showcase' | 'general'; project?: string; photo?: number; body: string; hoursAgo: number }[] = [
    { by: 'mira', kind: 'progress', project: 'Steampunk Elephant', photo: 0, hoursAgo: 2, body: 'Six months later, the steampunk elephant is finally done. The legs really move on Technic pins, and you can open the engine room on its back. About 2,400 parts — I put the build steps on the project page.' },
    { by: 'jun', kind: 'progress', project: 'Neo Classic Hangar', photo: 7, hoursAgo: 5, body: 'Working on a Neo Classic Space hangar. Still deciding the colors for the machinery on the right wall — tell me what you think!' },
    { by: 'sana', kind: 'showcase', project: 'Return of the King', photo: 6, hoursAgo: 26, body: 'My diorama for the winter show. Everything inside the walls is built too, so from above the village streets connect.' },
    { by: 'theo', kind: 'showcase', project: 'Dieselpunk Wolf Spider', photo: 1, hoursAgo: 40, body: 'Eight legs, four propellers. Every leg has three joints — posing it takes longer than building it.' },
    { by: 'mira', kind: 'showcase', project: 'Clockwork Dragon', photo: 8, hoursAgo: 70, body: 'The fire is 300 transparent orange pieces stacked on a single axle.' },
    { by: 'noah', kind: 'general', hoursAgo: 90, body: 'Thinking about the next one — a turtle or an owl? Both would need a lot of curved slopes.' },
    { by: 'jun', kind: 'showcase', project: 'Egg Fighter', photo: 2, hoursAgo: 110, body: 'Small ship, big canopy. Instructions are up.' },
    { by: 'sana', kind: 'progress', project: 'Himeji Castle', photo: 9, hoursAgo: 150, body: 'The roofs took four tries. The trick was hinge plates at 22.5 degrees.' },
  ];
  const postIds: string[] = [];
  for (const p of POSTS) {
    const at = new Date(now - p.hoursAgo * 3600_000);
    const [po] = await db.insert(s.posts).values({ authorId: ids[p.by]!, kind: p.kind, body: p.body, projectId: p.project ? projectIds[p.project] : null, visibility: 'public', createdAt: at }).returning();
    postIds.push(po!.id);
    if (p.photo !== undefined) await db.insert(s.postMedia).values({ postId: po!.id, mediaId: mediaIds[p.photo]!, position: 0 });
  }
  // 팔로우 · 좋아요 · 저장 · 댓글
  const follow = async (a: string, b: string) => db.insert(s.follows).values({ followerId: ids[a]!, followeeId: ids[b]! });
  for (const [a, b] of [['alex', 'mira'], ['alex', 'jun'], ['jun', 'mira'], ['theo', 'mira'], ['sana', 'mira'], ['noah', 'mira'], ['mira', 'jun'], ['sana', 'jun'], ['mira', 'sana'], ['theo', 'sana'], ['jun', 'theo']]) await follow(a!, b!);
  const likers = ['alex', 'jun', 'theo', 'sana', 'noah', 'mira'];
  for (const [i, pid] of postIds.entries()) for (const who of likers.slice(0, 6 - (i % 5))) if (POSTS[i]!.by !== who) await db.insert(s.likes).values({ userId: ids[who]!, postId: pid });
  for (const t of ['Neo Classic Hangar', 'Clockwork Dragon', 'Himeji Castle', 'Long-Nose Truck']) await db.insert(s.saves).values({ userId: ids.alex!, targetKind: 'project', targetId: projectIds[t]! });
  await db.insert(s.saves).values({ userId: ids.alex!, targetKind: 'post', targetId: postIds[1]! });
  const comment = async (by: string, postIdx: number, body: string, hoursAgo: number, parentId?: string) => {
    const [c] = await db.insert(s.comments).values({ authorId: ids[by]!, targetKind: 'post', targetId: postIds[postIdx]!, parentId: parentId ?? null, body, createdAt: new Date(now - hoursAgo * 3600_000) }).returning();
    return c!.id;
  };
  const c1 = await comment('jun', 0, 'The joints look so natural. Could you post a close-up of the legs?', 1.5);
  await comment('mira', 0, 'The second photo is a close-up of the legs! Two pins hold each one so it only swings back and forth.', 1, c1);
  await comment('theo', 0, 'Great idea with the chain links on the trunk. Is the weight held by a beam inside?', 1.2);
  await comment('sana', 1, 'Grey with blue accents — that’s pure Classic Space.', 4);
  await comment('mira', 2, 'Love how you did the trees. Which leaf parts did you use?', 20);
  // 3D 샘플 — 실제 변환 파이프라인(litor-pack)을 그대로 거친다. Car · Voltron은 원래 자리에서 읽고, Gingerbread House만 저장소에 있다 (seed/samples, 출처는 seed/CREDITS.md)
  const ldraw = process.env.LDRAW_DIR ?? join(homedir(), 'ldraw');
  const SAMPLES = [
    { file: join(ldraw, 'models/car.ldr'), title: 'Sample Car', category: 'Vehicles', description: 'The small car that ships with the LDraw parts library. Open the 3D Model tab, click any part, and leave a comment pinned to it.', note: 'LDraw sample model', license: 'LDraw sample model' },
    // Litor가 여는 샘플 (assets/samples/README.md): LDraw OMR 21311-1, Orion Pobursky, CC BY 2.0 — 출처 · 라이선스를 그대로 밝힌다
    { file: resolve(repoRoot, '../litor/assets/samples/voltron-21311.mpd'), title: 'Voltron', category: 'Mecha', description: 'Set 21311-1 as an LDraw file: 2,317 parts in 115 submodels, every one placed off the stud grid. The model Litor opens with, used here to test large models in the browser. LEGO is a trademark of the LEGO Group and Voltron of World Events Productions; neither sponsors or endorses Lefa.', note: 'LDraw Official Model Repository (library.ldraw.org/omr/sets/1188), modelled by Orion Pobursky, shared unmodified under CC BY 2.0', license: 'CC BY 2.0' },
    // Lefa 공식 샘플 (Media Lab · 뷰어 · 편집기 체험용): LDraw OMR 10267-1, Orion Pobursky · Gerald Lasser, CC BY 2.0 — 맨 뒤에 둬서 앞의 둘의 순서(가장 최근 = Sample Car)를 바꾸지 않는다
    { file: join(here, '../seed/samples/gingerbread-house-10267.mpd'), title: 'Gingerbread House', category: 'Town', description: 'Set 10267-1 as an LDraw file: a gingerbread house with a brick chimney and candy-cane pillars, a Christmas tree, presents, a toy train and a snowblower, 1,461 parts with the build steps kept. Lefa’s sample for trying the 3D viewer, the build steps and Media Lab. LEGO is a trademark of the LEGO Group, which does not sponsor, authorize or endorse Lefa.', note: 'LDraw Official Model Repository (library.ldraw.org/omr/sets/1375), modelled by Orion Pobursky, with part files by Gerald Lasser, shared unmodified under CC BY 2.0 (creativecommons.org/licenses/by/2.0)', license: 'CC BY 2.0' },
  ].filter((m) => existsSync(m.file));
  const sampleProjects: { id: string; revisionId: string; title: string }[] = [];
  if (SAMPLES.length) {
    const [u] = await db.insert(s.users).values({ email: 'samples@lefa.local', passwordHash: pw }).returning();
    ids.samples = u!.id;
    await db.insert(s.profiles).values({ userId: u!.id, handle: 'samples', displayName: 'Lefa Samples', bio: 'Reference models for trying the 3D viewer. Not original work by this account — see each project for where the model comes from.' });
    for (const [n, m] of SAMPLES.entries()) {
      const at = new Date(now - (n + 1) * 3600_000 * 3);
      const [pr] = await db.insert(s.projects).values({ ownerId: u!.id, slug: m.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), title: m.title, description: `${m.description}\n\nSource: ${m.note}.`, category: m.category, tags: ['sample', '3d'],
        status: 'published', kind: 'buildable', permissions: { ...PERMS('buildable'), license: m.license }, rights: { by: u!.id, at: at.toISOString(), via: 'studio' }, publishedAt: at, createdAt: at, updatedAt: at }).returning();
      const name = m.file.split('/').pop()!;
      const key = `sources/${pr!.id}/1/${name}`;
      await put(key, await readFile(m.file));
      const [rv] = await db.insert(s.revisions).values({ projectId: pr!.id, number: 1, label: 'First upload', source: 'web_upload', sourceFileKey: key, sourceFileName: name, createdAt: at }).returning();
      const t = Date.now();
      const r = await convertRevision(db, rv!.id);
      console.log(`  ${m.title}: ${r.ok ? 'converted' : `failed — ${r.failure?.message}`} in ${Date.now() - t}ms`);
      if (r.ok) sampleProjects.push({ id: pr!.id, revisionId: rv!.id, title: m.title });
    }
    for (const [n, sp] of sampleProjects.entries()) {
      // 한 분씩 앞서게 — 같은 시각이면 프로필의 게시물 순서가 정해지지 않는다
      const [po] = await db.insert(s.posts).values({ authorId: ids.samples!, kind: 'showcase', projectId: sp.id, revisionId: sp.revisionId, visibility: 'public',
        body: `${sp.title} is up in 3D. Rotate it, click a part to see what it is, and pin a comment to the exact spot you mean.`, createdAt: new Date(now - 0.5 * 3600_000 - n * 60_000) }).returning();
      postIds.push(po!.id);
      for (const who of ['mira', 'jun', 'alex']) await db.insert(s.likes).values({ userId: ids[who]!, postId: po!.id });
      // 3D 주석 두 개 — 부품에 고정. 3D 댓글은 프로젝트에 모이고, 이 게시물의 3D 화면에서 달린 것으로 남긴다
      const [rev] = await db.select().from(s.revisions).where(eq(s.revisions.id, sp.revisionId));
      const pkg = await readPackage(storagePath(rev!.packageKey!));
      const b = pkg.manifest.model.bounds; const c = b.min.map((v, i) => (v + b.max[i]!) / 2) as [number, number, number];
      const size = Math.max(...b.max.map((v, i) => v - b.min[i]!));
      const camera = { position: [c[0] + size * 1.2, c[1] + size * 0.7, c[2] + size * 1.2] as [number, number, number], target: c, fov: 40 };
      const notes: [string, number, string][] = [['jun', 0, 'Is this part glued, or does it come off?'], ['mira', Math.floor(pkg.parts.instances.length / 2), 'Love the colour choice here.']];
      for (const [i, [who, idx, body]] of notes.entries()) {
        const [cm] = await db.insert(s.comments).values({ authorId: ids[who]!, targetKind: 'project', targetId: sp.id, body, createdAt: new Date(now - (20 - i) * 60_000) }).returning();
        await db.insert(s.annotations).values({ commentId: cm!.id, revisionId: sp.revisionId, number: i + 1, anchorKind: 'part', partId: BigInt(pkg.parts.instances[idx]!.id), localPoint: [0, 0, 0], localNormal: [0, 1, 0], camera, originPostId: po!.id });
      }
    }
  }
  // alex의 내 부품 — Sample Car를 대부분 갖고 있다(몇 가지는 모자라고, BrickLink에서 가져온 한 줄은 확인이 필요하다)
  const car = sampleProjects.find((p) => p.title === 'Sample Car');
  if (car) {
    const [rev] = await db.select().from(s.revisions).where(eq(s.revisions.id, car.revisionId));
    const pkg = await readPackage(storagePath(rev!.packageKey!));
    const count = new Map<string, { part: string; color: number; qty: number }>();
    for (const i of pkg.parts.instances) { const part = pkg.parts.parts[i.part]!.designation.toLowerCase(); const k = `${part}:${i.color}`; const e = count.get(k) ?? { part, color: i.color, qty: 0 }; e.qty++; count.set(k, e); }
    const rows = [...count.values()].map((e, n) => ({ ...e, qty: n % 5 === 0 ? Math.max(0, e.qty - 2) : n % 7 === 3 ? 0 : e.qty + (n % 3) })).filter((e) => e.qty > 0);
    await db.insert(s.inventoryItems).values(rows.map((e) => ({ userId: ids.alex!, part: e.part, color: e.color, condition: 'new' as const, qty: e.qty, source: 'manual' })));
    await db.insert(s.inventoryItems).values({ userId: ids.alex!, part: '3794', color: 72, condition: 'used', qty: 6, source: 'bricklink', sourceRef: '3794', needsCheck: 'BrickLink 3794 matches more than one LDraw part (3794a, 3794b)' });
    // 부품 직접판매 테스트용 공급업체 두 곳 — 가짜 데이터. Sample Car 부품 대부분을 공급하고, 조립품(…c01)은 어디에도 없다
    const [a, b] = await db.insert(s.suppliers).values([
      { name: 'Seoul Brick Supply (test)', contact: 'orders@seoul-brick.test', leadDays: 3, inboundShippingKrw: 3000, note: 'Test data — not a real supplier' },
      { name: 'Busan Parts Wholesale (test)', contact: 'sales@busan-parts.test', leadDays: 4, inboundShippingKrw: 2500, note: 'Test data — not a real supplier' },
    ]).returning();
    const until = new Date(now + 7 * 86400_000); const offers: (typeof s.supplierOffers.$inferInsert)[] = [];
    [...count.values()].forEach((e, n) => {
      if (/c\d\d$/.test(e.part)) return;
      const base = 30 + ((e.part.charCodeAt(0) * 7 + e.part.length * 13 + e.color) % 90);
      if (n % 4 !== 3) offers.push({ supplierId: a!.id, supplierSku: `SBS-${e.part}-${e.color}`, part: e.part, color: e.color, condition: 'new', qtyAvailable: n % 6 === 1 ? 1 : 500, costKrw: base, leadDays: 3, validUntil: until });
      if (n % 3 !== 0) offers.push({ supplierId: b!.id, supplierSku: `BPW${e.part}/${e.color}`, part: e.part, color: e.color, condition: 'new', qtyAvailable: 300, costKrw: base + (n % 2 ? -8 : 12), leadDays: 4, validUntil: until });
    });
    await db.insert(s.supplierOffers).values(offers);
  }
  // 운영자 (/ops)
  await db.insert(s.users).values({ email: 'ops@lefa.local', passwordHash: pw, role: 'staff' }).returning().then(async ([u]) => {
    await db.insert(s.profiles).values({ userId: u!.id, handle: 'ops', displayName: 'Lefa Ops', bio: 'Lefa operations (staff).' });
  });
  // 알림 (alex 기준)
  await db.insert(s.notifications).values([
    { userId: ids.alex!, kind: 'follow', actorId: ids.theo!, data: {}, createdAt: new Date(now - 4 * 3600_000) },
    { userId: ids.alex!, kind: 'project_update', actorId: ids.jun!, targetKind: 'project', targetId: projectIds['Neo Classic Hangar']!, data: { excerpt: 'New version' }, createdAt: new Date(now - 6 * 3600_000) },
    { userId: ids.mira!, kind: 'comment', actorId: ids.theo!, targetKind: 'post', targetId: postIds[0]!, data: { excerpt: 'Great idea with the chain links on the trunk.' }, createdAt: new Date(now - 1.2 * 3600_000) },
  ]);
  await client.end();
  return { ids, projectIds, postIds };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await seed(process.argv[2]);
  console.log(`seeded ${Object.keys(r.ids).length} users, ${Object.keys(r.projectIds).length} projects, ${r.postIds.length} posts — password ${DEMO_PASSWORD}`);
}

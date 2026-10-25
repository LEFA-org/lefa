import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { buildApp } from './app.js';
import { hashPassword } from './auth/password.js';
import { loadConfig } from './config.js';
import { Db } from './db.js';
import { makeLdrModel, makePdf, type PdfPage } from './dev/pdf-writer.js';
import { LICENSE_VERSION, TERMS_VERSION } from './routes/commerce.js';

/**
 * Development seed. Everything after account creation goes through the real HTTP API (in-process),
 * so data obeys the same RLS/trigger rules and leaves the same audit trail as real usage.
 * Run on an empty database: `pnpm db:reset && pnpm db:migrate && pnpm catalog:import && pnpm db:seed`.
 */
export const SEED_PASSWORD = 'lefa-dev-password';

const USERS = [
  { email: 'admin@lefa.local', name: '운영자', handle: 'lefa_admin', roles: ['user', 'admin', 'moderator'] },
  { email: 'mod@lefa.local', name: '검토자', handle: 'lefa_mod', roles: ['user', 'moderator'] },
  { email: 'alice@lefa.local', name: 'Alice', handle: 'alice', roles: ['user', 'creator'] },
  { email: 'bob@lefa.local', name: 'Bob', handle: 'bob', roles: ['user', 'creator'] },
  { email: 'newbie@lefa.local', name: '초보 빌더', handle: 'newbie', roles: ['user'] },
] as const;
type Handle = (typeof USERS)[number]['handle'];

const ORIGIN = 'http://localhost:3000';
const RGB: Record<number, [number, number, number]> = { 0: [27, 42, 52], 1: [30, 90, 168], 2: [0, 133, 43], 4: [180, 0, 0], 14: [250, 200, 10], 15: [244, 244, 244], 19: [215, 186, 140], 71: [160, 161, 159], 72: [108, 110, 104], 70: [95, 49, 9] };

interface Build { layers: Array<{ part: string; color: number; positions: Array<[number, number]> }> }
interface SeedCreation {
  owner: Handle; slug: string; title: string; tagline: string; summary: string; category: string;
  status: 'wip' | 'completed'; tags: string[]; palette: number[]; build?: Build; physical?: boolean;
  /** S5: sold as paid instructions from v1.0 (price in KRW). */
  paid?: number;
}

// Five original, buildable MOCs (S2 UAT) + community-only works.
const CREATIONS: SeedCreation[] = [
  {
    owner: 'alice', slug: 'harbor-tugboat', title: '항구 예인선', tagline: '미니피겨 2명이 타는 작은 예인선', category: 'vehicle', status: 'completed',
    summary: '항구에서 일하는 작은 예인선. 조타실 지붕이 열리고 미니피겨 2명이 탈 수 있습니다.', tags: ['배', '항구', 'Minifig scale'], palette: [4, 15, 0], physical: true,
    build: { layers: [
      { part: '3001.dat', color: 0, positions: [[0, 0], [80, 0], [160, 0]] },
      { part: '3001.dat', color: 4, positions: [[40, 0], [120, 0]] },
      { part: '3003.dat', color: 15, positions: [[60, 0], [100, 0]] },
      { part: '3004.dat', color: 0, positions: [[80, 0]] },
    ] },
  },
  {
    owner: 'alice', slug: 'corner-bakery', title: '골목 모퉁이 빵집', tagline: '내부 인테리어까지 담은 2층 모듈러', category: 'architecture', status: 'completed',
    summary: '2층 모듈러 빵집. 1층 진열대와 2층 주거 공간이 있습니다.', tags: ['모듈러', '건물', '빵집'], palette: [19, 70, 15],
    build: { layers: [
      { part: '3001.dat', color: 19, positions: [[0, 0], [80, 0], [0, 40], [80, 40]] },
      { part: '3001.dat', color: 19, positions: [[40, 0], [40, 40]] },
      { part: '3010.dat', color: 15, positions: [[0, 0], [80, 0]] },
      { part: '3003.dat', color: 70, positions: [[20, 20], [60, 20], [100, 20]] },
    ] },
  },
  {
    owner: 'bob', slug: 'scout-mech-mk2', title: '정찰 메카 Mk.2', tagline: '관절 가동 범위를 넓힌 2세대', category: 'mech', status: 'completed',
    summary: '관절 가동 범위를 넓힌 2세대 정찰 메카. 무릎과 어깨가 두 축으로 움직입니다.', tags: ['메카', '로봇', 'Mk.2'], palette: [71, 72, 1],
    build: { layers: [
      { part: '3003.dat', color: 72, positions: [[0, 0], [60, 0]] },
      { part: '3004.dat', color: 71, positions: [[10, 0], [50, 0]] },
      { part: '3001.dat', color: 71, positions: [[30, 0]] },
      { part: '3003.dat', color: 1, positions: [[30, 0]] },
    ] },
  },
  {
    owner: 'bob', slug: 'desert-rover', title: '사막 탐사 로버', tagline: '6륜 서스펜션 탐사 차량', category: 'vehicle', status: 'completed',
    summary: '6륜 서스펜션을 단 사막 탐사 차량. 짐칸에 샘플 상자를 싣습니다.', tags: ['로버', '우주', '탐사'], palette: [19, 14, 0],
    build: { layers: [
      { part: '3001.dat', color: 19, positions: [[0, 0], [80, 0], [160, 0]] },
      { part: '3001.dat', color: 14, positions: [[40, 0], [120, 0]] },
      { part: '3004.dat', color: 0, positions: [[0, 0], [160, 0]] },
    ] },
  },
  {
    owner: 'alice', slug: 'forest-cabin', title: '숲속 오두막', tagline: '통나무 질감을 살린 작은 쉼터', category: 'nature', status: 'completed',
    summary: '통나무 질감을 살린 작은 오두막. 굴뚝과 장작 더미가 있습니다.', tags: ['숲', '오두막', '자연'], palette: [70, 2, 15],
    build: { layers: [
      { part: '3001.dat', color: 70, positions: [[0, 0], [80, 0]] },
      { part: '3001.dat', color: 70, positions: [[40, 0]] },
      { part: '3003.dat', color: 2, positions: [[20, 0], [60, 0], [100, 0]] },
      { part: '3004.dat', color: 15, positions: [[60, 0]] },
    ] },
  },
  {
    owner: 'alice', slug: 'lighthouse-hill', title: '등대 언덕', tagline: '불이 들어오는 등대와 작은 선착장', category: 'architecture', status: 'completed', paid: 5000,
    summary: '언덕 위 등대와 선착장 비네트. 유료 설명서에는 조명 브릭 배치 팁과 대체 부품 안내가 들어 있어요.', tags: ['등대', '바다', '유료 설명서'], palette: [15, 4, 1],
    build: { layers: [
      { part: '3001.dat', color: 72, positions: [[0, 0], [80, 0], [160, 0]] },
      { part: '3003.dat', color: 15, positions: [[60, 0], [100, 0]] },
      { part: '3003.dat', color: 4, positions: [[80, 0]] },
      { part: '3004.dat', color: 15, positions: [[80, 0]] },
    ] },
  },
  {
    owner: 'bob', slug: 'reading-nook', title: '창가 독서 공간', tagline: '햇살 드는 작은 인테리어 비네트', category: 'interior', status: 'wip',
    summary: '창가 소파와 책장을 담은 인테리어 비네트. 아직 조명 부분을 다듬는 중입니다.', tags: ['인테리어', '비네트'], palette: [1, 15, 19],
  },
  {
    owner: 'alice', slug: 'robot-buddy', title: '꼬마 로봇 친구', tagline: '책상 위에 두는 작은 캐릭터', category: 'character', status: 'wip',
    summary: '책상 위에 두는 작은 로봇 캐릭터. 표정 타일을 바꿀 수 있습니다.', tags: ['캐릭터', '로봇'], palette: [14, 0, 15],
  },
];

const DRAFTS = [
  { owner: 'alice' as Handle, title: '(비공개) 등대 초안', summary: '아직 공개하지 않은 초안입니다.' },
  { owner: 'bob' as Handle, title: '(비공개) 비밀 우주선', summary: 'Bob의 비공개 Draft.' },
];

/** Stylised brick illustration (stacked bricks with studs) rendered from SVG. */
async function brickImage(colors: number[], variant: number): Promise<Buffer> {
  const [a, b, c] = colors.map((id) => RGB[id] ?? [150, 150, 150]) as Array<[number, number, number]>;
  const css = (rgb: [number, number, number], k = 1) => `rgb(${rgb.map((v) => Math.round(Math.min(255, v * k))).join(',')})`;
  const bricks: string[] = [];
  const rows = 4 + variant;
  for (let r = 0; r < rows; r++) {
    const width = 4 - (r % 2);
    const color = [a!, b!, c!][(r + variant) % 3]!;
    const x0 = 260 + (r % 2) * 60 - variant * 20;
    const y = 560 - r * 70;
    for (let i = 0; i < width; i++) {
      const x = x0 + i * 120;
      bricks.push(`<rect x="${x}" y="${y}" width="116" height="66" rx="6" fill="${css(color)}" stroke="${css(color, 0.7)}" stroke-width="3"/>`);
      bricks.push(`<ellipse cx="${x + 30}" cy="${y - 4}" rx="18" ry="7" fill="${css(color, 1.15)}" stroke="${css(color, 0.7)}" stroke-width="2"/>`);
      bricks.push(`<ellipse cx="${x + 86}" cy="${y - 4}" rx="18" ry="7" fill="${css(color, 1.15)}" stroke="${css(color, 0.7)}" stroke-width="2"/>`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${css(c!, 1.6)}"/><stop offset="1" stop-color="${css(a!, 0.55)}"/></linearGradient></defs>
    <rect width="1200" height="900" fill="url(#g)"/><ellipse cx="600" cy="720" rx="420" ry="50" fill="rgba(0,0,0,0.18)"/>${bricks.join('')}</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

function instructionsPdf(title: string, build: Build): Buffer {
  const pages: PdfPage[] = [{ title, lines: ['LEFA seed instructions', `${build.layers.length} steps`, 'Original design - free to build'] }];
  build.layers.forEach((layer, i) => {
    const blocks = [];
    for (let k = 0; k <= i; k++) {
      const l = build.layers[k]!;
      for (const [x] of l.positions) blocks.push({ x: 60 + x * 1.2, y: 150 + k * 34, w: l.part === '3001.dat' ? 90 : l.part === '3003.dat' ? 45 : 45, h: 30, rgb: RGB[l.color] ?? [150, 150, 150] as [number, number, number] });
    }
    pages.push({ title: `Step ${i + 1}`, lines: [`Add ${layer.positions.length} x ${layer.part.replace('.dat', '')} (colour ${layer.color})`], blocks });
  });
  return makePdf(pages);
}

class Session {
  /** `cookie` for a browser session; `bearer` for the Litor desktop app (no cookie, no Origin). */
  constructor(private app: FastifyInstance, public cookie: string, private bearer?: string) {}
  async req(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await this.app.inject({
      method: method as any, url,
      headers: { ...(this.bearer ? { authorization: `Bearer ${this.bearer}` } : { origin: ORIGIN, cookie: this.cookie }), ...(body !== undefined && !Buffer.isBuffer(body) && { 'content-type': 'application/json' }), ...headers },
      payload: Buffer.isBuffer(body) ? body : body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.statusCode >= 400) throw new Error(`${method} ${url} → ${res.statusCode} ${res.body}`);
    return res.body ? res.json() : null;
  }
  async upload(bytes: Buffer, filename: string, mime: string, purpose: string, visibility = 'private') {
    const pre = await this.req('POST', '/api/v1/assets/presign', { filename, mime, byteSize: bytes.length, purpose, visibility });
    await this.req('PUT', pre.upload.url, bytes, { 'content-type': mime });
    return pre.assetId as string;
  }
}

export async function seed(log: (m: string) => void = console.log) {
  const config = loadConfig();
  const db = new Db(config.databaseUrl);
  const existing = await db.asService((tx) => tx.query("SELECT 1 FROM users WHERE email = 'alice@lefa.local'"));
  if (existing.rows[0]) {
    log('already seeded (alice@lefa.local exists) — run `pnpm db:reset` for a fresh seed');
    await db.close();
    return;
  }
  const hash = await hashPassword(SEED_PASSWORD);
  await db.asService(async (tx) => {
    for (const u of USERS) {
      const { rows } = await tx.query('INSERT INTO users (email, display_name) VALUES ($1, $2) RETURNING id', [u.email, u.name]);
      await tx.query('INSERT INTO user_credentials (user_id, password_hash) VALUES ($1, $2)', [rows[0].id, hash]);
      await tx.query('INSERT INTO profiles (user_id, handle) VALUES ($1, $2)', [rows[0].id, u.handle]);
      for (const r of u.roles) await tx.query('INSERT INTO user_roles (user_id, role) VALUES ($1, $2)', [rows[0].id, r]);
    }
  });
  await db.close();

  const app = await buildApp(config);
  const s = {} as Record<Handle, Session>;
  for (const u of USERS) {
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { origin: ORIGIN, 'content-type': 'application/json' }, payload: JSON.stringify({ email: u.email, password: SEED_PASSWORD }) });
    s[u.handle] = new Session(app, String(res.headers['set-cookie']).split(';')[0]!);
  }
  const mod = s.lefa_mod;

  await s.alice.req('PATCH', '/api/v1/me/profile', { bio: '바다와 골목 풍경을 브릭으로 옮깁니다. 주로 미니피겨 스케일.' });
  await s.bob.req('PATCH', '/api/v1/me/profile', { bio: '메카와 탐사 차량을 만듭니다. 관절 기믹 좋아해요.' });
  await s.alice.req('PATCH', '/api/v1/me/profile/extras', { links: [{ label: '포트폴리오', url: 'https://example.com/alice' }] });

  const created: Record<string, { id: string; slug: string; mediaAsset: string }> = {};
  for (const [i, c] of CREATIONS.entries()) {
    const owner = s[c.owner];
    const cr = await owner.req('POST', '/api/v1/creations', {
      title: c.title, tagline: c.tagline, summary: c.summary, category: c.category, buildStatus: c.status, tags: c.tags, slug: c.slug,
    });
    let first = '';
    for (let v = 0; v < 3; v++) {
      const assetId = await owner.upload(await brickImage(c.palette, (v + i) % 3), `${c.slug}-${v + 1}.jpg`, 'image/jpeg', 'gallery');
      await owner.req('POST', `/api/v1/creations/${cr.id}/media`, { assetId, caption: ['정면', '측면', '디테일'][v], altText: `${c.title} ${['정면', '측면', '디테일'][v]} 사진` });
      first ||= assetId;
    }
    await owner.req('POST', `/api/v1/creations/${cr.id}/publish`, { visibility: 'public' });
    await owner.req('POST', `/api/v1/creations/${cr.id}/build-log`, { title: '구상과 첫 시제품', body: '색 조합을 먼저 정하고 뼈대를 세웠습니다.', happenedAt: '2026-09-20' });
    const logImg = await owner.upload(await brickImage(c.palette, 2), `${c.slug}-log.jpg`, 'image/jpeg', 'build_log');
    await owner.req('POST', `/api/v1/creations/${cr.id}/build-log`, { title: '디테일 다듬기', body: '작은 부품으로 질감을 더했습니다.', assetId: logImg, happenedAt: '2026-10-05' });
    created[c.slug] = { id: cr.id, slug: cr.slug, mediaAsset: first };
  }
  for (const d of DRAFTS) await s[d.owner].req('POST', '/api/v1/creations', { title: d.title, summary: d.summary });

  // S5: alice sells paid instructions (verified seller + license grant); bob's seller account awaits review.
  const aliceSeller = await s.alice.req('POST', '/api/v1/sellers/onboarding', {
    displayName: '앨리스 브릭 스튜디오', businessType: 'individual', legalName: '김앨리스', accountLast4: '4821', termsVersion: TERMS_VERSION, agree: true,
  });
  await mod.req('PATCH', `/api/v1/admin/sellers/${aliceSeller.seller.id}`, { verificationState: 'verified', note: '본인 확인 (샌드박스 시드)' });
  await s.bob.req('POST', '/api/v1/sellers/onboarding', {
    displayName: '밥의 메카 공방', businessType: 'business', legalName: '메카공방', businessNumber: '123-45-67890', accountLast4: '7700', termsVersion: TERMS_VERSION, agree: true,
  });

  // Buildable releases (S2): model + PDF + BOM from model → rights approval → review → publish.
  let buildable = 0;
  for (const c of CREATIONS.filter((x) => x.build)) {
    const owner = s[c.owner];
    const cid = created[c.slug]!.id;
    const rights = await owner.req('POST', `/api/v1/rights/${cid}`, {
      rightsType: 'original', declaration: '직접 설계한 오리지널 MOC입니다. 외부 IP를 사용하지 않았습니다.',
      scope: { photo_display: true, model_publish: true, instructions_distribution: true, paid_sale: !!c.paid, physical_kit: false },
    });
    await owner.req('PATCH', `/api/v1/rights/record/${rights.id}`, { reviewState: 'submitted' });
    await mod.req('PATCH', `/api/v1/admin/reviews/rights/${rights.id}`, { reviewState: 'approved', note: '오리지널 디자인 확인 (시드)' });
    const rel = await owner.req('POST', `/api/v1/creations/${cid}/releases`, { version: '1.0', changelog: '첫 공개 버전' });
    const model = await owner.upload(Buffer.from(makeLdrModel({ name: c.title.replace(/[^\x20-\x7e]/g, '') || c.slug, layers: c.build!.layers })), `${c.slug}.ldr`, 'application/x-ldraw', 'model');
    await owner.req('POST', `/api/v1/releases/${rel.id}/assets`, { assetId: model, kind: 'model' });
    const pdf = await owner.upload(instructionsPdf(c.slug, c.build!), `${c.slug}-instructions.pdf`, 'application/pdf', 'instructions');
    await owner.req('POST', `/api/v1/releases/${rel.id}/assets`, { assetId: pdf, kind: 'instructions' });
    await owner.req('POST', `/api/v1/releases/${rel.id}/bom/import`, { source: 'model', apply: true });
    // Paid works get their listing before the release goes public, so it is never distributed for free.
    const listing = c.paid ? await owner.req('POST', '/api/v1/listings', {
      releaseId: rel.id, priceMinor: c.paid, supportNote: '조립 문제는 ‘막히셨나요?’로 알려 주세요. 3일 안에 답할게요.',
    }) : null;
    if (c.paid) await owner.req('POST', `/api/v1/creations/${cid}/license-grants`, { scopes: ['paid_instruction_sales'], territory: 'KR', agreementVersion: LICENSE_VERSION, agree: true });
    await owner.req('POST', `/api/v1/releases/${rel.id}/submit-review`, {});
    await mod.req('PATCH', `/api/v1/admin/reviews/releases/${rel.id}`, { status: 'published', note: '설명서·부품표 확인 (시드)' });
    if (listing) {
      await owner.req('POST', `/api/v1/listings/${listing.id}/submit-review`, {});
      await mod.req('PATCH', `/api/v1/admin/listings/${listing.id}`, { decision: 'approve', note: '오리지널 디자인, 판매 범위 확인 (시드)' });
    }
    if (c.physical) {
      const photo = await owner.upload(await brickImage(c.palette, 1), 'built.jpg', 'image/jpeg', 'build_evidence');
      await owner.req('POST', `/api/v1/releases/${rel.id}/physical-evidence`, { assetId: photo, notes: '실물 조립 완료 사진' });
      await mod.req('PATCH', `/api/v1/admin/releases/${rel.id}/readiness/physical_build`, { state: 'evidenced', notes: '사진과 설명서 대조 완료' });
    }
    buildable++;
  }

  // Smart Parts (S3). Seller data below is fictional test data, flagged is_demo and labelled in the UI.
  const admin = s.lefa_admin;
  await admin.req('POST', '/api/v1/admin/part-identifiers/import', {
    apply: true,
    csv: 'part_id,namespace,external_code,confidence,source\n' + ['3001', '3003', '3004', '3010']
      .map((id) => `${id},bricklink,${id},exact,개발 시드 (수기 대조)`).join('\n'),
  });
  const combos = new Map<string, { part: string; color: number }>();
  for (const c of CREATIONS) for (const l of c.build?.layers ?? []) combos.set(`${l.part}|${l.color}`, { part: l.part.replace('.dat', ''), color: l.color });
  const PRICE: Record<string, number> = { '3001': 180, '3003': 120, '3004': 90, '3010': 150 };
  const sellerA = await admin.req('POST', '/api/v1/admin/part-sellers', {
    name: '데모 부품상점 A', country: 'KR', shipsTo: ['KR'], currency: 'KRW', minOrderMinor: 10000,
    shippingState: 'estimated', shippingMinor: 3000, dataSource: '개발용 가상 데이터 — 실제 판매처 아님', isDemo: true,
  });
  await admin.req('POST', '/api/v1/admin/part-offers/import', {
    sellerId: sellerA.id, apply: true, ttlHours: 24 * 7,
    // White 1x4 bricks (3010/15) are deliberately missing to show an unpriced line.
    csv: 'part_id,color_id,condition,unit_price,price_state,stock\n' + [...combos.values()].filter((c) => !(c.part === '3010' && c.color === 15))
      .map((c) => `${c.part},${c.color},new,${PRICE[c.part]},estimated,200`).join('\n'),
  });
  const sellerB = await admin.req('POST', '/api/v1/admin/part-sellers', {
    name: '데모 브릭마켓 B', country: 'KR', shipsTo: ['KR'], currency: 'KRW', shippingState: 'unknown',
    dataSource: '개발용 가상 데이터 — 실제 판매처 아님', isDemo: true,
  });
  await admin.req('POST', '/api/v1/admin/part-offers/import', {
    sellerId: sellerB.id, apply: true, ttlHours: 24 * 7,
    csv: 'part_id,color_id,condition,unit_price,price_state,stock\n' + [...combos.values()].filter((c) => c.part === '3001')
      .map((c) => `${c.part},${c.color},used,${PRICE[c.part]! - 60},estimated,3`).join('\n'),
  });
  const box = await s.newbie.req('POST', '/api/v1/collections', { name: '어릴 때 쓰던 상자' });
  await s.newbie.req('POST', `/api/v1/collections/${box.id}/import`, {
    apply: true, csv: 'part_id,color_id,quantity,condition\n3001,0,2,used\n3001,4,1,used\n3003,15,4,used\n3004,0,1,damaged\n',
  });
  const tugRelease = (await s.newbie.req('GET', `/api/v1/creations/harbor-tugboat`)).build.releaseId;
  const plan = await s.newbie.req('POST', '/api/v1/procurement-plans', { releaseId: tugRelease, preferences: { owned: 'collections' } });

  // Build Experience (S4): newbie is mid-build on the tugboat, bob finished the cabin.
  const build = (await s.newbie.req('POST', '/api/v1/build-sessions', { releaseId: tugRelease, planId: plan.plan.id })).session;
  await s.newbie.req('PATCH', `/api/v1/build-sessions/${build.id}/progress`, { revision: 0, page: 3, check: ['p1', 'p2'] });
  await s.newbie.req('POST', `/api/v1/build-sessions/${build.id}/notes`, { page: 2, kind: 'bookmark' });
  await s.newbie.req('POST', `/api/v1/build-sessions/${build.id}/notes`, { page: 3, content: '검정 2x4 세 개를 먼저 깔고 시작' });
  const solved = await s.newbie.req('POST', `/api/v1/build-sessions/${build.id}/issues`, {
    page: 3, category: 'hard_to_read', visibility: 'public', description: '2단계 그림에서 흰 2x2가 어느 칸에 들어가는지 잘 안 보여요.',
  });
  await s.alice.req('PATCH', `/api/v1/build-issues/${solved.id}`, { status: 'resolved', response: '왼쪽에서 두 번째 칸이에요. 다음 버전에서 각도를 바꿔 둘게요.' });
  const stuck = await s.newbie.req('POST', `/api/v1/build-sessions/${build.id}/issues`, {
    page: 4, category: 'missing_part', blocking: true, description: '부품표에는 1x2 검정이 1개인데 그림에는 2개가 보여요.',
  });
  await s.newbie.req('POST', `/api/v1/build-issues/${stuck.id}/escalate`, { note: '조립이 멈춰서 확인 부탁드려요.' });
  await s.alice.req('PUT', `/api/v1/creations/${created['harbor-tugboat']!.id}/faqs`, { items: [
    { question: '조타실 지붕이 자꾸 빠져요.', answer: '4단계에서 2x2 흰 브릭을 끝까지 눌러 주세요. 살짝 비틀면 더 단단해져요.' },
    { question: '미니피겨가 포함되나요?', answer: '설명서와 부품표에는 미니피겨가 들어 있지 않아요. 가진 피겨를 태워 주세요.' },
  ] });
  const cabin = (await s.bob.req('GET', '/api/v1/creations/forest-cabin')).build.releaseId;
  const done = (await s.bob.req('POST', '/api/v1/build-sessions', { releaseId: cabin })).session;
  await s.bob.req('PATCH', `/api/v1/build-sessions/${done.id}/progress`, { revision: 0, page: 5, check: ['p1', 'p2', 'p3', 'p4', 'p5'] });
  await s.bob.req('POST', `/api/v1/build-sessions/${done.id}/complete`, {});
  const shot = await s.bob.upload(await brickImage([70, 2, 15], 1), 'cabin-built.jpg', 'image/jpeg', 'build_review');
  await s.bob.req('POST', `/api/v1/build-sessions/${done.id}/review`, {
    accuracy: 5, difficulty: 2, buildMinutes: 40, mediaAssetId: shot, comment: '설명서가 깔끔해서 한 번에 끝냈어요. 굴뚝 부분이 특히 귀여워요.',
  });

  // A sandbox purchase: newbie buys the lighthouse instructions (no real money moves).
  const lighthouse = (await s.newbie.req('GET', '/api/v1/creations/lighthouse-hill')).build;
  const checkout = await s.newbie.req('POST', '/api/v1/checkout/sessions', { listingId: lighthouse.listing.id, acknowledgements: { partsNotIncluded: true, digitalContent: true, terms: true } });
  await s.newbie.req('POST', `/api/v1/payments/sandbox/${checkout.order.id}/simulate`, { outcome: 'succeeded' });

  // S6: a demo partner kit for the tugboat (test data only — no real goods, KC review is not real).
  const tugDetail = (await s.alice.req('GET', '/api/v1/creations/harbor-tugboat'));
  const kitRights = await s.alice.req('POST', `/api/v1/rights/${tugDetail.creation.id}`, {
    rightsType: 'original', declaration: '실물 키트 제작·판매를 허락합니다 (시드).',
    scope: { photo_display: true, model_publish: true, instructions_distribution: true, paid_sale: false, physical_kit: true },
  });
  await s.alice.req('PATCH', `/api/v1/rights/record/${kitRights.id}`, { reviewState: 'submitted' });
  await mod.req('PATCH', `/api/v1/admin/reviews/rights/${kitRights.id}`, { reviewState: 'approved', note: '실물 키트 범위 확인 (시드)' });
  await s.alice.req('POST', `/api/v1/creations/${tugDetail.creation.id}/license-grants`, { scopes: ['physical_kit_sales'], territory: 'KR', agreementVersion: LICENSE_VERSION, agree: true });
  const partner = await admin.req('POST', '/api/v1/admin/kit-partners', {
    legalName: '데모키트(테스트)', displayName: '데모 키트 파트너', contractRef: 'DEMO-CONTRACT (테스트)', sellerOfRecord: 'partner',
    fulfillmentScope: 'partner_packs_and_ships', supportScope: 'partner', supportContact: 'support@demo-kit.invalid', isDemo: true,
  });
  const tugBom = (await admin.req('GET', `/api/v1/releases/${tugDetail.build.releaseId}/bom`)).rows as Array<{ partId: string; colorId: number; quantity: number }>;
  const snap = await admin.req('POST', '/api/v1/admin/kit-snapshots', {
    releaseId: tugDetail.build.releaseId,
    lines: tugBom.map((r) => ({ partId: r.partId, colorId: r.colorId, qty: r.quantity, bagNo: r.partId === '3001' ? 1 : 2 })),
    bags: [{ bagNo: 1, label: '선체', firstPage: 1, lastPage: 3 }, { bagNo: 2, label: '조타실', firstPage: 4, lastPage: 5 }],
  });
  await admin.req('POST', `/api/v1/admin/kit-snapshots/${snap.id}/lock`, {});
  const kit = await admin.req('POST', '/api/v1/admin/kit-skus', {
    skuCode: 'DEMO-TUGBOAT-KIT', snapshotId: snap.id, partnerId: partner.id, title: '항구 예인선 완성 키트 (테스트)', contents: 'full_kit', partsOrigin: 'genuine_lego',
    priceMinor: 29000, shippingMinor: 3000, ageLabel: '14세 이상', warnings: ['작은 부품이 있어 3세 미만 어린이가 삼킬 위험이 있어요.'],
    returnPolicy: '미개봉 상품은 받은 날부터 7일 안에 반품할 수 있어요. 누락·파손 부품은 재발송해 드려요.', royaltyBps: 1000, pilotLimit: 20, isDemo: true,
  });
  await admin.req('PATCH', `/api/v1/admin/kit-skus/${kit.id}`, { safety: { state: 'kc_certified', ref: 'TEST-ONLY — 실제 인증 아님' } });
  const lot = await admin.req('POST', `/api/v1/admin/kit-skus/${kit.id}/lots`, { lotNo: 'L-DEMO-01', packedBy: '데모 포장 라인', packedQty: 20 });
  await admin.req('POST', `/api/v1/admin/kit-lots/${lot.id}/qc`, { sampleSize: 1, counted: [{ bagNo: 1, counted: 5 }, { bagNo: 2, counted: 3 }] });
  await admin.req('PATCH', `/api/v1/admin/kit-skus/${kit.id}`, { status: 'pilot', note: '시범 판매 (테스트 데이터)' });
  const kitOrder = await s.bob.req('POST', '/api/v1/kits/DEMO-TUGBOAT-KIT/checkout', {
    shipTo: { name: '밥', phone: '010-0000-0000', postcode: '00000', address1: '테스트시 테스트로 1', address2: '' },
    acknowledgements: { contents: true, safety: true, returns: true },
  });
  await s.bob.req('POST', `/api/v1/payments/sandbox/${kitOrder.order.id}/simulate`, { outcome: 'succeeded' });
  const shipment = (await s.bob.req('GET', `/api/v1/orders/${kitOrder.order.id}/kit`)).shipments[0];
  await admin.req('PATCH', `/api/v1/admin/kit-shipments/${shipment.id}`, { state: 'packed' });
  await admin.req('PATCH', `/api/v1/admin/kit-shipments/${shipment.id}`, { state: 'shipped', carrier: '테스트택배', trackingNo: 'TEST-0001' });
  await admin.req('PATCH', `/api/v1/admin/kit-shipments/${shipment.id}`, { state: 'delivered' });
  await s.bob.req('POST', `/api/v1/orders/${kitOrder.order.id}/kit-support`, {
    issueType: 'missing_part', parts: [{ partId: '3004', colorId: 0, qty: 1, bagNo: 2 }], description: '2번 봉투에 검정 1x2 브릭이 없어요.',
  });

  // Community activity.
  await s.newbie.req('POST', '/api/v1/creators/alice/follow', {});
  await s.newbie.req('POST', '/api/v1/creators/bob/follow', {});
  await s.bob.req('POST', '/api/v1/creators/alice/follow', {});
  const tug = created['harbor-tugboat']!;
  await s.newbie.req('POST', `/api/v1/creations/${tug.id}/likes`, {});
  await s.bob.req('POST', `/api/v1/creations/${tug.id}/likes`, {});
  await s.newbie.req('POST', '/api/v1/me/saved', { creationId: tug.id });
  const q = await s.newbie.req('POST', `/api/v1/creations/${tug.id}/comments`, { body: '처음 만들어 보려는데 난이도가 어느 정도인가요?' });
  await s.alice.req('POST', `/api/v1/creations/${tug.id}/comments`, { body: '부품 수가 적어서 처음 만드시기에 좋아요. 설명서 1단계부터 천천히 따라오세요!', parentId: q.id });
  await s.bob.req('POST', `/api/v1/creations/${created['corner-bakery']!.id}/comments`, { body: '창문 프레임 처리 멋지네요.' });

  // Curation: featured + one Magazine Lite article.
  for (const slug of ['harbor-tugboat', 'scout-mech-mk2']) await mod.req('PATCH', `/api/v1/admin/creations/${created[slug]!.id}/feature`, { featured: true });
  const art = await mod.req('POST', '/api/v1/admin/editorial', {
    slug: 'first-builds-autumn', title: '처음 만들어 보기 좋은 가을 MOC 3선',
    summary: '부품 수가 적고 설명서가 준비된 작품을 골랐습니다.',
    body: '## 이번 주의 추천\n\n처음 MOC를 만들어 보는 분께 **설명서와 부품표가 준비된** 작품을 소개합니다.\n\n- 항구 예인선: 부품 수가 적어 하루 만에 완성\n- 숲속 오두막: 갈색 계열 부품 활용\n- 사막 탐사 로버: 바퀴 없이도 형태가 살아나는 구조',
    heroAssetId: tug.mediaAsset,
    creations: ['harbor-tugboat', 'forest-cabin', 'desert-rover'].map((slug) => ({ creationId: created[slug]!.id, note: '설명서·부품표 제공' })),
  });
  await mod.req('PATCH', `/api/v1/admin/editorial/${art.id}`, { state: 'published' });

  // Litor (S7): alice connects Litor and sends forest-cabin v1.1 with a step graph (one step per layer,
  // matching the model's STEPs). It arrives as a private draft; she adds the PDF and submits; it's published.
  const conn = await s.alice.req('POST', '/api/v1/integrations/litor/connect', { deviceLabel: '작업실 맥북 (시드)', grants: ['publish_drafts'], agree: true });
  const litor = new Session(app, '', conn.token);
  const cabinDef = CREATIONS.find((c) => c.slug === 'forest-cabin')!;
  const cabinModel = Buffer.from(makeLdrModel({ name: cabinDef.title.replace(/[^\x20-\x7e]/g, '') || cabinDef.slug, layers: cabinDef.build!.layers }));
  const cabinHash = createHash('sha256').update(cabinModel).digest('hex');
  const bomTotals = new Map<string, number>();
  for (const l of cabinDef.build!.layers) bomTotals.set(`${l.part}|${l.color}`, (bomTotals.get(`${l.part}|${l.color}`) ?? 0) + l.positions.length);
  const STEP_NAMES = ['바닥 통나무', '두 번째 단', '창틀과 지붕 받침', '굴뚝'];
  let inst = 0;
  const stepGraph = {
    schema_version: '1.0', model_hash: cabinHash,
    steps: cabinDef.build!.layers.map((_, i) => ({ id: 100 + i, name: STEP_NAMES[i] ?? '', note: i === 0 ? '갈색 2×4 브릭 두 개를 나란히 놓아요.' : '' })),
    instances: cabinDef.build!.layers.flatMap((l, i) => l.positions.map(() => ({ id: ++inst, part: l.part, color: l.color, step: 100 + i }))),
  };
  const jsonFile = (v: unknown) => Buffer.from(JSON.stringify(v));
  const sendCabin = async (bom: unknown) => litor.req('POST', '/api/v1/integrations/litor/publish-jobs', {
    schema_version: '1.0', creation_id: created['forest-cabin']!.id, local_project_ref: 'forest-cabinDef.litor', model_hash: cabinHash,
    changelog: 'Litor에서 단계 데이터를 붙여 3D로 따라 만들 수 있게 했어요.',
    manifest: {
      model_asset: await litor.upload(cabinModel, 'forest-cabinDef.ldr', 'application/x-ldraw', 'model'),
      bom_asset: await litor.upload(jsonFile(bom), 'bom.json', 'application/vnd.lefa+json', 'litor_bom'),
      step_graph_asset: await litor.upload(jsonFile(stepGraph), 'steps.json', 'application/vnd.lefa+json', 'step_graph'),
      revision_delta_asset: await litor.upload(jsonFile([
        { revision: 1, note: '바닥과 벽을 쌓음', stats: { added: 5 } },
        { revision: 2, note: '굴뚝 위치를 옮기고 색을 바꿈', stats: { added: 1, moved: 1, painted: 1 } },
      ]), 'history.json', 'application/vnd.lefa+json', 'revision_delta'),
    },
  }).catch((e: Error) => ({ failed: e.message }));
  // A first attempt with a stale BOM is refused (shows up as "받지 못함" in Studio → Litor 초안).
  await sendCabin([{ part: '3001.dat', color: 70, quantity: 2 }]);
  const cabinJob = (await sendCabin([...bomTotals].map(([k, quantity]) => ({ part: k.split('|')[0], color: Number(k.split('|')[1]), quantity })))).job;
  const cabinPdf = await s.alice.upload(instructionsPdf(cabinDef.slug, cabinDef.build!), `${cabinDef.slug}-instructions.pdf`, 'application/pdf', 'instructions');
  await s.alice.req('POST', `/api/v1/releases/${cabinJob.releaseId}/assets`, { assetId: cabinPdf, kind: 'instructions' });
  await s.alice.req('POST', `/api/v1/releases/${cabinJob.releaseId}/submit-review`, {});
  await mod.req('PATCH', `/api/v1/admin/reviews/releases/${cabinJob.releaseId}`, { status: 'published', note: '단계 데이터·설명서 확인 (시드)' });

  // Ops queue: one pending rights review + one open copyright report.
  const pending = await s.bob.req('POST', `/api/v1/rights/${created['reading-nook']!.id}`, {
    rightsType: 'third_party_ip', ipHolder: '가구 브랜드 (예시)', declaration: '실제 가구 디자인을 참고했습니다. 허락 범위를 확인 중입니다.',
    scope: { photo_display: true, model_publish: false, instructions_distribution: true, paid_sale: false, physical_kit: false },
  });
  await s.bob.req('PATCH', `/api/v1/rights/record/${pending.id}`, { reviewState: 'submitted' });
  await s.newbie.req('POST', '/api/v1/reports', {
    objectType: 'creation', objectId: created['scout-mech-mk2']!.id, reason: 'copyright',
    details: '제가 2024년에 공개한 메카 디자인과 매우 유사합니다. 원본 링크를 첨부합니다.',
  });

  await app.close();
  log(`seeded ${USERS.length} users (password: ${SEED_PASSWORD}), ${CREATIONS.length} public creations (${buildable} buildable), ${DRAFTS.length} drafts, 1 article`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.env.LEFA_QUIET = '1';
  await seed();
}

// Media Lab v2 공개 화면 (MLP01 ~ 03 · IA-01 ~ 03, lefa_test DB): MEDIA_LAB_V2 스위치, 로그인 없이 열린다, 없는 템플릿은 404,
// 켜져 있을 때만 sitemap에 소개 · 템플릿 목록 · 템플릿 상세가 들어간다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('media lab v2 public pages', () => {
  let app: typeof import('../src/server')['default']; let wire: typeof import('../src/wire');
  let tpl: typeof import('../src/lib/media-templates-public');
  let cookie = '';
  const web = (path: string, init: RequestInit & { as?: string } = {}) => {
    const h = new Headers(init.headers); if (init.as) h.set('cookie', `lefa_session=${init.as}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers: h });
  };
  const load = async (name: string, path: string, params: Record<string, string> = {}, as?: string) => {
    const r = await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path })}`, { as });
    return { status: r.status, body: wire.decode<{ data?: any; notFound?: boolean }>(await r.text()) }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const sitemap = async () => (await web('/sitemap.xml', { headers: { 'x-forwarded-host': 'lefa.example', 'x-forwarded-proto': 'https' } })).text();

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-mlp-'));
    app = (await import('../src/server')).default; wire = await import('../src/wire'); tpl = await import('../src/lib/media-templates-public');
    const t = await import('@lefa/db'); const { db } = await import('../src/lib/db');
    const [u] = await db.insert(t.users).values({ email: `mlp${Date.now()}@t.local`, passwordHash: 'x' }).returning();
    cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('the switch is off unless MEDIA_LAB_V2=1, and the root data says so', async () => {
    const { mediaV2On } = await import('../src/lib/media-v2');
    vi.stubEnv('MEDIA_LAB_V2', ''); expect(mediaV2On()).toBe(false);
    expect((await load('root', '/')).body.data.mediaV2).toBe(false);
    vi.stubEnv('MEDIA_LAB_V2', '0'); expect(mediaV2On()).toBe(false);
    vi.stubEnv('MEDIA_LAB_V2', '1'); expect(mediaV2On()).toBe(true);
    expect((await load('root', '/')).body.data.mediaV2).toBe(true);
  });

  it('the templates (after template merge A · B) and the two director recipes have the agreed slugs, purposes and scene lengths', () => {
    expect(tpl.MEDIA_TEMPLATES.map((x) => x.slug)).toEqual(['cinematic-assembly', 'exploded-assembly', 'dynamic-assembly', 'cinematic-reveal', 'hero-reveal', 'assembly-preview']); // Cinematic Assembly가 첫 자리 (옛 Instructions Promo를 대신한다), 이어서 Exploded · Dynamic Assembly
    expect(tpl.MEDIA_TEMPLATES.map((x) => x.purpose)).toEqual(['build', 'build', 'build', 'showcase', 'showcase', 'build']);
    expect(tpl.MEDIA_TEMPLATE_PURPOSES).toEqual(['showcase', 'build']); // 'technical' · 'instructions' 템플릿이 없어 거르는 칩에서 뺐다
    for (const x of tpl.MEDIA_TEMPLATES) {
      expect(x.scenes.reduce((n, s) => n + s.seconds, 0)).toBe(x.durationS);
      expect(x.aspects.length).toBeGreaterThan(0);
      expect(x.needs.some((n) => !n.optional)).toBe(true);
    }
  });

  // 이 파일은 개발 .env(MEDIA_TEMPLATES_V3=1)에 기대지 않는다 — 두 스위치를 매번 명시한다 (V3 켬 · 끔 양쪽을 다 본다)
  const flags = (v2: '' | '1', v3: '' | '1') => { vi.stubEnv('MEDIA_LAB_V2', v2); vi.stubEnv('MEDIA_TEMPLATES_V3', v3); };

  it.each([['', ''], ['', '1']] as const)('MEDIA_LAB_V2=%j MEDIA_TEMPLATES_V3=%j: the old intro, no template pages, nothing new in the sitemap (V3 means nothing without V2)', async (v2, v3) => {
    flags(v2, v3);
    const intro = await load('tools-media', '/tools/media');
    expect(intro.status).toBe(200);
    expect(intro.body.data.v2).toBeNull();
    expect(intro.body.data.limits).toEqual({ videos: expect.any(Number), images: expect.any(Number) });
    // 로더는 { notFound: true }로 답하고, 웹이 404 화면으로 바꾼다 (apps/web/src/lib/api.ts)
    expect((await load('tools-media-templates', '/tools/media/templates')).body).toEqual({ notFound: true });
    expect((await load('tools-media-template', '/tools/media/templates/cinematic-reveal', { slug: 'cinematic-reveal' })).body).toEqual({ notFound: true });
    const xml = await sitemap();
    expect(xml).toContain('<loc>https://lefa.example/explore</loc>');
    expect(xml).not.toContain('/tools/media');
  });

  it('the public list follows MEDIA_TEMPLATES_V3: off = the four before the overhaul, on = the new ones are added after them', () => {
    flags('1', '');
    expect(tpl.publicTemplates().map((x) => x.slug)).toEqual(tpl.MEDIA_TEMPLATES.map((x) => x.slug));
    flags('1', '1');
    const on = tpl.publicTemplates().map((x) => x.slug);
    expect(on.slice(0, tpl.MEDIA_TEMPLATES.length)).toEqual(tpl.MEDIA_TEMPLATES.map((x) => x.slug));
    expect(on.length).toBeGreaterThan(tpl.MEDIA_TEMPLATES.length);
    expect(new Set(on).size).toBe(on.length);
  });

  describe.each([['off', ''], ['on', '1']] as const)('MEDIA_LAB_V2=1 MEDIA_TEMPLATES_V3 %s', (_name, v3) => {
    // 그때의 공개 목록 (V3가 꺼져 있으면 개편 전 4종, 켜져 있으면 새 템플릿까지) — 목록은 플래그로만 정해진다
    const shown = () => tpl.publicTemplates({ v3: v3 === '1' });

    it('intro, list and detail open signed out and signed in; an unknown slug is not found', async () => {
      flags('1', v3);
      for (const as of [undefined, cookie]) {
        const intro = await load('tools-media', '/tools/media', {}, as);
        expect(intro.status).toBe(200);
        expect(intro.body.data.v2.templates.map((x: { slug: string }) => x.slug)).toEqual(shown().map((x) => x.slug));
        const list = await load('tools-media-templates', '/tools/media/templates', {}, as);
        expect(list.status).toBe(200);
        expect(list.body.data.templates).toHaveLength(shown().length);
        for (const x of shown()) {
          const d = await load('tools-media-template', `/tools/media/templates/${x.slug}`, { slug: x.slug }, as);
          expect(d.status).toBe(200);
          expect(d.body.data.template).toMatchObject({ slug: x.slug, name: x.name, purpose: x.purpose, durationS: x.durationS });
          expect(d.body.data.template.scenes).toHaveLength(x.scenes.length);
        }
      }
      for (const slug of ['nope', 'Cinematic-Reveal', '../tools-media', 'constructor', '__proto__', 'cinematic-reveal-v1']) {
        const r = await load('tools-media-template', `/tools/media/templates/${slug}`, { slug });
        expect(r.body, slug).toEqual({ notFound: true });
      }
      // 지운 템플릿의 옛 주소는 옮겨 간 쇼케이스로 (템플릿 통합 A)
      for (const slug of ['satisfying-build', 'technical-showcase-light']) {
        const r = await load('tools-media-template', `/tools/media/templates/${slug}`, { slug });
        expect(r.body, slug).toEqual({ redirect: '/tools/media/templates/cinematic-reveal', status: 301 }); // 영영 옮겨 갔다
      }
    });

    it('a template that only exists with V3 is a 404 when V3 is off and opens when it is on', async () => {
      flags('1', v3);
      const onlyV3 = tpl.publicTemplates({ v3: true }).map((x) => x.slug).filter((x) => !tpl.MEDIA_TEMPLATES.some((o) => o.slug === x));
      expect(onlyV3.length).toBeGreaterThan(0);
      for (const slug of onlyV3) {
        const r = await load('tools-media-template', `/tools/media/templates/${slug}`, { slug });
        if (v3 === '1') expect(r.status, slug).toBe(200); else expect(r.body, slug).toEqual({ notFound: true });
      }
    });

    it('the sitemap lists the intro, the template list and every template that is shown', async () => {
      flags('1', v3);
      const xml = await sitemap();
      for (const p of ['/tools/media', '/tools/media/templates', ...shown().map((x) => `/tools/media/templates/${x.slug}`)]) expect(xml).toContain(`<loc>https://lefa.example${p}</loc>`);
      for (const x of tpl.publicTemplates({ v3: true })) if (!shown().some((y) => y.slug === x.slug)) expect(xml, x.slug).not.toContain(`/tools/media/templates/${x.slug}</loc>`);
      expect(xml).not.toContain('/tools/media/try');
      expect(xml).not.toContain('/for-creators');
    });
  });
});

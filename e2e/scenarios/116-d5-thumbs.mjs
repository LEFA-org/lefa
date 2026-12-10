// 편집기 D5 썸네일 엔진 (web lib/media/thumbs — 브라우저에서만 확인할 수 있다): 시드의 공개 3D 샘플 두 개(Gingerbread House · Sample Car = LDraw car.ldr, E2E Car와 같은 파일)로
// 템플릿 8개의 카드 그림(제목 프레임 · 320 × 180)을 미리보기 · 내보내기와 같은 그리기로 그린다 → 16장 모두 ready, 빈 그림이 아니다,
// 같은 키는 다시 그리지 않는다(같은 URL · 바로), 장면 띠 그림(160 × 90 — 같은 모델 뷰어), 모델마다 WebGL 컨텍스트 하나 · releaseThumbModels가 닫는다, 서버로 아무것도 보내지 않는다(GET 말고는 없음).
// 모아 본 그림(contact sheet)은 E2E_ARTIFACTS/116-thumbs.png (E2E_THUMBS_SHEET가 있으면 거기에도), 시간은 116-thumbs.json
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export default {
  name: 'Media Lab editor D5 thumbnails: all eight templates drawn from the user’s model at the title frame, cached, two at a time, no uploads',
  tags: ['media', 'd5'],
  async run({ p, base, expect, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-Atc', q]).toString().trim();
    const rev = (title) => sql(`select rv.id from revisions rv join projects pr on pr.id = rv.project_id where pr.title = '${title}' and rv.status = 'ready' order by rv.number desc limit 1`);
    const models = [{ name: 'Gingerbread House', revisionId: rev('Gingerbread House'), work: { title: 'Gingerbread House', creator: 'Orion Pobursky', partCount: 1461 } },
      { name: 'Sample Car', revisionId: rev('Sample Car'), work: { title: 'Sample Car', creator: 'Lefa Samples' } }];
    for (const m of models) expect(/^[0-9a-f-]{36}$/.test(m.revisionId), `${m.name} has no ready version in the seed`);
    const sent = [];
    const onRequest = (r) => { if (r.method() !== 'GET' && r.url().startsWith(base)) sent.push(`${r.method()} ${r.url()}`); };
    // WebGL 컨텍스트를 센다: 모델마다 화면 밖 뷰어 하나 (카드 · 장면 띠가 같이 쓴다), releaseThumbModels가 닫는다
    await p.addInitScript(() => {
      const W = (window.__gl = { created: 0, lost: 0 }); const seen = new WeakSet(); const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        const c = get.call(this, type, ...rest);
        if (c && /webgl/.test(String(type)) && !seen.has(c)) { seen.add(c); W.created++; this.addEventListener('webglcontextlost', () => { W.lost++; }); }
        return c;
      };
    });
    await p.goto(`${base}/explore`);
    // 엔진(@api)은 Vite가 /@fs/<저장소>/apps/api/src/…로 준다. 처음 부르면 개발 서버가 의존성을 묶고 화면을 다시 불러올 수 있다 — 그 뒤에 잰다
    const sceneLib = `/@fs${resolve('apps/api/src/lib/media-scene/index.ts')}`;
    for (let i = 0; ; i++) {
      try { await p.evaluate(async (lib) => { await import('/src/lib/media/thumbs.ts'); await import(lib); }, sceneLib); await p.waitForTimeout(2000); await p.evaluate(() => import('/src/lib/media/thumbs.ts')); break; }
      catch (e) { if (i >= 4) throw e; await p.waitForLoadState('load'); }
    }
    p.on('request', onRequest);
    // 개발 서버가 처음 보는 의존성(three 등)을 묶으면 화면을 다시 불러온다 — 그러면 처음부터 다시 (최대 세 번)
    const measure = () => p.evaluate(async ({ models, sceneLib }) => {
      const T = await import('/src/lib/media/thumbs.ts');
      const slugs = ['cinematic-reveal', 'satisfying-build', 'instructions-promo-light', 'technical-showcase-light', 'hero-reveal', 'detail-shorts', 'gallery-walk', 'assembly-preview'];
      const res = { models: [], again: null, scene: null, stats: [] }; const g0 = { ...window.__gl };
      const pics = [];
      for (const m of models) {
        const t0 = performance.now(); const one = [];
        await Promise.all(slugs.map(async (slug) => {
          const o = { slug, model: { revisionId: m.revisionId }, aspect: '16:9', work: m.work };
          const url = await T.renderTemplateThumb(o);
          one.push({ slug, ms: Math.round(performance.now() - t0), state: T.thumbState(T.templateThumbKey(o)) });
          pics.push({ model: m.name, slug, url });
        }));
        res.models.push({ name: m.name, totalMs: Math.round(performance.now() - t0), thumbs: one });
      }
      // 글자까지 그린 제목 프레임 두 장 (카드는 기본으로 글자 없이)
      for (const slug of ['cinematic-reveal', 'hero-reveal']) {
        const url = await T.renderTemplateThumb({ slug, model: { revisionId: models[0].revisionId }, aspect: '16:9', work: models[0].work, text: true });
        pics.push({ model: `${models[0].name} + text`, slug, url });
      }
      // 같은 키 → 같은 URL, 바로
      const a0 = performance.now();
      const again = await T.renderTemplateThumb({ slug: 'hero-reveal', model: { revisionId: models[0].revisionId }, aspect: '16:9', work: models[0].work });
      res.again = { same: pics.some((x) => x.url === again), ms: Math.round(performance.now() - a0) };
      // 장면 띠: Gingerbread로 만든 Cinematic Reveal의 둘째 장면 (프로젝트 스냅샷 그대로)
      const M = await import(sceneLib);
      const snap = M.buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', hasModel: true, modelAssetId: 'model', title: 'Gingerbread House', creator: 'Orion Pobursky', hasBuildSteps: true }).snapshot;
      const sc = M.sortedScenes(snap.scenes)[1];
      const s0 = performance.now();
      const sceneUrl = await T.renderSceneThumb(snap, sc.id, undefined, { assets: [{ id: 'model', kind: 'model', url: null, revisionId: models[0].revisionId }], text: true });
      res.scene = { ms: Math.round(performance.now() - s0), state: T.thumbState(T.sceneThumbKey(snap, sc.id, T.thumbSize('16:9', 90), true)) };
      pics.push({ model: 'scene', slug: sc.name, url: sceneUrl });
      // 뷰어: 모델 둘 → 컨텍스트 둘 (장면 띠 그림도 Gingerbread 뷰어를 같이 쓴다). 닫으면 둘 다 잃는다
      const d = () => ({ created: window.__gl.created - g0.created, lost: window.__gl.lost - g0.lost });
      const gl0 = d(); await T.releaseThumbModels(); await new Promise((r) => setTimeout(r, 300)); res.gl = { before: gl0, after: d() }; // webglcontextlost는 다음 차례에 온다
      // 빈 그림이 아닌지 (밝기 폭)
      const img = async (url) => { const i = new Image(); i.src = url; await i.decode(); return i; };
      for (const x of pics) {
        const i = await img(x.url); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data; let min = 765, max = 0;
        for (let k = 0; k < d.length; k += 16) { const v = d[k] + d[k + 1] + d[k + 2]; if (v < min) min = v; if (v > max) max = v; }
        res.stats.push({ model: x.model, slug: x.slug, w: i.width, h: i.height, range: max - min });
      }
      // 모아 보기: 모델마다 한 줄(템플릿 8개) + 장면 띠 그림
      const W = 320, H = 180, pad = 8, top = 24;
      const sheet = document.createElement('canvas'); sheet.width = pad + 4 * (W + pad); sheet.height = pad + (models.length * 2 + 1) * (H + top + pad);
      const g = sheet.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, sheet.width, sheet.height); g.font = '13px sans-serif'; g.fillStyle = '#ddd';
      let n = 0;
      for (const x of pics) {
        const i = await img(x.url); const X = pad + (n % 4) * (W + pad), Y = pad + Math.floor(n / 4) * (H + top + pad);
        g.fillText(`${x.model} · ${x.slug}`, X, Y + 14); g.drawImage(i, X, Y + top - 4, i.width, i.height); n++;
      }
      res.sheet = sheet.toDataURL('image/png');
      return res;
    }, { models, sceneLib });
    let out = null;
    for (let i = 0; !out; i++) {
      try { out = await measure(); } catch (e) { if (i >= 2 || !/Execution context was destroyed/.test(String(e))) throw e; await p.waitForLoadState('load'); await p.waitForTimeout(2000); }
    }
    p.off('request', onRequest);
    const png = Buffer.from(out.sheet.split(',')[1], 'base64');
    writeFileSync(`${artifacts}/116-thumbs.png`, png);
    if (process.env.E2E_THUMBS_SHEET) writeFileSync(process.env.E2E_THUMBS_SHEET, png);
    const { sheet: _s, ...timing } = out; void _s;
    writeFileSync(`${artifacts}/116-thumbs.json`, JSON.stringify(timing, null, 2));
    for (const m of out.models) for (const t of m.thumbs) expect(t.state?.state === 'ready', `${m.name} ${t.slug}: ${JSON.stringify(t.state)}`);
    expect(out.scene.state?.state === 'ready', `scene thumbnail: ${JSON.stringify(out.scene.state)}`);
    for (const s of out.stats) {
      const want = s.model === 'scene' ? [160, 90] : [320, 180];
      expect(s.w === want[0] && s.h === want[1], `${s.model} ${s.slug} is ${s.w} × ${s.h}`);
      expect(s.range > 120, `${s.model} ${s.slug} looks blank (range ${s.range})`);
    }
    expect(out.again.same && out.again.ms < 50, `the same thumbnail is drawn again (${out.again.ms} ms)`);
    expect(sent.length === 0, `thumbnails sent something: ${sent.slice(0, 3).join(', ')}`);
    expect(out.gl.before.created === models.length && out.gl.before.lost === 0, `thumbnails opened ${out.gl.before.created} WebGL contexts for ${models.length} models: ${JSON.stringify(out.gl)}`);
    expect(out.gl.after.lost === out.gl.after.created, `releaseThumbModels left WebGL contexts open: ${JSON.stringify(out.gl)}`);
  },
};

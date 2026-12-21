// Media Lab 부드러운 재생 (smooth-motion): 내 작품(E2E Car — 실제 조립 단계 있음)으로 새 프로젝트 → Template 모드에서 Assembly Preview · Cinematic Assembly를 고르고,
// (Instructions Promo는 지웠다 — 그 자리의 Cinematic Assembly는 턴테이블이 아니라 부품을 따라가는 카메라라서 아래 턴테이블 확인은 Assembly Preview만 받고, Cinematic Assembly는 "같은 장면 안에서 카메라가 튀지 않고 조립 → 공개 컷은 같은 방향으로 이어진다"를 본다)
// Assembly Preview는 미리보기가 그리는 카메라(data-camera = evaluate의 위치 · 바라보는 점)로 하나의 턴테이블인지 본다 — 컷(Next scene)마다 앞뒤 프레임의 방위각이 한 프레임 몫(6°/초 ÷ 30 fps = 0.2°)만 돌고,
// 영상 처음부터 끝까지 10프레임마다 같은 각도(2°)를 돌고(서는 곳 · 되돌아가는 곳 없음), 고도는 하나의 완만한 호로 오르내린다 (기본 24° ± 6° — camera-arc, 컷에서 튀지 않는다). 끝나면 프로젝트를 지운다
import { toSource, sourceContinue } from '../lib.mjs';
const RUN = Date.now().toString(36);
const DEG_PER_SECOND = 6; // DIRECTION_CONFIG.turntable.degPerSecond
const BASE_PITCH = 24, ARC_PITCH = 6; // DIRECTION_CONFIG.turntable.elevationDeg · DIRECTION_CONFIG.arc.turntable.elevationDeg
export default {
  name: 'Media Lab smooth motion: Assembly Preview turns as one continuous turntable across every cut; Cinematic Assembly’s camera never jumps inside a scene and the assembly hands over to the reveal in the same direction',
  tags: ['media', 'studio', 'smooth'],
  async run({ p, base, expect }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const modelReady = (page) => page.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });
    const transport = p.locator('.lf-mq-transport');

    // 1. 새 프로젝트 (E2E Car · 9:16 · 20 s) → 편집기 Template 모드
    await p.goto(`${base}/studio/media/new`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    const title = `E2E Car · Smooth ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 30000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('lefa-makeit')) localStorage.removeItem(k); });
    await p.goto(`${project}/edit`); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await preview(p).waitFor(); await modelReady(p);

    /** 미리보기의 카메라 방위각 · 고도 (도) — data-camera = 위치 x,y,z + 바라보는 점 x,y,z (mm, 0.1로 반올림) */
    const pose = async () => {
      const [px, py, pz, tx, ty, tz] = (await preview(p).getAttribute('data-camera')).split(',').map(Number);
      const o = [px - tx, py - ty, pz - tz]; const d = Math.hypot(...o);
      return { yaw: (Math.atan2(o[0], o[2]) * 180) / Math.PI, pitch: (Math.asin(o[1] / d) * 180) / Math.PI };
    };
    const wrap = (a) => { let x = a % 360; if (x > 180) x -= 360; if (x <= -180) x += 360; return x; };
    const seek = async (f) => {
      await p.locator('.lf-mq-transport__scrub').evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, f);
      await p.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), f, { timeout: 10000 });
    };
    const frameNow = async () => Number(await preview(p).getAttribute('data-frame'));

    for (const slug of ['assembly-preview', 'cinematic-assembly']) {
      // 2. 템플릿을 고른다 (Cinematic Assembly는 3D 모델 프로젝트의 기본이라 이미 골라져 있을 수 있다 — 그래도 같은 길로 확인한다)
      await p.getByTestId(`tpl-card-${slug}`).scrollIntoViewIfNeeded();
      await p.getByTestId(`tpl-card-${slug}`).click({ timeout: 15000 });
      await preview(p).and(p.locator(`[data-template="${slug}"]`)).waitFor({ timeout: 60000 });
      await p.waitForFunction(() => !document.querySelector('[data-testid=tpl-pending]'), null, { timeout: 60000 });
      await saved(p);
      const last = Number(await p.locator('.lf-mq-transport__scrub').getAttribute('max'));
      const step = DEG_PER_SECOND / 30; // 프레임당 도 (30 fps)

      if (slug === 'cinematic-assembly') {
        // 3a. 컷: Hook → Assembly → Reveal. 조립의 마지막 구도는 공개 장면과 같은 방위 · 높이에서 끝나도록 만든다 (cinematic-assembly endView) — 컷을 건너도 방향이 거의 그대로다. Hook → Assembly는 다른 구도라 보지 않는다
        await seek(0);
        const cutsA = [];
        for (let k = 0; k < 8; k++) { await transport.getByRole('button', { name: 'Next scene' }).click(); const f = await frameNow(); if (f >= last || cutsA.includes(f)) break; cutsA.push(f); }
        expect(cutsA.length >= 2, `${slug}: expected 2 cuts (Hook | Assembly | Reveal), found ${cutsA.length}`);
        const reveal = cutsA[1];
        await seek(reveal - 1); const before = await pose(); await seek(reveal); const after = await pose();
        // 실제 값(샘플 차 61부품 · cube 178부품, 세 비율 모두): Assembly → Reveal 넘김은 방위 0.0° · 고도 0.0° 차이 — 한도는 그 값에 여유만 (방위 2° · 고도 1°)
        expect(Math.abs(wrap(after.yaw - before.yaw)) < 2 && Math.abs(after.pitch - before.pitch) < 1, `${slug}: the camera jumps across the cut into the reveal (yaw ${wrap(after.yaw - before.yaw).toFixed(1)}°, height ${(after.pitch - before.pitch).toFixed(1)}°)`);
        // 3b. 한 장면 안에서는 카메라가 튀지 않는다: 6프레임마다 방위 30° · 고도 8°보다 크게 바뀌지 않는다. 실제 최대값(구도 사이를 0.9초에 걸쳐 옮겨 가는 Assembly): 샘플 차 방위 22.3° · 고도 4.6°, cube 12.6° · 2.5° (Hook · Reveal은 4° 이하)
        const bounds = [0, cutsA[0], reveal, last + 1]; let worst = { yaw: 0, pitch: 0, at: 0 };
        for (let i = 0; i < bounds.length - 1; i++) {
          let prev = null;
          for (let f = bounds[i]; f < bounds[i + 1]; f += 6) {
            await seek(f); const x = await pose();
            if (prev) { const dy = Math.abs(wrap(x.yaw - prev.yaw)), dp = Math.abs(x.pitch - prev.pitch); if (dy > worst.yaw) worst = { ...worst, yaw: dy, at: f }; if (dp > worst.pitch) worst = { ...worst, pitch: dp }; }
            prev = x;
          }
        }
        expect(worst.yaw < 30 && worst.pitch < 8, `${slug}: the camera jumps inside a scene (up to ${worst.yaw.toFixed(1)}° around, ${worst.pitch.toFixed(1)}° in height per 6 frames, near frame ${worst.at})`);
        continue;
      }

      // 3. 컷마다 (Next scene으로 건너뛴다): 컷 앞 · 뒤 프레임이 한 프레임 몫만 돈다 — 방위각이 되돌아가지 않고 서지도 않는다
      await seek(0);
      const cuts = [];
      for (let k = 0; k < 8; k++) { await transport.getByRole('button', { name: 'Next scene' }).click(); const f = await frameNow(); if (f >= last || cuts.includes(f)) break; cuts.push(f); }
      expect(cuts.length >= 2, `${slug}: only ${cuts.length} cut(s) found`);
      for (const c of cuts) {
        await seek(c - 1); const a = await pose(); await seek(c); const b = await pose();
        const d = wrap(b.yaw - a.yaw);
        expect(d > step * 0.7 && d < step * 1.3, `${slug}: across the cut at frame ${c} the camera turned ${d.toFixed(3)}° (one frame = ${step.toFixed(2)}°)`);
        expect(Math.abs(b.pitch - a.pitch) < 0.5, `${slug}: the camera height changed by ${(b.pitch - a.pitch).toFixed(2)}° at the cut at frame ${c}`);
      }

      // 4. 처음부터 끝까지 10프레임마다: 같은 각도(2°) — 이징으로 서는 곳 · 컷에서 되돌아가는 곳이 없다. 고도는 기본 ± 호 안에서 오르내리고 (실제로 움직인다), 10프레임 사이에는 1°도 안 변한다
      let prev = null; const pitches = []; const turns = [];
      for (let f = 0; f <= last; f += 10) {
        await seek(f); const x = await pose(); pitches.push(x.pitch);
        if (prev) turns.push(wrap(x.yaw - prev.yaw));
        prev = x;
      }
      expect(turns.every((t) => t > step * 10 * 0.85 && t < step * 10 * 1.15), `${slug}: the camera does not turn evenly: ${turns.map((t) => t.toFixed(2)).join(' ')}`);
      expect(Math.min(...pitches) > BASE_PITCH - ARC_PITCH - 1 && Math.max(...pitches) < BASE_PITCH + ARC_PITCH + 1, `${slug}: the camera height leaves the arc: ${Math.min(...pitches).toFixed(1)}° to ${Math.max(...pitches).toFixed(1)}°`);
      expect(Math.max(...pitches) - Math.min(...pitches) > ARC_PITCH, `${slug}: the camera height barely moves: ${Math.min(...pitches).toFixed(1)}° to ${Math.max(...pitches).toFixed(1)}°`);
      expect(pitches.every((x, i) => !i || Math.abs(x - pitches[i - 1]) < 1.5), `${slug}: the camera height jumps: ${pitches.map((x) => x.toFixed(1)).join(' ')}`);
    }

    // 5. 정리
    await p.goto(project); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
  },
};

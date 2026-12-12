// 오픈소스 고지 (/licenses): 화면에 적은 글꼴 표시가 실제로 싣는 패키지와 맞는다 — 패키지를 올리거나 글꼴을 더하고 고지를 잊으면 여기서 걸린다
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FONT_NOTICES, OFL_1_1 } from '../../web/src/lib/open-source-notices';
import { ko } from '../../web/src/i18n/ko';
import { ja } from '../../web/src/i18n/ja';
import { legalNotices as koNotices } from '../../web/src/i18n/ko/legal-notices';
import { legalNotices as jaNotices } from '../../web/src/i18n/ja/legal-notices';

const WEB = resolve(__dirname, '../../web');
const pkgDir = (pkg: string) => resolve(WEB, 'node_modules', pkg);
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>;
const licenseFile = (pkg: string) => readFileSync(resolve(pkgDir(pkg), pkg === 'wanted-sans' ? 'fonts/OFL.txt' : 'LICENSE'), 'utf8');
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

describe('open-source notices (fonts)', () => {
  it('lists every font package the web app depends on, and nothing else', () => {
    const deps = Object.keys((json(resolve(WEB, 'package.json')).dependencies ?? {}) as object).filter((d) => d.startsWith('@fontsource/') || d === 'wanted-sans').sort();
    expect(FONT_NOTICES.map((f) => f.pkg).sort()).toEqual(deps);
  });

  it.each(FONT_NOTICES.map((f) => [f.name, f] as const))('%s: version, license id and copyright line match the installed package', (_n, f) => {
    const pkg = json(resolve(pkgDir(f.pkg), 'package.json'));
    expect(pkg.version, 'version').toBe(f.version);
    expect(pkg.license, 'license').toBe(f.spdx);
    const head = squash(licenseFile(f.pkg).split(/\n\s*\n/)[0]!);
    expect(head.startsWith(f.copyright), `copyright line: ${head.slice(0, 120)}`).toBe(true);
  });

  it('the license text is the OFL 1.1 that every package ships, word for word', () => {
    for (const f of FONT_NOTICES) {
      const file = licenseFile(f.pkg);
      expect(squash(file.slice(file.indexOf('SIL OPEN FONT LICENSE Version 1.1'))), f.pkg).toBe(squash(OFL_1_1));
    }
    expect(OFL_1_1.startsWith('SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007')).toBe(true);
    expect(OFL_1_1.endsWith('OTHER DEALINGS IN THE FONT SOFTWARE.')).toBe(true);
  });

  it('ko and ja carry every new sentence, and none of them changes what another screen already says', () => {
    expect(Object.keys(jaNotices).sort()).toEqual(Object.keys(koNotices).sort());
    for (const [lang, full, own] of [['ko', ko, koNotices], ['ja', ja, jaNotices]] as const) {
      for (const [k, v] of Object.entries(own)) {
        expect(v, `${lang}: "${k}" is empty`).not.toBe('');
        expect(full[k], `${lang}: "${k}" is overridden by a later catalog`).toBe(v);
      }
    }
    // 영어 문장이 키라 같은 키가 다른 화면에 이미 있으면 값이 같아야 한다 ("License"는 작품 화면과 같은 말)
    expect(koNotices.License).toBe('라이선스');
  });
});

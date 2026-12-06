// Litor 화면은 LITOR_UI_ENABLED가 꺼져 있으면 숨는다: Settings › Connections의 Litor 토큰 · 도움말의 "Publishing from Litor" ·
// Studio / 도움말 / 업로드 안내 어디에도 "Litor"라는 말이 없다. 켜져 있으면(E2E 기본) 설정의 Litor 칸과 도움말 항목이 보인다.
// 숨은 모습 확인: E2E_LITOR_UI=0 pnpm e2e:isolated --only 63-litor-hidden
export default {
  name: 'Litor screens are hidden unless the Litor switch is on',
  tags: ['litor', 'account'],
  async run({ p, base, expect }) {
    const on = process.env.E2E_LITOR_UI !== '0';
    const text = async (path) => { await p.goto(`${base}${path}`, { waitUntil: 'networkidle' }); return p.locator('main').innerText(); };
    const settings = await text('/settings/connections');
    expect(settings.includes('Connected accounts') || settings.includes('Instagram'), 'the import accounts are gone from Connections');
    const help = await text('/help');
    expect(help.includes('Which files can I upload?'), 'the help page did not load');
    if (on) {
      expect(settings.includes('Litor'), 'Litor tokens are missing from Connections although the switch is on');
      expect(help.includes('Publishing from Litor'), 'the Litor help is missing although the switch is on');
    } else {
      for (const [where, body] of [['Connections', settings], ['Help', help], ['Studio', await text('/studio')], ['New work', await text('/studio/projects/new?model=1')], ['About', await text('/about')]]) {
        expect(!/litor/i.test(body), `${where} still mentions Litor while the switch is off`);
      }
    }
  },
};

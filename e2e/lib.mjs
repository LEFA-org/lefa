// E2E 공용: 하이드레이션 대기 · 단언 · 버튼 개수 대기
export const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
export const expectCount = async (page, name, n) => { for (let i = 0; i < 40 && (await page.getByRole('button', { name }).count()) !== n; i++) await page.waitForTimeout(250); };

// 화면이 하이드레이션을 마치고(html[data-hydrated]) 브라우저에서 읽는 데이터까지 그린 뒤에 누른다
export const ready = (page) => {
  const settle = async () => { await page.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 }); await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 20000 }); };
  for (const k of ['goto', 'reload']) { const f = page[k].bind(page); page[k] = async (...a) => { const r = await f(...a); await settle(); return r; }; }
  return page;
};

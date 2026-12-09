import { getViewer } from '@api/lib/auth';
import { candidatesFor, catalog, colorInfo, partInfo, toBrickLink } from '@api/lib/parts/catalog';
import { colorChoices } from '@api/lib/parts/colors-list';
import { isCurrency, preferredCurrency } from '@api/lib/parts/estimate';
import { marketSource } from '@api/lib/parts/market';
import { partImage, type ImageCredit } from '@api/lib/parts/part-image-provider';
import { BudgetUsedUp, partPrice, partSellers, type PriceView, type SellersView } from '@api/lib/parts/part-price';
import { myParts, wantedListsOf } from '@api/lib/queries/parts';
import { bom, projectById } from '@api/lib/queries/project';
import { revisionAccess } from '@api/lib/queries/revisions';
import { cookies, headers, notFound } from '@api/request';
import { pickLocale } from '@api/lib/locale';
import { eq } from 'drizzle-orm';
import { profiles } from '@lefa/db';
import { db } from '@api/lib/db';
import type { LoadArgs } from '@api/wire';

/** 배송 가능 장소의 기본값: 프로필의 나라 → 지금 화면 언어의 나라(한국어 KR · 일본어 JP: 쿠키가 없으면 브라우저 언어 · 접속한 나라로 같은 규칙) → 없음(어디든). ?ship=XX로 바꾸고, ?ship=ANY가 "어디든"이다 */
async function defaultShipTo(userId: string): Promise<string | null> {
  const [p] = await db.select({ c: profiles.country }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (p?.c && /^[A-Za-z]{2}$/.test(p.c)) return p.c.toUpperCase();
  const h = await headers();
  const lang = pickLocale((await cookies()).get('lefa_lang')?.value, h.get('accept-language'), h.get('cf-ipcountry'));
  return lang === 'ko' ? 'KR' : lang === 'ja' ? 'JP' : null;
}

// 부품 자세히 보기. ?color=<LDraw 색 번호>로 색을, ?work=<작품>&v=<버전>으로 "이 작품에서"를 붙인다 (작품의 부품 목록에서 줄을 누르면 이 주소로 온다).
// 가격 · 판매자는 로그인한 사람에게만 (BrickLink 호출 한도를 방문자가 쓰지 못하게) — 상태: login · ok · none · off
export async function load({ params, sp }: LoadArgs) {
  const id = params.id!.toLowerCase();
  const [cat, viewer] = await Promise.all([catalog(), getViewer()]);
  const info = partInfo(cat, id);
  if (!info.known) { const c = candidatesFor(cat, id); if (c.length === 1) return { moved: { to: c[0]!, from: id } } as const; notFound(); }
  const bl = toBrickLink(cat, id, 0);
  const blSure = !bl.check?.includes('no BrickLink number');
  const [inv, lists] = viewer ? await Promise.all([myParts(viewer.id), wantedListsOf(viewer.id)]) : [null, []];
  const mine = inv?.rows.filter((r) => r.part === id) ?? [];

  // 이 작품에서 (있으면): 이 부품이 어떤 색으로 몇 개 쓰였나 — 볼 수 있는 부품 목록일 때만
  let work: { id: string; title: string; href: string; colours: { code: number; name: string; rgb: string; count: number }[]; threeD: string | null } | null = null;
  if (sp.work) {
    const p = await projectById(viewer?.id ?? null, sp.work).catch(() => null);
    const sel = p && (sp.v ? p.revisions.find((r) => String(r.number) === sp.v && r.status === 'ready') ?? p.current : p.current);
    const access = p && sel ? await revisionAccess(viewer?.id ?? null, sel.id) : null;
    const parts = sel && access?.canParts ? await bom(sel.id) : null;
    const lines = parts?.lines.filter((l) => l.designation.toLowerCase() === id) ?? [];
    if (p && sel && lines.length) {
      const has3d = !!(sel.status === 'ready' && sel.capabilities?.view3d && access?.canView);
      const base = `/projects/${p.id}`; const v = sp.v ? `&v=${encodeURIComponent(sp.v)}` : '';
      const wanted = Number(sp.color);
      const line = lines.find((l) => l.color.code === wanted) ?? lines[0]!;
      work = { id: p.id, title: p.title, href: `${base}?tab=parts${v}`, colours: lines.map((l) => ({ code: l.color.code, name: l.color.name, rgb: l.color.rgb, count: l.count })), threeD: has3d ? `${base}?tab=3d${v}&part=${line.ids[0]}` : null };
    }
  }
  // 색: 주소의 것 → 작품에서 가장 많이 쓰인 것. 둘 다 없으면 부품 소개만 (그림 · 가격 없음)
  const asked = /^\d+$/.test(sp.color ?? '') ? Number(sp.color) : null;
  const code = asked !== null && (!work || work.colours.some((c) => c.code === asked)) ? asked : work?.colours[0]?.code ?? null;
  let colour: { code: number; name: string; rgb: string; count: number | null; image: string | null; imageCredit: ImageCredit | null; bl: { item: string; color: number | null }; cond: 'N' | 'U'; shipTo: string | null; currency: string | null; price: PriceView | { state: 'login' } | null; sellers: SellersView | { state: 'login' } | null } | null = null;
  if (code !== null) {
    const ci = colorInfo(cat, code); const b = toBrickLink(cat, id, code);
    const cond = sp.cond === 'U' ? 'U' : 'N'; const shipTo = /^[A-Z]{2}$/.test(sp.ship ?? '') ? sp.ship! : sp.ship === 'ANY' || !viewer ? null : await defaultShipTo(viewer.id);
    const source = marketSource(); const blColor = b.color;
    const currency = viewer && source && blColor !== null ? (isCurrency(sp.cur) ? sp.cur : await preferredCurrency(viewer.id)) : null;
    let price: PriceView | { state: 'login' } | null = null; let sellers: SellersView | { state: 'login' } | null = null;
    if (!viewer) { price = { state: 'login' }; sellers = { state: 'login' }; }
    else if (source && blColor !== null && currency && isCurrency(currency)) {
      const [pr, se] = await Promise.all([
        partPrice(source, currency, b.itemId, blColor, cond).catch((): PriceView => ({ state: 'off' })),
        partSellers(source, currency, b.itemId, blColor, cond, shipTo).then((r): SellersView => (r ? { state: 'ok', currency, total: r.total, lots: r.lots } : { state: 'none' })).catch((e): SellersView => (e instanceof BudgetUsedUp ? { state: 'limit' } : { state: 'off' })),
      ]);
      price = pr; sellers = se;
    }
    colour = { code, name: ci.name, rgb: ci.rgb, count: work?.colours.find((c) => c.code === code)?.count ?? null, ...(() => { const im = partImage(b.itemId, blColor); return { image: im?.url ?? null, imageCredit: im?.credit ?? null }; })(), bl: { item: b.itemId, color: blColor }, cond, shipTo, currency, price, sellers };
  }
  return { moved: null, id, name: info.name, bl: { itemId: bl.itemId }, blSure, signedIn: !!viewer, lists: lists.map((l) => ({ id: l.id, name: l.name })), mine, colors: colorChoices(cat), work, colour };
}

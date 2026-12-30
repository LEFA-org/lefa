// 부품 · 가격 장면: 작품 화면의 부품 탭을 그대로 쓴다 (BuildThis · PartsTable). 값은 정적 파일(parts.json · prices.json) — 서버 · BrickLink를 부르지 않는다.
// 둘러보기용 그림이라 부모가 inert로 막는다 (누를 수 없고 읽기 순서에도 없다)
import { Download, Tag as TagIcon } from 'lucide-react';
import { PartsTable } from '@/components/PartsTable';
import { BuildThis } from '@/components/parts/BuildThis';
import { useT } from '@/lib/i18n';
import { Button } from '@/ui';
import type { BomLine } from '@api/lib/queries/project';
import { LANDING, priceExpired, type Prices } from './config';
import type { PartsFile } from './model';

/** api의 bom()과 같은 묶음 · 같은 차례 */
function bomLines(f: PartsFile): BomLine[] {
  const color = new Map(f.colors.map((c) => [c.code, c]));
  const lines = new Map<string, BomLine>();
  for (const i of f.instances) {
    const p = f.parts[i.part]!, c = color.get(i.color)!;
    const key = `${i.part}:${i.color}`;
    const line = lines.get(key) ?? { designation: p.designation, name: p.name, category: p.category ?? '', color: { code: i.color, name: c.name, rgb: c.rgb, alpha: c.alpha ?? null }, count: 0, ids: [] };
    line.count++; line.ids.push(i.id); lines.set(key, line);
  }
  return [...lines.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

type Result = NonNullable<Parameters<typeof BuildThis>[0]['result']>;
type Ready = NonNullable<Parameters<typeof BuildThis>[0]['ready']>;

export default function PartsScene({ parts, prices, now }: { parts: PartsFile; prices: Prices; now: number }) {
  const t = useT();
  const lines = bomLines(parts);
  const pieces = parts.instances.length, kinds = lines.length;
  const steps = new Set(parts.instances.map((i) => i.step)).size;
  const checkPieces = prices.unknownPieces;
  const expired = priceExpired(prices.asOf, now);
  const images = Object.fromEntries(lines.map((l) => [`${l.designation.toLowerCase()}:${l.color.code}`, LANDING.partImage(l.designation, l.color.code)]));
  const summary = { needPieces: pieces, havePieces: 0, missingPieces: pieces, kinds, haveKinds: 0, missingKinds: kinds - 1, checkKinds: 1 };
  const buy = (expired
    ? { currency: prices.currency, source: prices.source, total: null, priced: 0, lines: kinds, unknown: 0, unknownPieces: 0, noStock: 0, oldest: null, fx: null, hard: [] }
    : { currency: prices.currency, source: prices.source, total: prices.total, priced: prices.pricedKinds, lines: prices.kinds, unknown: prices.unknownKinds, unknownPieces: prices.unknownPieces, noStock: 0, oldest: prices.asOf, fx: prices.fx, hard: [] }) as unknown as Ready['buy'];
  const result = { rows: new Map(), summary, owned: 0 } as Result;
  const ready: Ready = { have: 0, need: pieces, pct: 0, haveKinds: 0, kinds, missing: pieces, missingKinds: kinds, checkKinds: 1, checkPieces, unconfirmedOwned: 0, instructions: { pdf: false, steps }, buy };
  const fake = (label: string) => <span className="ult-button" data-variant="secondary" data-size="sm"><span className="ult-button__icon" aria-hidden><Download size={16} /></span><span className="ult-button__label">{label}</span></span>;
  const tabs: [string, number?][] = [['Overview'], ['Build log', 1], ['3D model'], ['Parts', kinds], ['Instructions'], ['Built by others']];
  return (
    <div className="lc-parts">
      <nav className="lf-proj-tabs lf-scroll-x">
        {tabs.map(([l, n]) => <a key={l} aria-current={l === 'Parts' ? 'page' : undefined}>{t(l)}{n ? <span className="lf-proj-tabs__count">{t.num(n)}</span> : null}</a>)}
      </nav>
      <div className="lf-stack" style={{ gap: 16 }}>
        <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
          <div className="lf-row" style={{ gap: 8 }}><h2 className="lf-h2">{t('Parts')}</h2><span className="lf-caption">{t('{n} different parts', { n: t.num(kinds) })} · {t.plural(pieces, 'piece')}</span></div>
          <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
            {fake(t('Wanted List (XML)'))}{fake('CSV')}
            <Button size="sm" variant="secondary" leadingIcon={<TagIcon size={16} />}>{t('Estimate cost')}</Button>
          </div>
        </div>
        <BuildThis projectId="sample" revisionId="sample" result={result} ready={ready} inventoryPieces={0} signedIn />
        <PartsTable lines={lines} images={images} checks={{}} threeDHref={() => '/'} />
      </div>
    </div>
  );
}

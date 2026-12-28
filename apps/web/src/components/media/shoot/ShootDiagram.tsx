// "How to shoot" 그림 (실물 창작자 D19): 템플릿마다 360 × 208 한 장. 사각형 · 선 · 원만으로 그린 인라인 SVG라서 색이 모두 테마 토큰을 따라간다 (라이트 · 다크).
// 좌표는 그림 상자 왼쪽 위가 (0,0). 번호 알약은 체크리스트 앞쪽 줄의 번호와 같다 (Timelapse·Before & After·Technique은 1~3번이 그 줄, aria-hidden — 글은 아래 목록이 읽어 준다). 사진은 쓰지 않는다 (작품 사진 저작권 · 그림 자체가 사진이 아니라 구도다)
// 안전영역 띠는 앱이 쓰는 9:16 안전영역 표(MEDIA_CONFIG.safeZone)에서 온다 — 숫자를 여기 박지 않는다
import { Hand } from 'lucide-react';
import type { ReactNode } from 'react';
import { safeZoneFractions } from '@api/lib/media-physical-howto-config';
import type { ShootSlug } from '@/lib/media/shoot-guide';

const C = {
  s1: 'var(--color-bg-surface-1)', s2: 'var(--color-bg-surface-2)', s3: 'var(--color-bg-surface-3)', canvas: 'var(--color-bg-canvas)',
  strong: 'var(--color-border-strong)', subtle: 'var(--color-border-subtle)', fg: 'var(--color-text-primary)', fg2: 'var(--color-text-secondary)',
  brand: 'var(--color-brand-fg)', warn: 'var(--color-feedback-warning)',
} as const;
/** 레고 색 표시용 (부품 사진의 색 막대 · 미니피규어) — 토큰이 아닌 유일한 색 */
const BRICK = { red: '#c91a09', blue: '#0055bf', yellow: '#f2cd37', green: '#237841' } as const;

/** 번역하는 글(before … base)과 설정에서 온 표시(lead · tail = Final Brick 띠의 초, cover = 캐러셀 표지 비율) */
export type DiagramText = { before: string; after: string; parts: string; step: string; base: string; lead: string; tail: string; cover: string };

/** 번호 알약: 중심 (x, y), 지름 d (그림 칸 안은 16, 그 밖은 20) */
const Pill = ({ x, y, n, d = 20 }: { x: number; y: number; n: number; d?: number }) => (
  <g aria-hidden="true"><circle cx={x} cy={y} r={d / 2} fill={C.fg} /><text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={700} fill={C.canvas}>{n}</text></g>
);
const Label = ({ x, y, children, anchor = 'middle', fill = C.fg2 }: { x: number; y: number; children: ReactNode; anchor?: 'start' | 'middle'; fill?: string }) => (
  <text x={x} y={y} textAnchor={anchor} dominantBaseline="central" fontSize={12} fill={fill}>{children}</text>
);
const Arrow = ({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) => {
  const a = Math.atan2(y2 - y1, x2 - x1); const h = 5; const p = (d: number) => `${x2 - h * Math.cos(a + d)},${y2 - h * Math.sin(a + d)}`;
  return <g stroke={C.fg2} strokeWidth={1.5} fill="none" strokeLinecap="round" strokeLinejoin="round"><line x1={x1} y1={y1} x2={x2} y2={y2} /><polyline points={`${p(0.5)} ${x2},${y2} ${p(-0.5)}`} /></g>;
};
/** 탁자: 바닥선 G */
const Table = ({ g }: { g: number }) => <rect x={12} y={g} width={184} height={2} fill={C.strong} />;
const Tape = ({ x, y, w }: { x: number; y: number; w: number }) => <rect x={x} y={y} width={w} height={4} rx={1} fill={C.warn} />;
/** 거치대 + 폰 (up = 세로로 세운 폰) */
const Stand = ({ cx, top, g, up = false }: { cx: number; top: number; g: number; up?: boolean }) => {
  const pw = up ? 12 : 10; const ph = up ? 32 : 22; const neck = top + ph; const knee = g - 22;
  return (
    <g>
      <line x1={cx} y1={neck} x2={cx} y2={knee} stroke={C.fg2} strokeWidth={1.5} />
      <g stroke={C.fg2} strokeWidth={1.5} strokeLinecap="round"><line x1={cx} y1={knee} x2={cx - 14} y2={g} /><line x1={cx} y1={knee} x2={cx} y2={g} /><line x1={cx} y1={knee} x2={cx + 14} y2={g} /></g>
      <rect x={cx - pw / 2} y={top} width={pw} height={ph} rx={2} fill={C.s1} stroke={C.fg} strokeWidth={1.5} />
      <rect x={cx + 2} y={top + 4} width={3} height={3} fill={C.fg} />
    </g>
  );
};
/** 시야: 렌즈에서 모델의 왼쪽 위 · 왼쪽 바닥으로 */
const View = ({ pts }: { pts: string }) => <polygon points={pts} fill={C.fg2} fillOpacity={0.1} />;
/** 모델 (스터드 floor(w/12)개) */
const Model = ({ x, y, w, h, fill = C.s3 }: { x: number; y: number; w: number; h: number; fill?: string }) => (
  <g stroke={C.fg2} strokeWidth={1.5}>
    <rect x={x} y={y} width={w} height={h} rx={2} fill={fill} />
    {Array.from({ length: Math.floor(w / 12) }, (_, i) => <rect key={i} x={x + 3 + 12 * i} y={y - 3} width={6} height={3} fill={C.s3} strokeWidth={1} />)}
  </g>
);
/** 최종 크기 · 놓을 자리 같은 주황 점선 */
const Dash = ({ x, y, w, h, d = '4 3' }: { x: number; y: number; w: number; h: number; d?: string }) => <rect x={x} y={y} width={w} height={h} rx={2} fill="none" stroke={C.brand} strokeWidth={1.5} strokeDasharray={d} />;
const Frame = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => <rect x={x} y={y} width={w} height={h} rx={6} fill={C.s1} stroke={C.strong} strokeWidth={1.5} />;
/** 9:16 칸의 안전영역 띠와 가운데 점선 상자 */
const Safe = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => {
  const z = safeZoneFractions('9:16');
  return (
    <g>
      <rect x={x} y={y} width={w} height={h * z.top} fill={C.fg2} fillOpacity={0.16} />
      <rect x={x} y={y + h * (1 - z.bottom)} width={w} height={h * z.bottom} fill={C.fg2} fillOpacity={0.16} />
      <rect x={x + w * z.side} y={y + h * z.top} width={w * (1 - 2 * z.side)} height={h * (1 - z.top - z.bottom)} fill="none" stroke={C.fg2} strokeWidth={1} strokeDasharray="3 3" />
    </g>
  );
};
const Grid = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => (
  <g stroke={C.strong} strokeOpacity={0.7} strokeWidth={1}>
    <line x1={x + w / 3} y1={y} x2={x + w / 3} y2={y + h} /><line x1={x + (2 * w) / 3} y1={y} x2={x + (2 * w) / 3} y2={y + h} />
    <line x1={x} y1={y + h / 3} x2={x + w} y2={y + h / 3} /><line x1={x} y1={y + (2 * h) / 3} x2={x + w} y2={y + (2 * h) / 3} />
  </g>
);
const BaseLine = ({ x1, x2, y }: { x1: number; x2: number; y: number }) => <line x1={x1} y1={y} x2={x2} y2={y} stroke={C.brand} strokeWidth={1.5} strokeDasharray="4 3" />;
const HandIcon = ({ x, y }: { x: number; y: number }) => <Hand x={x} y={y} width={20} height={20} stroke={C.fg2} strokeWidth={1.5} fill="none" aria-hidden="true" />;
/** 사진 대신 사각형으로 그린 집 모양 모델 (Detail Reveal) */
const House = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => {
  const roof = h * 0.4; const by = y + roof;
  return (
    <g stroke={C.fg2} strokeWidth={1.5} strokeLinejoin="round">
      <rect x={x} y={by} width={w} height={h - roof} rx={2} fill={C.s3} />
      <polygon points={`${x - 4},${by} ${x + w / 2},${y} ${x + w + 4},${by}`} fill={C.s2} />
      <rect x={x + w * 0.4} y={y + h - (h - roof) * 0.55} width={w * 0.2} height={(h - roof) * 0.55} fill={C.s1} />
      <rect x={x + w * 0.1} y={by + 10} width={w * 0.2} height={14} fill={C.s1} /><rect x={x + w * 0.7} y={by + 10} width={w * 0.2} height={14} fill={C.s1} />
    </g>
  );
};

/** labelledBy = 그림 아래 캡션 <p>의 id — 같은 글을 두 번 읽지 않게 가리키기만 한다 */
export function ShootDiagram({ slug, labelledBy, text }: { slug: ShootSlug; labelledBy: string; text: DiagramText }) {
  const art: Record<ShootSlug, ReactNode> = {
    'build-timelapse': (
      <>
        <Table g={150} /><Tape x={26} y={154} w={36} /><Tape x={120} y={154} w={60} />
        <View pts="49,63 118,64 118,150" /><Stand cx={44} top={58} g={150} />
        <Model x={124} y={116} w={52} h={34} /><Dash x={120} y={64} w={60} h={86} />
        <Pill x={44} y={40} n={1} /><Pill x={44} y={172} n={2} /><Pill x={150} y={172} n={2} /><Pill x={192} y={60} n={3} />
        <Frame x={236} y={8} w={92} h={164} /><Safe x={236} y={8} w={92} h={164} />
        <Dash x={244} y={38} w={76} h={62} /><rect x={244} y={100} width={76} height={2} fill={C.fg} /><Model x={264} y={78} w={36} h={22} /><Pill x={320} y={45} n={3} />
      </>
    ),
    'before-after': (
      <>
        <Table g={150} /><Tape x={18} y={154} w={36} /><Tape x={108} y={154} w={60} />
        <View pts="41,75 104,70 104,150" /><Stand cx={36} top={70} g={150} />
        <Model x={112} y={120} w={44} h={30} /><Dash x={108} y={72} w={52} h={78} />
        <Pill x={36} y={50} n={1} /><Pill x={36} y={172} n={1} /><Pill x={138} y={172} n={2} />
        <Frame x={208} y={30} w={66} h={88} /><Grid x={208} y={30} w={66} h={88} /><Model x={221} y={62} w={40} h={19} />
        <Frame x={282} y={30} w={66} h={88} /><Grid x={282} y={30} w={66} h={88} /><Model x={295} y={39} w={40} h={42} />
        <Label x={241} y={126}>{text.before}</Label><Label x={315} y={126}>{text.after}</Label><BaseLine x1={204} x2={352} y={81} />
      </>
    ),
    'detail-reveal': (
      <>
        <rect x={16} y={12} width={128} height={160} rx={6} fill={C.s1} stroke={C.strong} strokeWidth={1.5} />
        <House x={34} y={44} w={92} h={104} />
        <rect x={28.8} y={28} width={102.4} height={128} fill="none" stroke={C.fg} strokeOpacity={0.7} strokeWidth={1} strokeDasharray="3 3" />
        {([[90.2, 48.8], [124.8, 104], [76.2, 85.6]] as const).map(([cx, cy], i) => (
          <g key={i}><rect x={cx - 14} y={cy - 17} width={28} height={34} rx={2} fill="none" stroke={C.brand} strokeWidth={1.5} strokeDasharray="3 2" /><Pill x={cx} y={cy - 17} n={i + 1} d={16} /></g>
        ))}
        <Arrow x1={152} y1={92} x2={196} y2={92} />
        <clipPath id="howto-reveal-clip"><rect x={236} y={8} width={92} height={164} rx={6} /></clipPath>
        <Frame x={236} y={8} w={92} h={164} />
        <g clipPath="url(#howto-reveal-clip)"><g transform="translate(282 90) scale(2.2) translate(-90.2 -48.8)"><House x={34} y={44} w={92} h={104} /></g></g>
        <Pill x={320} y={16} n={1} d={16} />
      </>
    ),
    'final-brick': (
      <>
        <Table g={118} /><View pts="46,45 118,56 118,118" /><Stand cx={40} top={40} g={118} up />
        <Model x={122} y={62} w={56} h={56} /><rect x={146} y={52} width={12} height={6} fill={C.brand} /><Arrow x1={152} y1={36} x2={152} y2={50} /><HandIcon x={166} y={130} />
        <Pill x={40} y={28} n={1} /><Pill x={176} y={55} n={3} />
        <rect x={12} y={176} width={86} height={20} rx={4} fill={C.s3} /><rect x={98} y={176} width={8} height={20} fill={C.brand} /><rect x={106} y={176} width={58} height={20} rx={4} fill={C.s3} />
        <Label x={55} y={186}>{text.lead}</Label><Label x={135} y={186}>{text.tail}</Label>
        <Frame x={236} y={8} w={92} h={164} /><Safe x={236} y={8} w={92} h={164} />
        <Model x={254} y={48} w={56} h={50} /><circle cx={282} cy={52} r={11} fill="none" stroke={C.brand} strokeWidth={1.5} strokeDasharray="3 2" /><HandIcon x={272} y={102} />
        <Pill x={316} y={50} n={3} /><Pill x={250} y={156} n={2} />
      </>
    ),
    'technique-tutorial': (
      <>
        <Frame x={12} y={28} w={72} h={96} />
        {[BRICK.red, BRICK.blue, BRICK.yellow, BRICK.green].map((c, i) => <rect key={c} x={20 + 15 * i} y={70} width={12} height={9} fill={c} />)}
        <Frame x={96} y={28} w={72} h={96} /><Dash x={110} y={52} w={44} h={54} /><Model x={114} y={64} w={36} h={42} /><rect x={120} y={56} width={14} height={8} fill={BRICK.yellow} />
        <Label x={48} y={132}>{text.parts}</Label><Label x={132} y={132}>{text.step}</Label>
        <Pill x={20} y={36} n={1} d={16} /><Pill x={104} y={36} n={2} d={16} />
        <Arrow x1={176} y1={92} x2={212} y2={92} />
        <Frame x={232} y={8} w={92} h={164} /><Safe x={232} y={8} w={92} h={164} />
        <rect x={240} y={35} width={76} height={26} rx={2} fill={C.fg2} fillOpacity={0.2} /><Label x={244} y={46} anchor="start" fill={C.fg}>Aa</Label><rect x={284} y={44} width={26} height={3} fill={C.fg2} />
        <Dash x={236} y={64} w={84} h={104} /><Model x={254} y={72} w={36} h={38} /><Pill x={304} y={78} n={3} />
      </>
    ),
    'photo-carousel': (
      <>
        <Frame x={16} y={20} w={104} h={130} />
        <rect x={22} y={26} width={92} height={24} rx={2} fill={C.fg2} fillOpacity={0.2} /><Label x={28} y={38} anchor="start" fill={C.fg}>Aa</Label>
        <Dash x={18} y={65} w={100} h={83} /><Model x={44} y={80} w={48} h={54} />
        <rect x={19} y={23} width={98} height={124} fill="none" stroke={C.fg} strokeOpacity={0.5} strokeWidth={1} strokeDasharray="3 3" />
        <Label x={68} y={158}>{text.cover}</Label><Pill x={16} y={20} n={1} d={16} />
        <Arrow x1={130} y1={85} x2={160} y2={85} />
        {[168, 230, 292].map((x, i) => (
          <g key={x}>
            <Frame x={x} y={52} w={56} h={70} />
            {i === 0 && <Model x={x + 14} y={74} w={28} h={34} />}
            {i === 1 && <Model x={x + 8} y={60} w={40} h={48} />}
            {i === 2 && <><Model x={x + 8} y={78} w={24} h={30} /><rect x={x + 36} y={94} width={8} height={8} fill={BRICK.yellow} /><rect x={x + 36} y={102} width={8} height={6} fill={BRICK.blue} /></>}
            <Pill x={x + 8} y={60} n={i + 2} d={16} />
          </g>
        ))}
        <BaseLine x1={160} x2={352} y={108} /><Label x={260} y={134}>{text.base}</Label>
      </>
    ),
  };
  return (
    <svg className="lf-howto__art" viewBox="0 0 360 208" role="img" aria-labelledby={labelledBy} data-testid={`shoot-diagram-${slug}`}>
      <rect x={0.5} y={0.5} width={359} height={207} rx={12} fill={C.s2} stroke={C.subtle} />
      {art[slug]}
    </svg>
  );
}

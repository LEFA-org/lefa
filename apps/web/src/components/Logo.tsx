// Lefa 로고 (Figma: Lefa_logo) — 세운 막대 + 점. 그림 데이터는 엔딩 카드 캔버스(scene-render)와 같은 LEFA_MARK 하나
import { LEFA_MARK } from '@api/lib/media-outro-config';

export function Logo({ size = 20 }: { size?: number }) {
  const s = LEFA_MARK.size;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${s} ${s}`} aria-label="Lefa" role="img">
      <path d={LEFA_MARK.bar} fill={LEFA_MARK.barColor} />
      <circle cx={LEFA_MARK.dot.cx} cy={LEFA_MARK.dot.cy} r={LEFA_MARK.dot.r} fill={LEFA_MARK.dotColor} />
    </svg>
  );
}

// 라벨의 선 (ML-102): evaluate()가 정한 OverlayState.leader를 미리보기 위에 SVG로. 내보내기(lib/media/scene-render paintLeader)와 같은 점 · 같은 두께(leaderPx) · 글자 색
import type { Size } from '@api/lib/media-layout';
import { leaderPx, type OverlayState } from '@api/lib/media-scene';

export function LabelLeaders({ overlays, box }: { overlays: OverlayState[]; box: Size }) {
  const lines = overlays.filter((o) => o.leader && o.opacity > 0);
  if (!lines.length) return null;
  const px = leaderPx(box);
  return (
    <svg className="lf-mw3h-leaders" width={box.width} height={box.height} viewBox={`0 0 ${box.width} ${box.height}`} aria-hidden data-testid="label-leaders">
      {lines.map((o) => {
        const l = o.leader!; const color = o.textStyle?.color ?? '#ffffff';
        const x1 = l.from.x * box.width, y1 = l.from.y * box.height, x2 = l.to.x * box.width, y2 = l.to.y * box.height;
        return (
          <g key={o.clipId} opacity={o.opacity} data-clip={o.clipId} data-x={l.to.x.toFixed(4)} data-y={l.to.y.toFixed(4)}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={px.width} strokeLinecap="round" />
            <circle cx={x2} cy={y2} r={px.dot} fill={color} />
          </g>
        );
      })}
    </svg>
  );
}

// 샘플 모델의 원작자 표기 줄 자리 (끌 수 없는 법적 표기). 안전영역 아래 끝 안쪽의 띠 하나 — 위치 규칙은 safeZoneRect 기준 여기 한 곳이다:
// 내보내기(render-plan creditLine) · 미리보기(Quick · 편집기) · evaluate()가 같은 띠를 읽는다. 순수. 숫자는 MEDIA_CONFIG.sample.creditBand (TBD)
import { MEDIA_CONFIG, type MediaAspect } from '../media-config';
import type { Box } from './schema';
import { safeZoneRect } from './text';

/** 표기 줄 높이 배수 (글자 줄 높이와 같은 1.3) */
const LINE = 1.3;

/** 표기 띠 (0..1): 안전영역 아래 끝에서 줄 높이 + 위 간격만큼. 글자는 띠 안 맨 아래 줄에 앉는다 */
export function creditBand(aspect: MediaAspect): Box {
  const z = safeZoneRect(aspect); const [w, h] = MEDIA_CONFIG.image.size[aspect]; const { sizePx, gapPx } = MEDIA_CONFIG.sample.creditBand;
  const u = Math.min(w, h) / 1080; const bandH = (sizePx * LINE + gapPx) * u / h;
  return { x: z.x, y: z.y + z.h - bandH, w: z.w, h: bandH };
}

const overlapsX = (a: Box, b: Box) => a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9;
const overlapsY = (a: Box, b: Box) => a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9;

/**
 * 표기 띠에 걸리는 글자 상자를 띠 위로 올린다. 아래 것부터 놓으며, 이미 놓인 것(띠 · 올라간 아래 글자)과 겹치면 그 위로 — 그래서 제목 · 둘째 줄 · 주소 줄처럼
 * 아래 끝에 붙어 쌓인 글자는 한꺼번에 줄 높이만큼 올라가고, 겹치지 않는 글자(위쪽 세부 줄)는 그대로다. 입력 순서대로 돌려준다. 순수
 */
export function liftOffCredit(boxes: readonly (Box | null)[], aspect: MediaAspect): (Box | null)[] {
  const band = creditBand(aspect);
  const out = [...boxes];
  const order = boxes.map((b, i) => [b, i] as const).filter((x): x is readonly [Box, number] => !!x[0]).sort((p, q) => q[0].y + q[0].h - (p[0].y + p[0].h));
  const placed: Box[] = [band];
  for (const [box, i] of order) {
    let b = box;
    for (let n = 0; n <= order.length; n++) {
      const hit = placed.find((p) => overlapsX(b, p) && overlapsY(b, p));
      if (!hit) break;
      b = { ...b, y: hit.y - b.h };
    }
    out[i] = b === box ? box : b; placed.push(b);
  }
  return out;
}

// lefa-bl-turn — 모사 서버(bricklink_turn_api)의 Cloudflare Workers판. BrickLink Store API 모양으로 답한다 (lefa는 BRICKLINK_BASE_URL만 가리키면 된다).
// 쓰는 법 · 배포 전 확인 · 비용: docs/cloudflare-bl-turn.md
import { handle } from './handler';
import type { Env } from './config';
export { BlTurn } from './turn';

export default {
  fetch: (request: Request, env: Env) => handle(request, { BL_TURN_SECRET: env.BL_TURN_SECRET, backend: () => env.BL_TURN.getByName('main') }),
} satisfies ExportedHandler<Env>;

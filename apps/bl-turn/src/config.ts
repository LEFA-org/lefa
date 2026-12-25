// 설정 — 비밀(BL_TURN_SECRET · REBRICKABLE_API_KEY)과 조절값(vars). 조절값 이름은 모사 서버(bricklink_turn_api)와 같다
export type Env = {
  BROWSER: import('@cloudflare/playwright').BrowserWorker;
  BL_TURN: DurableObjectNamespace<import('./turn').BlTurn>;
  /** 이 값을 x-bl-turn-key 머리로 보내야만 답한다. 없으면 전부 막는다 */
  BL_TURN_SECRET?: string;
  REBRICKABLE_API_KEY?: string;
  [tuning: string]: unknown;
};

const num = (v: unknown, d: number) => (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

export type Config = ReturnType<typeof configFrom>;

export function configFrom(env: Record<string, unknown>) {
  return {
    store: 'https://www.bricklink.com/',
    storeHost: 'https://store.bricklink.com/',
    intervalMs: num(env.UPSTREAM_INTERVAL_MS, 750),            // 페이지 열기 시작 사이 간격(예의)
    concurrency: num(env.CONCURRENCY, 2),                        // 한 브라우저 안의 동시 탭
    quotaBackoffMs: num(env.QUOTA_BACKOFF_MS, 30_000),           // 429 회로 차단 첫 대기 — 성공할 때까지 두 배씩, 최대 15분
    quotaBackoffMaxMs: num(env.QUOTA_BACKOFF_MAX_MS, 900_000),
    gotoTimeoutMs: num(env.GOTO_TIMEOUT_MS, 45_000),             // 한 조회가 WAF·로딩을 기다리는 상한
    pollMs: num(env.POLL_MS, 500),
    keepAliveMs: num(env.BROWSER_KEEP_ALIVE_MS, 30_000),         // 마지막 조회 뒤 브라우저를 켜 두는 시간(10초~10분) — 이 시간도 브라우저 시간으로 센다
    priceTtlMs: num(env.PRICE_TTL_MIN, 30) * 60_000,
    colorsTtlMs: num(env.COLORS_TTL_DAYS, 7) * 86_400_000,
    imageTtlMs: num(env.IMAGE_TTL_DAYS, 7) * 86_400_000,
    itemIdTtlMs: num(env.ITEMID_TTL_DAYS, 365) * 86_400_000,
    sellerPolicyTtlMs: num(env.SELLER_POLICY_TTL_HOURS, 24) * 3_600_000,
    notFoundTtlMs: num(env.NOTFOUND_TTL_MIN, 1440) * 60_000,
    fxEnabled: num(env.FX_ENABLED, 1) === 1,
    staleKeepMs: num(env.STALE_KEEP_DAYS, 90) * 86_400_000,       // 오래된 캐시도 막혔을 때 낼 수 있게 이만큼 둔다
    rebrickableKey: typeof env.REBRICKABLE_API_KEY === 'string' ? env.REBRICKABLE_API_KEY : '',
    rbApi: 'https://rebrickable.com/api/v3/',
  };
}

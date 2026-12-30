// 모든 화면 훑기(160-route-smoke)가 읽는 표. 두 곳이 같이 읽는다:
//  · e2e/scenarios/160-route-smoke.mjs — 표의 화면을 로그인 상태별로 열어 본다
//  · apps/api/test/route-smoke-table.test.ts — 브라우저 없이, 라우터(apps/web/src/routes.ts)의 모든 화면이 표나 EXCLUDED에 있는지 본다 (CI `test`)
// 새 화면(routes.ts에 route를 더하면)은 ROUTES에 한 줄을 더하거나 EXCLUDED에 이유와 함께 적어야 CI가 통과한다.

/** 라우터 설정에서 화면(자식이 없는 route)의 전체 주소 패턴을 뽑는다. 레이아웃(자식이 있는 route)은 화면이 아니라 뺀다 */
export function flattenRoutes(config) {
  const out = [];
  const walk = (list, base) => {
    for (const r of list) {
      const full = r.path ? `${base}/${r.path}`.replace(/\/+/g, '/') : base;
      if (r.children?.length) walk(r.children, full);
      else out.push({ pattern: full === '' ? '/' : full.startsWith('/') ? full : `/${full}`, file: r.file });
    }
  };
  walk(config, '');
  return out;
}

export async function routerPatterns() {
  const config = (await import('../apps/web/src/routes.ts')).default;
  return flattenRoutes(config);
}

// 로그인 상태(계정). 시드 계정은 비밀번호가 모두 lefa-demo-1
//  anon   로그인 안 함
//  member alex@lefa.local — 시드에서 저장 · 알림 · 내 부품이 있는 일반 회원 (Library · 설정 · 주문 쪽 화면)
//  creator samples@lefa.local — Sample Car 같은 3D 작품 · 게시물을 가진 시드 계정 (Studio · Media Lab 쪽 화면)
//  staff  ops@lefa.local — 운영자
//  shared 이 실행의 가입 계정(03-signup) — Founding 신청을 내 둔 계정
export const ACCOUNTS = { member: 'alex@lefa.local', creator: 'samples@lefa.local', staff: 'ops@lefa.local' };

// kind — 어떤 상태에서 무엇이 보여야 하는지:
//  public  로그인 안 한 사람과 로그인한 사람 모두 화면이 보인다
//  member  로그인해야 한다: 안 하면 /login으로, 하면 화면이 보인다 (as로 계정을 바꾼다)
//  creator member와 같다 (Studio — 계정은 samples)
//  staff   운영자만: 로그인 안 한 사람 · 일반 회원에게는 404 "Page not found", 운영자에게는 화면
// url — 문자열, 또는 (fx) => 문자열 | 문자열[] | null. null이면 그 고정물(fixture)을 못 만든 것 (그 화면은 "unchecked: fixture"로 센다)
// landing — 열고 난 뒤의 경로(주소 이동 뒤). 기본은 연 경로 그대로. 문자열 · 정규식 · (fx) => 정규식 (id가 든 경로)
// as — 로그인한 쪽의 계정 ('member' | 'creator' | 'staff' | 'shared')
// state — 이 화면이 돌려주는 상태가 평범한 화면이 아니면 (예: 잘못된 토큰의 안내 화면) 적는다 — 표에 그대로 나온다
const R = (pattern, kind, url, o = {}) => ({ pattern, kind, url, ...o });

export const ROUTES = [
  // 가입 · 로그인
  R('/welcome', 'member', '/welcome'),
  R('/login', 'public', '/login'),
  R('/signup', 'public', '/signup'),
  R('/reset', 'public', '/reset'),
  R('/reset/:token', 'public', '/reset/0000000000000000000000000000000000000000000', { state: 'invalid token (expired-link notice)' }),
  R('/verify-email/:token', 'public', '/verify-email/0000000000000000000000000000000000000000000', { state: 'invalid token (expired-link notice)' }),
  R('/access', 'public', '/access', { landing: '/explore', state: 'redirects to /explore (shown only while the service is gated — 370-cbt-access)' }),

  // 사이트 (공개)
  R('/', 'public', '/', { landing: '/explore', state: 'redirects to /explore' }),
  R('/for-creators', 'public', '/for-creators'),
  R('/explore', 'public', '/explore'),
  R('/search', 'public', '/search?q=car'),
  R('/creators', 'public', '/creators'),
  R('/projects/:id', 'public', (fx) => fx.project && [`/projects/${fx.project}`, `/projects/${fx.project}?tab=parts`]),
  R('/posts/:id', 'public', (fx) => fx.post && `/posts/${fx.post}`),
  R('/u/:handle', 'public', '/u/mira'),
  R('/:at', 'public', '/@mira'),
  R('/parts', 'public', '/parts'),
  R('/parts/:id', 'public', '/parts/3004'),
  R('/tools', 'public', '/tools'),
  R('/tools/media', 'public', '/tools/media'),
  R('/tools/media/try', 'public', '/tools/media/try'),
  R('/tools/media/templates', 'public', '/tools/media/templates'),
  R('/tools/media/templates/:slug', 'public', (fx) => fx.template && `/tools/media/templates/${fx.template}`),
  R('/r/:slug', 'public', (fx) => fx.shortSlug && `/r/${fx.shortSlug}`, { landing: /^\/projects\/[0-9a-f-]{36}$/, state: 'short link → public work' }),
  R('/about', 'public', '/about'),
  R('/help', 'public', '/help'),
  R('/terms', 'public', '/terms'),
  R('/privacy', 'public', '/privacy'),
  R('/copyright', 'public', '/copyright'),
  R('/licenses', 'public', '/licenses'),
  R('/account-deleted', 'public', '/account-deleted'),
  R('/founding-creators', 'public', '/founding-creators'),
  R('/founding-creators/apply', 'public', '/founding-creators/apply'),
  R('/founding-creators/application', 'member', '/founding-creators/application', { as: 'shared' }),
  R('/collections/:id', 'public', (fx) => fx.collection && `/collections/${fx.collection}`, { state: 'public collection' }),
  R('/*', 'public', '/no-such-page-route-smoke', { notFound: true, state: '404 page' }),

  // 로그인한 사람만
  R('/library', 'member', ['/library', '/library?tab=posts', '/library?tab=parts', '/library?tab=wanted']),
  R('/library/wanted/:id', 'member', (fx) => fx.wanted && `/library/wanted/${fx.wanted}`),
  R('/library/wanted/:id/plan', 'member', (fx) => fx.wanted && `/library/wanted/${fx.wanted}/plan`),
  R('/notifications', 'member', '/notifications'),
  R('/feedback', 'member', '/feedback'),
  R('/feedback/:id', 'member', (fx) => fx.feedback && `/feedback/${fx.feedback}`),
  R('/settings', 'member', '/settings', { landing: /^\/settings(\/profile)?$/ }),
  R('/settings/help/:id', 'member', (fx) => fx.support && `/settings/help/${fx.support}`),
  R('/settings/:section', 'member', ['profile', 'account', 'notifications', 'blocked', 'benefits', 'connections', 'help'].map((s) => `/settings/${s}`)),
  R('/orders', 'member', '/orders'),
  R('/orders/:id', 'member', (fx) => fx.order && `/orders/${fx.order}`),
  R('/checkout/:quoteId', 'member', (fx) => fx.quoteFirm && `/checkout/${fx.quoteFirm}`),
  R('/get-parts/:id', 'member', (fx) => fx.wanted && `/get-parts/${fx.wanted}`),
  R('/connect/litor', 'member', '/connect/litor?redirect_uri=http%3A%2F%2F127.0.0.1%3A53123%2Fcallback&state=smoke&code_challenge=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA&code_challenge_method=S256&device=smoke'),
  R('/projects/:id/build', 'public', (fx) => fx.project && `/projects/${fx.project}/build`, { state: 'build mode (full screen)' }),

  // Ops (운영자만)
  R('/ops', 'staff', '/ops', { landing: '/ops/reports', state: 'redirects to /ops/reports' }),
  R('/ops/reports', 'staff', '/ops/reports'),
  R('/ops/reports/:kind/:id', 'staff', (fx) => fx.post && `/ops/reports/post/${fx.post}`),
  R('/ops/applications', 'staff', '/ops/applications'),
  R('/ops/applications/:id', 'staff', (fx) => fx.application && `/ops/applications/${fx.application}`),
  R('/ops/entitlements', 'staff', '/ops/entitlements'),
  R('/ops/feedback', 'staff', '/ops/feedback'),
  R('/ops/feedback/:id', 'staff', (fx) => fx.feedback && `/ops/feedback/${fx.feedback}`),
  R('/ops/support', 'staff', '/ops/support'),
  R('/ops/support/:id', 'staff', (fx) => fx.support && `/ops/support/${fx.support}`),
  R('/ops/funnel', 'staff', '/ops/funnel'),
  R('/ops/audit', 'staff', '/ops/audit'),
  R('/ops/media', 'staff', '/ops/media'),
  R('/ops/media/jobs/:id', 'staff', (fx) => fx.legacyJob && `/ops/media/jobs/${fx.legacyJob}`),
  R('/ops/quotes', 'staff', '/ops/quotes'),
  R('/ops/quotes/:id', 'staff', (fx) => fx.quoteReviewing && `/ops/quotes/${fx.quoteReviewing}`),
  R('/ops/orders', 'staff', '/ops/orders'),
  R('/ops/orders/:id', 'staff', (fx) => fx.order && `/ops/orders/${fx.order}`),
  R('/ops/suppliers', 'staff', '/ops/suppliers'),
  R('/ops/payments', 'staff', '/ops/payments'),
  R('/ops/access', 'staff', '/ops/access'),
  R('/ops/publications', 'staff', '/ops/publications'),
  R('/ops/waitlist', 'staff', ['/ops/waitlist', '/ops/waitlist?view=sending']),
  R('/ops/launch', 'staff', '/ops/launch'),

  // Studio (창작자)
  R('/studio', 'creator', '/studio'),
  R('/studio/founding', 'public', '/studio/founding', { landing: '/founding-creators', state: 'redirects to /founding-creators (before sign-in is checked)' }),
  R('/studio/founding-creators', 'public', '/studio/founding-creators', { landing: '/founding-creators', state: 'redirects to /founding-creators (before sign-in is checked)' }),
  R('/studio/projects', 'creator', '/studio/projects'),
  R('/studio/projects/new', 'creator', '/studio/projects/new'),
  R('/studio/projects/:id', 'creator', (fx) => fx.project && [`/studio/projects/${fx.project}`, ...['overview', 'showcase', 'parts', 'links', 'publish'].map((t) => `/studio/projects/${fx.project}?tab=${t}`)]),
  R('/studio/projects/:id/versions', 'creator', (fx) => fx.project && `/studio/projects/${fx.project}/versions`),
  R('/studio/projects/:id/versions/compare', 'creator', (fx) => fx.project && `/studio/projects/${fx.project}/versions/compare`, { state: 'one version only (compare notice)' }),
  R('/studio/stats', 'creator', '/studio/stats'),
  R('/studio/posts', 'creator', '/studio/posts'),
  R('/studio/posts/new', 'creator', '/studio/posts/new'),
  R('/studio/posts/:id', 'creator', (fx) => fx.studioPost && `/studio/posts/${fx.studioPost}`),
  R('/studio/feedback', 'creator', '/studio/feedback'),
  R('/studio/instruction-reports', 'creator', '/studio/instruction-reports'),
  R('/studio/portfolio', 'creator', '/studio/portfolio'),
  R('/studio/portfolio/labels', 'creator', '/studio/portfolio/labels'),
  R('/studio/portfolio/series/:id', 'creator', '/studio/portfolio/series/new'),
  R('/studio/portfolio/exhibitions/:id', 'creator', '/studio/portfolio/exhibitions/new'),
  R('/studio/media', 'creator', '/studio/media'),
  R('/studio/media/new', 'creator', '/studio/media/new'),
  R('/studio/media/brands', 'creator', '/studio/media/brands'),
  R('/studio/media/new/film', 'creator', '/studio/media/new/film'),
  R('/studio/media/projects/:id', 'creator', (fx) => fx.mediaProject && `/studio/media/projects/${fx.mediaProject}`),
  R('/studio/media/projects/:id/check', 'creator', (fx) => fx.mediaProject && `/studio/media/projects/${fx.mediaProject}/check`),
  R('/studio/media/projects/:id/model', 'creator', (fx) => fx.mediaProject && `/studio/media/projects/${fx.mediaProject}/model`),
  R('/studio/media/projects/:id/export', 'creator', (fx) => fx.mediaProject && `/studio/media/projects/${fx.mediaProject}/export`, { landing: (fx) => new RegExp(`^/studio/media/projects/${fx.mediaProject}/edit$`), state: 'opens the export panel over the editor (/edit?panel=export)' }),
  R('/studio/media/projects/:id/exports', 'creator', (fx) => fx.mediaProject && `/studio/media/projects/${fx.mediaProject}/exports`),
  R('/studio/media/projects/:id/exports/:jobId', 'creator', (fx) => fx.exportJob && `/studio/media/projects/${fx.mediaProject}/exports/${fx.exportJob}`),
  R('/studio/media/projects/:id/edit', 'creator', (fx) => fx.mediaProject && `/studio/media/projects/${fx.mediaProject}/edit`, { state: 'editor (full screen)' }),
  R('/studio/media/projects/:id/quick', 'creator', (fx) => fx.mediaProject && `/studio/media/projects/${fx.mediaProject}/quick`, { landing: (fx) => new RegExp(`^/studio/media/projects/${fx.mediaProject}/edit$`), state: 'redirects to the editor (/edit)' }),
  R('/studio/media/:jobId', 'creator', (fx) => fx.legacyJob && `/studio/media/${fx.legacyJob}`, { state: 'older (non-project) export job' }),
  R('/studio/import', 'creator', '/studio/import', { as: 'member' }),
  R('/studio/import/new', 'creator', '/studio/import/new', { as: 'member' }),
  R('/studio/import/new/:provider', 'creator', '/studio/import/new/instagram', { as: 'member' }),
  R('/studio/import/link', 'creator', '/studio/import/link', { as: 'member' }),
  R('/studio/import/history', 'creator', '/studio/import/history', { as: 'member' }),
  R('/studio/import/history/:jobId', 'creator', (fx) => fx.importJob && `/studio/import/history/${fx.importJob}`, { as: 'member' }),
  ...['', '/select', '/organize', '/review', '/processing', '/complete'].map((step) =>
    R(`/studio/import/:jobId${step}`, 'creator', (fx) => fx.importJob && `/studio/import/${fx.importJob}${step}`, { as: 'member', landing: /^\/studio\/import\/(new\/files|[0-9a-f-]{36}(\/\w+)?)$/, state: 'new import with no files yet (steps redirect to the upload step)' })),
];

// 일부러 훑지 않는 화면: 패턴 → 이유. 이유가 없는 제외는 없다
export const EXCLUDED = {
  // CBT · OBT 화면 자리 (아직 404) — 화면을 채우는 작업이 ROUTES로 옮긴다
  '/waitlist': 'OBT 대기 신청 자리 — 작업 B가 채우기 전에는 404',
  '/waitlist/cancel': '대기 신청 철회 링크 자리 — 작업 B가 채우기 전에는 404',
  '/waitlist/confirm': '대기 재신청 확인 링크 자리 — 작업 B가 채우기 전에는 404',
  '/ops/publications/:id': '검토 요청이 있어야 열린다 — 시나리오 370-cbt-access가 만들어 열어 본다',
  '/studio/projects/:id/public': '작품 공개 승인 자리 — 작업 C가 채우기 전에는 404',
  '/u/:handle/series/:id': '시리즈는 만든 것이 있어야 열린다 — 292-creator-series가 만들어 열어 본다',
  '/:at/series/:id': '시리즈는 만든 것이 있어야 열린다 — 292-creator-series가 만들어 열어 본다',
  '/exhibitions/:id': '전시는 만든 것이 있어야 열린다 — 292-creator-series가 만들어 열어 본다',
  '/studio/media/projects/:id/film': '영상 프리셋 작업이 있어야 열린다 — 시나리오 313-video-presets가 본다',
  '/studio/projects/:id/tour': '웹 투어를 이은 작품이 있어야 열린다 — 시나리오 133-web-tour가 본다',
  '/projects/:id/show': 'CREATOR_SPACE_ENABLED · STORY_3D_ENABLED를 켜야 열린다 — 시나리오 317-story-landing이 본다',
  '/studio/projects/:id/story': 'CREATOR_SPACE_ENABLED를 켜야 열린다 — 시나리오 294-story-showcase가 본다',
  '/studio/projects/:id/story/start': 'CREATOR_SPACE_ENABLED를 켜야 열린다 — 시나리오 316-story-start가 본다',
  '/studio/projects/:id/publish': 'CREATOR_SPACE_ENABLED를 켜야 열린다 — 시나리오 297-publish-check가 본다',
};

// 알려진 깨짐 (아직 고치지 않은 제품 문제): '패턴 @ 상태' → { reason, problem }. problem은 그 상태의 문제 문장이 모두 맞아야 하는 정규식 —
// 다른 문제가 새로 생기면 알려진 것으로 덮이지 않고 실패로 센다. 고쳐서 통과하는데 남아 있으면 그것도 실패다 (목록에서 지운다). intermittent: true는 실행마다 걸리기도 안 걸리기도 하는 것
export const KNOWN_FAILING = {
  // 제품 문제 (접근성 · 휴대폰 폭). 이 PR은 고치지 않는다 — 고치는 PR이 이 줄을 지운다
  '/posts/:id @ anon': { intermittent: true, reason: 'product a11y: the linked cover link (.lf-linked__cover) has no accessible name (axe link-name, serious)', problem: /^axe link-name \(serious\)/ },
  '/posts/:id @ member': { intermittent: true, reason: 'product a11y: the linked cover link (.lf-linked__cover) has no accessible name (axe link-name, serious)', problem: /^axe link-name \(serious\)/ },
  // 아바타 색(tone)은 사용자 id로 정해진다(lib/view toneFor) — 시드마다 id가 달라서, 어떤 색이 걸린 실행에서만 깨진다 (intermittent). 같은 이유로 아바타가 있는 다른 화면도 어떤 실행에서는 걸릴 수 있다
  '/notifications @ member': { intermittent: true, reason: 'product a11y: the actor’s initials on the avatar fail colour contrast in the light theme for some avatar tones (tone comes from the user id, so it differs per seed) (axe color-contrast, serious)', problem: /^axe color-contrast \(serious\)/ },
  '/projects/:id/build @ anon': { reason: 'product a11y: the primary button text fails colour contrast in build mode (axe color-contrast, serious)', problem: /^axe color-contrast \(serious\)/ },
  '/projects/:id/build @ member': { reason: 'product a11y: the primary button text fails colour contrast in build mode (axe color-contrast, serious)', problem: /^axe color-contrast \(serious\)/ },
  '/ops/entitlements @ staff': { reason: 'product layout: the Ops table is wider than a 390px phone (page scrolls sideways); Ops is a staff console, so this may be accepted instead of fixed', problem: /^sideways scroll at 390px/ },
  '/ops/media @ staff': { reason: 'product layout: the Ops › Media table is wider than a 390px phone (page scrolls sideways); Ops is a staff console, so this may be accepted instead of fixed', problem: /^sideways scroll at 390px/ },
  '/studio/media/:jobId @ creator': { reason: 'product a11y: an older export job that was stopped or interrupted shows an Alert but no page heading (the heading exists only while rendering / ready)', problem: /^no visible heading/ },
};

// 같은 출처인데 일부러 4xx로 오는 것 (패턴 → 이유). 이 외의 같은 출처 4xx · 5xx는 실패다
export const ALLOWED_FAILED_REQUESTS = [
];

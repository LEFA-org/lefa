import { index, layout, prefix, route, type RouteConfig } from '@react-router/dev/routes';

// 화면 목록. 화면마다 데이터는 apps/api/src/loaders/<같은 이름>.ts가 읽는다
// 공개 화면(검색엔진이 읽는 곳)은 loader로 서버에서 그리고, 로그인해야 보는 화면은 clientLoader로 브라우저에서 읽는다
export default [
  // 가입 직후 세 단계: 화면 전체 (머리 · 가운데 카드 없이)
  route('welcome', 'routes/welcome.tsx'),

  // 조립 모드 (10-05): 화면 전체 (머리 · 바닥 없이)
  route('projects/:id/build', 'routes/project-build.tsx'),
  route('projects/:id/show', 'routes/project-show.tsx'), // 작품 전용 랜딩 · 전시 모드 (STORY_3D_ENABLED)

  // Media Lab v2 편집기 (MLE01 · MLM03): 화면 전체 — Studio 사이드바 없이. MEDIA_LAB_V2가 꺼져 있으면 404
  route('studio/media/projects/:id/edit', 'routes/studio-media-project-edit.tsx'),
  // Media Lab v2 Quick Create (D4 MLQ01): 화면 전체 (Studio 사이드바 없이). MEDIA_LAB_V2가 꺼져 있으면 404
  route('studio/media/projects/:id/quick', 'routes/studio-media-project-quick.tsx'),

  // 스토리 시작 흐름 (질문 3개): 화면 전체 — Studio 사이드바 없이. CREATOR_SPACE_ENABLED가 꺼져 있으면 404
  route('studio/projects/:id/story/start', 'routes/studio-story-start.tsx'),

  layout('routes/auth.tsx', [
    route('login', 'routes/login.tsx'),
    route('signup', 'routes/signup.tsx'),
    route('reset', 'routes/reset.tsx'),
    route('reset/:token', 'routes/reset-token.tsx'),
    route('verify-email/:token', 'routes/verify-email.tsx'),
    // CBT 테스터 전용 안내(B03): 앱 머리 없이 가운데 카드
    route('access', 'routes/access.tsx'),
  ]),

  // OBT 대기 신청(P04) · 메일의 철회 · 재신청 확인 링크: 앱 내비게이션 없이 (로고 · 언어 · 바닥 링크만)
  route('waitlist', 'routes/waitlist.tsx'),
  route('waitlist/cancel', 'routes/waitlist-cancel.tsx'),
  route('waitlist/confirm', 'routes/waitlist-confirm.tsx'),
  // CBT 참여 신청 · 메일 링크의 상태 확인 · 철회: 같은 틀. CBT_APPLY_ENABLED가 꺼져 있으면 서버가 404
  route('apply', 'routes/cbt-apply.tsx'),
  route('apply/status', 'routes/cbt-apply-status.tsx'),

  // /: CBT · 닫힘의 main은 랜딩 한 장 (앱 내비게이션 없이), 그 밖에는 loader가 Explore로 보낸다
  index('routes/home.tsx'),

  layout('routes/site.tsx', [
    // 창작자 랜딩은 /for-creators (어디에 걸지 아직 정하지 않았다: 링크 없음 · noindex · sitemap에 없음)
    route('for-creators', 'routes/for-creators.tsx'),
    route('explore', 'routes/explore.tsx'),
    route('search', 'routes/search.tsx'),
    route('creators', 'routes/creators.tsx'),
    route('projects/:id', 'routes/project.tsx'),
    route('posts/:id', 'routes/post.tsx'),
    route('u/:handle', 'routes/profile.tsx'),
    route(':at', 'routes/profile.tsx', { id: 'profile-at' }), // /@handle (@로 시작하지 않으면 404)
    // 창작자 공간 (CREATOR_SPACE_ENABLED — 꺼져 있으면 404): 시리즈 A03 · 전시 관람 X01
    route('u/:handle/series/:id', 'routes/series.tsx'),
    route(':at/series/:id', 'routes/series.tsx', { id: 'series-at' }),
    route('exhibitions/:id', 'routes/exhibition.tsx'),
    route('parts', 'routes/parts.tsx'),
    // 도구 (S2 · TL01): Media Lab 소개 · 로그인 없이 샘플로 해 보기
    route('tools', 'routes/tools.tsx'),
    route('tools/media', 'routes/tools-media.tsx'),
    route('tools/media/try', 'routes/tools-media-try.tsx'),
    route('tools/media/templates', 'routes/tools-media-templates.tsx'),
    route('tools/media/templates/:slug', 'routes/tools-media-template.tsx'),
    route('parts/:id', 'routes/part.tsx'),
    // 영상 엔딩의 짧은 주소 (ML-106): 공개 작품 화면으로 302, 아니면 404
    route('r/:slug', 'routes/short-link.tsx'),
    route('about', 'routes/about.tsx'),
    route('help', 'routes/help.tsx'),
    route('terms', 'routes/terms.tsx'),
    route('privacy', 'routes/privacy.tsx'),
    route('copyright', 'routes/copyright.tsx'),
    route('licenses', 'routes/licenses.tsx'),
    route('account-deleted', 'routes/account-deleted.tsx'),
    // Founding Creators (S2 · FND01 ~ 05): 안내는 공개(SSR), 신청 · 내 신청은 로그인해서
    route('founding-creators', 'routes/founding-creators.tsx'),
    route('founding-creators/apply', 'routes/founding-apply.tsx'),
    route('founding-creators/application', 'routes/founding-application.tsx'),

    // 로그인한 사람만
    route('library', 'routes/library.tsx'),
    route('collections/:id', 'routes/collection.tsx'),
    route('library/wanted/:id', 'routes/wanted.tsx'),
    route('library/wanted/:id/plan', 'routes/wanted-plan.tsx'),
    route('notifications', 'routes/notifications.tsx'),
    route('feedback', 'routes/feedback.tsx'),
    route('feedback/:id', 'routes/feedback-detail.tsx'),
    route('settings', 'routes/settings-index.tsx'),
    route('settings/help/:id', 'routes/support-request.tsx'),
    route('settings/:section', 'routes/settings.tsx'),
    route('orders', 'routes/orders.tsx'),
    route('orders/:id', 'routes/order.tsx'),
    route('checkout/:quoteId', 'routes/checkout.tsx'),
    route('get-parts/:id', 'routes/get-parts.tsx'),
    route('connect/litor', 'routes/connect-litor.tsx'),
    route('ops', 'routes/ops.tsx', [
      index('routes/ops-index.tsx'), // Today
      route('testers', 'routes/ops-testers.tsx'), // 테스터 목록 · 한 사람 요약 · Applied(CBT 신청)
      route('inbox', 'routes/ops-inbox.tsx'), // 문의 + 피드백 통합
      route('reports', 'routes/ops-reports.tsx'),
      route('reports/:kind/:id', 'routes/ops-report.tsx'),
      route('applications', 'routes/ops-applications.tsx'),
      route('applications/:id', 'routes/ops-application.tsx'),
      route('entitlements', 'routes/ops-entitlements.tsx'),
      route('feedback', 'routes/ops-feedback.tsx'),
      route('feedback/:id', 'routes/ops-feedback-detail.tsx'),
      route('support', 'routes/ops-support.tsx'),
      route('support/:id', 'routes/ops-support-request.tsx'),
      route('funnel', 'routes/ops-funnel.tsx'),
      route('audit', 'routes/ops-audit.tsx'),
      // CBT · OBT: 참여자 · 공개 검토 · 대기자
      route('access', 'routes/ops-access.tsx'),
      route('publications', 'routes/ops-publications.tsx'),
      route('publications/:id', 'routes/ops-publication.tsx'),
      route('waitlist', 'routes/ops-waitlist.tsx'),
      route('launch', 'routes/ops-launch.tsx'),
      route('media', 'routes/ops-media.tsx'), // Ops › Media (IA-22)
      route('media/jobs/:id', 'routes/ops-media-job.tsx'),
      route('quotes', 'routes/ops-quotes.tsx'),
      route('quotes/:id', 'routes/ops-quote.tsx'),
      route('orders', 'routes/ops-orders.tsx'),
      route('orders/:id', 'routes/ops-order.tsx'),
      route('suppliers', 'routes/ops-suppliers.tsx'),
      route('payments', 'routes/ops-payments.tsx'),
    ]),

    route('*', 'routes/not-found.tsx'),
  ]),

  // 짐작해서 치는 주소는 진짜 화면(/founding-creators)으로 — Studio 틀 밖에서 바로 보낸다
  route('studio/founding', 'routes/studio-founding.tsx', { id: 'studio-founding' }),
  route('studio/founding-creators', 'routes/studio-founding.tsx', { id: 'studio-founding-creators' }),

  ...prefix('studio', [
    layout('routes/studio-layout.tsx', [
      index('routes/studio.tsx'),
      route('projects', 'routes/studio-projects.tsx'),
      route('projects/new', 'routes/studio-project-new.tsx'),
      route('projects/:id', 'routes/studio-project.tsx'),
      route('projects/:id/tour', 'routes/studio-project-tour.tsx'), // 웹 투어 게시 미리보기 (MEDIA_LAB_V2) — 꺼져 있으면 404
      route('projects/:id/story', 'routes/studio-project-story.tsx'), // 전시 구성 (S03, CREATOR_SPACE_ENABLED) — 꺼져 있으면 404
      route('projects/:id/publish', 'routes/studio-project-publish.tsx'), // 게시 확인 (S04, CREATOR_SPACE_ENABLED) — 꺼져 있으면 404
      route('projects/:id/public', 'routes/studio-project-public.tsx'), // 공개 승인 (B05 · CBT)
      route('projects/:id/versions', 'routes/studio-versions.tsx'),
      route('projects/:id/versions/compare', 'routes/studio-compare.tsx'),
      route('stats', 'routes/studio-stats.tsx'),
      route('posts', 'routes/studio-posts.tsx'),
      route('posts/new', 'routes/studio-post-new.tsx'),
      route('posts/:id', 'routes/studio-post.tsx'),
      route('feedback', 'routes/studio-feedback.tsx'),
      route('instruction-reports', 'routes/studio-instruction-reports.tsx'),
      route('portfolio', 'routes/studio-portfolio.tsx'), // STUDIO_PORTFOLIO_PATH (lib/paths)
      route('portfolio/labels', 'routes/studio-portfolio-labels.tsx'), // QR 라벨 · 작가 카드 (CREATOR_SPACE_ENABLED) — 꺼져 있으면 404
      // 창작자 공간: 시리즈 편집 A04 · 전시 기록 X02 (:id가 new면 새로 만든다)
      route('portfolio/series/:id', 'routes/studio-series-edit.tsx'),
      route('portfolio/exhibitions/:id', 'routes/studio-exhibition-edit.tsx'),
      route('media', 'routes/studio-media.tsx'),
      route('media/new', 'routes/studio-media-new.tsx'),
      route('media/new/film', 'routes/studio-media-film-new.tsx'), // 영상 프리셋 고르기 (시안 7-10, MEDIA_LAB_V2)
      route('media/projects/:id/film', 'routes/studio-media-film.tsx'), // 프리셋 결과 (시안 7-11 ~ 7-13)
      route('media/projects/:id', 'routes/studio-media-project.tsx'), // Media Lab v2 (MEDIA_LAB_V2) — 꺼져 있으면 404
      route('media/projects/:id/check', 'routes/studio-media-project-check.tsx'),
      route('media/projects/:id/model', 'routes/studio-media-project-model.tsx'), // 모델 버전 바꾸기 (ML-119)
      route('media/projects/:id/export', 'routes/studio-media-project-export.tsx'), // Media Lab v2 내보내기 (MLX01 · MLX02 · MLM04)
      route('media/projects/:id/exports', 'routes/studio-media-project-exports.tsx'), // 이 프로젝트의 결과물 (MLS05)
      route('media/projects/:id/exports/:jobId', 'routes/studio-media-project-job.tsx'), // 작업 (MLS06a ~ d · MLM05)
      route('media/brands', 'routes/studio-media-brands.tsx'), // 브랜드 프리셋 (ML-105 · IA-14)
      route('media/:jobId', 'routes/studio-media-job.tsx'),
      route('import', 'routes/studio-import.tsx'),
      route('import/new', 'routes/studio-import-new.tsx'),
      route('import/new/:provider', 'routes/studio-import-source.tsx'),
      route('import/link', 'routes/studio-import-link.tsx'),
      route('import/history', 'routes/studio-import-history.tsx'),
      route('import/history/:jobId', 'routes/studio-import-detail.tsx'),
      route('import/:jobId', 'routes/studio-import-job.tsx'),
      route('import/:jobId/select', 'routes/studio-import-select.tsx'),
      route('import/:jobId/organize', 'routes/studio-import-organize.tsx'),
      route('import/:jobId/review', 'routes/studio-import-review.tsx'),
      route('import/:jobId/processing', 'routes/studio-import-processing.tsx'),
      route('import/:jobId/complete', 'routes/studio-import-complete.tsx'),
    ]),
  ]),
] satisfies RouteConfig;

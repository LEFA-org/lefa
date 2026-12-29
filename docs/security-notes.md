# 보안 메모 — 요청한 사람의 IP · 보안 헤더

## 요청한 사람의 IP (횟수 제한 · 방문자 키가 쓴다)

배포 구조: 인터넷 → Cloudflare → (터널 · nginx, 같은 서버의 루프백) → 웹 서버(`apps/web/server.mjs`) → API. 원본 서버는 바깥에서 직접 닿지 않는다(2026-12-04 확인: 80 · 443 · 3000 연결 안 됨).

- IP를 정하는 곳은 `apps/web/client-ip.mjs` 한 곳이다. 웹 서버가 API를 부를 때(프록시)와 화면(SSR)이 API를 읽을 때 모두 이 값 하나만 `x-forwarded-for`로 넘기고, 요청에 적혀 온 `x-forwarded-for` · `x-real-ip` · `forwarded` · `true-client-ip` · `cf-connecting-ip`는 지운다.
- 연결이 루프백이 아니면 소켓 주소만 믿는다. 루프백이면 Cloudflare가 덮어쓰는 `cf-connecting-ip`를 쓰고, 없으면 `x-forwarded-for`의 **마지막** 값을 쓴다. 첫 값은 요청한 사람이 쓸 수 있다(예전에는 이 값을 믿어서 횟수 제한을 피할 수 있었다).
- API는 웹 서버 뒤에만 둔다(`x-forwarded-for`의 첫 값을 믿는다).
- **전제**: 원본 서버가 Cloudflare 밖에서 직접 닿지 않을 것. 닿게 되면 `cf-connecting-ip`를 누구나 쓸 수 있으니, 그때는 Cloudflare 주소 대역만 받도록 nginx · 보안 그룹을 먼저 바꾼다.

## 보안 헤더

`apps/web/security-headers.mjs`가 모든 응답에 붙인다(운영 `server.mjs`, 개발 `vite.config.ts` 같은 값). API가 이미 정한 헤더는 덮지 않는다.

- `Content-Security-Policy`: 같은 출처 + data · blob 이미지 + YouTube · Vimeo 재생기, 설명서 PDF의 같은 출처 iframe. `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'self'`, 운영은 `upgrade-insecure-requests`. 스크립트의 `'unsafe-inline'`은 React Router의 시작 스크립트 때문이다 — nonce로 바꾸는 일은 남아 있다.
- `Strict-Transport-Security: max-age=15552000`(180일, includeSubDomains 없음 · preload 없음), `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`(카메라 · 마이크 · 위치 · 결제 끔), `Cross-Origin-Opener-Policy: same-origin-allow-popups`.
- 새 외부 출처(영상 사이트, 이미지 호스트 등)를 쓰게 되면 CSP에 먼저 넣는다. E2E는 개발 서버에서도 같은 CSP로 돌아서, 막히는 것은 "no page errors"에서 잡힌다.

## 입력 확인

- `/api/rpc/:module/:fn`: 이름 모양(`^[a-z0-9-]{1,40}$` · `^[A-Za-z][A-Za-z0-9]{0,60}$`)이 맞지 않으면 404, 본문이 인자 배열이 아니거나 16개를 넘으면 400.
- `/api/load/:name`: `__p`가 문자열 값의 JSON 객체가 아니면 400.
- 가입: 이미 있는 메일이어도 "이 정보로는 계정을 만들 수 없어요…"로 같은 문구, 새 계정을 만들 때와 같은 해시 시간을 쓴다. 로그인 · 재설정은 원래 계정 유무를 드러내지 않는다. (가입 결과가 로그인으로 이어지는 흐름이라 완전히 가리지는 못한다 — 가입 횟수 제한이 막는다.)

## 남은 것

- 공개 범위가 바뀔 수 있는 응답(`/files/media/*`의 공개 파일 · 3D 패키지 · 작품/프로필 공유 카드 · sitemap)은 `no-cache` + ETag예요(`lib/revalidate.ts`). 브라우저는 저장해 두되 쓸 때마다 다시 묻고, 바뀌지 않았으면 304(R2 읽기 없음), 비공개 · 게시 해제 · 삭제 뒤에는 404를 받아요. 대신 파일 요청마다 Worker 호출과 DB 확인이 한 번씩 늘어요. 배포 전에 받은 사본은 옛 `max-age`(최대 1시간, 카드 1일 + 7일)가 끝날 때까지 남아요. Cloudflare의 Browser Cache TTL은 "Respect Existing Headers"여야 해요(4시간으로 보이면 이 설정). Cache Rules로 이 주소들을 엣지에 캐시하지 않아요.
- 밖에 남는 사본은 앱이 지우지 못해요: 검색엔진 색인(Google Search Console의 삭제 요청, IndexNow), 메신저 · SNS의 링크 미리보기 캐시(각 사의 다시 긁기 도구). 모두 계정 · 키와 외부 전송이 필요해서 만들지 않았어요. 주소는 404와 `noindex`를 내고 sitemap에서 바로 빠져요.
- CSP 스크립트 nonce, Cloudflare 쪽 WAF · 봇 설정은 코드 밖이다.

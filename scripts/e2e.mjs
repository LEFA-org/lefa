// 지금 떠 있는 개발 서버에 E2E를 돌린다 (BASE_URL, 기본 http://localhost:3000). 시나리오는 e2e/scenarios.
// 개발 DB에 기대지 않으려면 pnpm e2e:isolated (전용 DB · 저장소 · 포트로 띄워서 돌린다)
await import('../e2e/run.mjs');

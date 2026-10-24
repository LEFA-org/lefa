# S2 UAT · 완료 조건

| 조건 (PRD S2 §9) | 상태 | 근거 |
|---|---|---|
| 창작자 오리지널 MOC 5개를 설명서+부품표로 발행 | ✅ | `pnpm db:seed` — 실제 API 흐름으로 5개 발행 (예인선·빵집·메카·로버·오두막) |
| 자동 파싱 샘플의 Part/Color/Quantity 합계가 BOM과 일치 | ✅ | `builds.test.ts` "auto-parsed model totals match…" (불일치 시 fail + 차이 상세) |
| PDF만 지원하는 작품은 '검증되지 않음' 정확히 표시 | ✅ | 작품 상세 '설명서 단계 검증: 검증되지 않음' 표시 + "PDF-only releases show … unknown" |
| WebGL 오류 시 갤러리와 설명서 조회 가능 | ✅ | Chrome `--disable-webgl --disable-3d-apis`에서 3D 폴백 문구, PDF 설명서 정상 렌더 |
| 발행 이후 BOM 수정은 새 릴리즈, 이전 파일 유지 | ✅ | "after publishing, BOM edits need a new release…" (DB 소유자 연결도 차단) |
| export 후 같은 버전 재가져오기 시 수량 동일 | ✅ | "export then re-import … identical" |
| 공개/배포 권리가 없는 첨부는 게시/다운로드 차단 | ✅ | "publish is refused atomically…", "separate scopes … revoking rights blocks downloads" |

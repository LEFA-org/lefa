// E2E 시나리오의 순서(ORDER)와 그것이 기대는 앞 시나리오(NEEDS). run.mjs와 병렬 실행(scripts/e2e-parallel.mjs)이 함께 읽는다.
// 새 시나리오는 여기 ORDER에 넣고, 앞 시나리오가 만든 상태를 쓰면 NEEDS에 적는다.

export const ORDER = ['01-explore-logged-out', '02-like-logged-out', '03-signup', '04-handle', '05-like-save-comment', '06-import-parts', '07-quote-options', '08-direct-sale', '09-pin-3d', '10-upload-publish', '11-new-project-view', '12-pin-notification', '13-photo-project', '14-verify-email', '15-reimport-parts', '16-publish-changes', '17-navigation', '18-delete-account', '19-import-merge', '20-links-welcome', '21-import-ai', '22-plan-purchase', '23-moderation', '24-collections-support', '25-studio-tools', '26-viewer-pins', '27-community', '28-studio-basics', '29-mobile-a11y', '30-auth-session', '31-language', '32-choose-colour', '34-build-mode', '33-plan-prep', '35-guide', '36-import-organize', '37-legal-pages', '38-stock-showcase', '39-handle-signup', '40-import-ungrouped', '41-getting-started', '42-post-toast', '43-import-big-archive', '44-organize-cover-post', '45-bulk-publish', '46-link-only', '47-external-links', '48-editor-tabs', '49-landing-seo', '50-portfolio', '52-media-lab', '53-analytics', '54-parts-check', '55-founding', '56-invites', '57-editor-leftovers', '58-refused-sync', '59-p0-import-source', '60-media-queue', '61-ops-funnel', '62-signup-existing', '63-litor-hidden', '64-work-tour', '65-media-projects', '66-media-public', '67-media-editor', '68-media-export', '69-media-quick', '70-media-editor-camera', '71-media-editor-text', '72-media-editor-scene', '73-studio-phone-notice', '74-media-no-samples', '75-media-audio', '76-media-model-upload', '80-w1a-viewer', '81-w1b-assets-video', '82-w1c-quick', '83-w1d-status-states', '84-replay-tutorial', '119-part-detail', '120-studio-words', '121-signup-language', '122-mobile-sweep-en', '122-mobile-sweep-ko', '122-mobile-sweep-ja', '123-plan-phone', '124-content-filter'];

// --only: 고른 시나리오 + 그것이 기대는 앞 시나리오(가입 · 계정 준비는 늘)
export const NEEDS = { '05-like-save-comment': ['03-signup'], '06-import-parts': ['03-signup'], '07-quote-options': ['06-import-parts'], '08-direct-sale': ['06-import-parts'], '09-pin-3d': ['03-signup', '04-handle'], '10-upload-publish': ['03-signup'], '11-new-project-view': ['10-upload-publish'], '12-pin-notification': ['09-pin-3d'], '13-photo-project': ['03-signup'], '14-verify-email': ['03-signup'], '15-reimport-parts': ['06-import-parts'], '16-publish-changes': ['03-signup'], '17-navigation': ['03-signup', '04-handle'], '19-import-merge': ['03-signup'], '21-import-ai': ['03-signup'], '22-plan-purchase': ['03-signup'], '23-moderation': ['03-signup'], '24-collections-support': ['03-signup'], '25-studio-tools': ['03-signup'], '26-viewer-pins': ['03-signup'], '27-community': ['03-signup'], '28-studio-basics': ['03-signup'], '29-mobile-a11y': ['03-signup'], '31-language': ['03-signup'], '32-choose-colour': ['03-signup'], '34-build-mode': ['03-signup'], '33-plan-prep': ['03-signup'], '35-guide': ['10-upload-publish'], '36-import-organize': ['03-signup'], '37-legal-pages': ['03-signup'], '38-stock-showcase': [], '39-handle-signup': [], '40-import-ungrouped': ['03-signup'], '41-getting-started': [], '42-post-toast': ['03-signup'], '43-import-big-archive': ['03-signup'], '44-organize-cover-post': ['03-signup'], '45-bulk-publish': ['03-signup'], '46-link-only': ['03-signup'], '47-external-links': ['03-signup', '04-handle'], '48-editor-tabs': ['03-signup'], '49-landing-seo': ['03-signup'], '50-portfolio': [], '52-media-lab': ['03-signup', '10-upload-publish'], '53-analytics': [], '54-parts-check': ['03-signup'], '55-founding': ['03-signup', '04-handle'], '56-invites': [], '57-editor-leftovers': ['03-signup'], '58-refused-sync': ['03-signup'], '59-p0-import-source': ['03-signup', '10-upload-publish'], '60-media-queue': ['03-signup', '10-upload-publish'], '61-ops-funnel': [], '62-signup-existing': [], '63-litor-hidden': ['03-signup'], '64-work-tour': [], '65-media-projects': ['03-signup', '10-upload-publish'], '66-media-public': [], '67-media-editor': ['03-signup', '10-upload-publish'], '68-media-export': ['03-signup', '10-upload-publish'], '69-media-quick': ['03-signup', '10-upload-publish'], '70-media-editor-camera': ['03-signup', '10-upload-publish'], '71-media-editor-text': ['03-signup', '10-upload-publish'], '72-media-editor-scene': ['03-signup', '10-upload-publish'], '73-studio-phone-notice': ['03-signup', '10-upload-publish'], '74-media-no-samples': [], '75-media-audio': [], '76-media-model-upload': ['03-signup'], '80-w1a-viewer': ['03-signup', '10-upload-publish'], '81-w1b-assets-video': [], '82-w1c-quick': ['03-signup', '10-upload-publish'], '83-w1d-status-states': ['03-signup', '10-upload-publish'], '84-replay-tutorial': [], '119-part-detail': ['03-signup'], '120-studio-words': ['03-signup'], '121-signup-language': [], '122-mobile-sweep-en': ['03-signup'], '122-mobile-sweep-ko': ['03-signup'], '122-mobile-sweep-ja': ['03-signup'], '123-plan-phone': ['03-signup'], '124-content-filter': ['03-signup', '04-handle'] };
// W1-E 품질 게이트 (85 접근성 · 언어, 86 지금 main에서 되는 수용 기준) — 늘 돈다.
// 84는 아직 합치지 않은 기능(모델 올리기 · 음원 · 동영상 장면 · 움직임 줄이기 CSS)의 최종 동작을 보는 수용 시나리오 — 합친 뒤 E2E_ACCEPTANCE_FULL=1로 켠다
ORDER.push('86-w1e-acceptance-main', '85-w1e-a11y-keyboard-i18n', '85-w1e-a11y-axe');
Object.assign(NEEDS, { '85-w1e-a11y-keyboard-i18n': ['03-signup', '10-upload-publish'], '85-w1e-a11y-axe': ['03-signup', '10-upload-publish'], '86-w1e-acceptance-main': [], '84-w1e-acceptance': [] });
if (process.env.E2E_ACCEPTANCE_FULL === '1') ORDER.push('84-w1e-acceptance');
// W2-1 Media Lab 퍼널 이벤트 · Ops › Funnel의 Media Lab (자기 계정을 만든다)
ORDER.push('90-media-funnel'); Object.assign(NEEDS, { '90-media-funnel': [] });
// W2B: Media Lab 결과를 계정에 보관하기
ORDER.push('91-media-outputs'); Object.assign(NEEDS, { '91-media-outputs': ['03-signup', '10-upload-publish'] });
// W2-3: 비율별 글자 자리 · 얼린 내보내기 판
ORDER.push('92-w2c-aspect-snapshot'); Object.assign(NEEDS, { '92-w2c-aspect-snapshot': ['03-signup', '10-upload-publish'] });
// W3-A 브랜드 프리셋 (ML-105)
ORDER.push('94-w3a-brand-presets'); NEEDS['94-w3a-brand-presets'] = [];
// W2D · Ops › Media (IA-22 · N-13 · S-1)
ORDER.push('93-w2d-ops-media'); NEEDS['93-w2d-ops-media'] = ['03-signup', '04-handle'];
// W3-E: 음악 비트 · 부품 묶음 회전 (ML-109 · ML-117)
ORDER.push('95-w3e-beats-rotate'); Object.assign(NEEDS, { '95-w3e-beats-rotate': ['03-signup', '10-upload-publish'] });
// W3-H: 부품 숨기기 · X-ray · 라벨 (ML-102) · 모델 버전 바꾸기 (ML-119)
ORDER.push('96-w3h-hide-xray-label-version'); Object.assign(NEEDS, { '96-w3h-hide-xray-label-version': ['03-signup'] });
// 구도: 모델 크기 · 글자 자리 (계획 3.1 · 3.2)
ORDER.push('97-frame-composition'); Object.assign(NEEDS, { '97-frame-composition': ['03-signup', '10-upload-publish'] });
// 영상 연출: 모델의 앞 고르기 (Quick Create · 편집기 Camera)
ORDER.push('98-front-picker'); Object.assign(NEEDS, { '98-front-picker': ['03-signup', '10-upload-publish'] });
// 영상 연출: 스타일 여섯 개 (Quick Create Style 줄 · 편집기 Scene 패널)
ORDER.push('100-style'); Object.assign(NEEDS, { '100-style': ['03-signup', '10-upload-publish'] });
// 영상 연출: 디렉터 (샷 계획 · 디테일 고르기 — 계획 3.2)
ORDER.push('99-director'); Object.assign(NEEDS, { '99-director': ['03-signup', '10-upload-publish'] });
// 영상 품질 점검: 망가뜨린 제목 · 짧은 엔딩을 점검 카드가 잡고 한 번에 고친다, 빈 프레임
ORDER.push('101-quality-check'); Object.assign(NEEDS, { '101-quality-check': ['03-signup', '10-upload-publish'] });
// Media Lab 엔딩 카드와 정직 규칙 (영상 연출 3.5)
ORDER.push('102-ending'); Object.assign(NEEDS, { '102-ending': ['03-signup', '10-upload-publish'] });
// 영상 엔딩의 짧은 주소 /r/<slug> (ML-106)
ORDER.push('103-short-link'); Object.assign(NEEDS, { '103-short-link': ['03-signup', '10-upload-publish'] });
// 편집기 D5 썸네일 엔진 (시드의 공개 3D 샘플로 템플릿 8개 그림)
ORDER.push('116-d5-thumbs'); Object.assign(NEEDS, { '116-d5-thumbs': [] });
// Media Lab 편집기 한 화면 (D5 껍데기 — Template · Fine-tune)
ORDER.push('110-editor-shell'); Object.assign(NEEDS, { '110-editor-shell': ['03-signup', '10-upload-publish'] });
// Media Lab D5: 편집기 위 내보내기 패널 (ED09 · ED09b · ED10 · EDM05)
ORDER.push('111-export-panel'); Object.assign(NEEDS, { '111-export-panel': ['03-signup', '10-upload-publish'] });
// Media Lab D5: 템플릿 갤러리와 전환 UX (ED01 · ED04 · ED11b · EDM01)
ORDER.push('112-template-gallery'); Object.assign(NEEDS, { '112-template-gallery': ['03-signup', '10-upload-publish'] });
// Media Lab D5: Template 모드의 "Make it yours" (ED01 · ED02 · ED03 · EDM02/03)
ORDER.push('113-make-it-yours'); Object.assign(NEEDS, { '113-make-it-yours': ['03-signup', '10-upload-publish'] });
// 남은 영어 점검: 한국어 쿠키로 미디어 화면을 돌고 라틴 문자열을 뽑는다 (ko 카탈로그 안내막대)
ORDER.push('117-ko-words'); Object.assign(NEEDS, { '117-ko-words': ['03-signup', '10-upload-publish'] });
// 3D 뷰어 테두리 (Edges): 주인 기본값 · 이 기기에 기억 · 키보드 · axe · 휴대폰 시트
ORDER.push('118-viewer-edges'); Object.assign(NEEDS, { '118-viewer-edges': ['03-signup', '10-upload-publish'] });
// 처음 온 사람의 빈 Explore · Media Lab 혜택의 "Coming soon" (QA)
ORDER.push('130-explore-first-visit', '131-media-benefits-soon'); Object.assign(NEEDS, { '130-explore-first-visit': [], '131-media-benefits-soon': [] });
// 엔딩 문구 · 안전영역 설계 맞춤 (W2-D): 샘플 원작자 크레딧 줄이 안전영역 안 맨 아래
ORDER.push('132-conform-credit'); NEEDS['132-conform-credit'] = ['03-signup'];
// 웹 투어 게시 · 관람 (Media Lab v3.1 — 시드 계정을 쓰고 작업 · 포인트는 DB에 심는다)
ORDER.push('133-web-tour'); NEEDS['133-web-tour'] = [];

// Media Lab Quick "Camera": 컷마다 시작 · 끝 시점, 미리보기를 끌어 정하기 (편집기 D10 · CAM01~07 · CAMM01~04 — D9 "Camera path"를 바꿨다)
ORDER.push('141-camera-path'); Object.assign(NEEDS, { '141-camera-path': ['03-signup', '10-upload-publish'] });
// Media Lab 미리보기 글자 옮기기 · 지우기 (슬라이스 TM — 가이드는 가이드로만)
ORDER.push('142-text-move'); Object.assign(NEEDS, { '142-text-move': ['03-signup', '10-upload-publish'] });

// 진짜 변환 · 부품 목록: 실제 .mpd를 올려 3D · 부품 목록 · 내보내기가 파일에서 센 값과 같은지 (P1)
ORDER.push('125-model-parts-real'); Object.assign(NEEDS, { '125-model-parts-real': ['03-signup', '04-handle'] });

// Media Lab 만들기 둘러보기: 편집기 위 막대의 ?가 9단계(휴대폰 5단계)를 비춘다 (E2E_TOUR_AUTO=1이면 처음 열 때 저절로도)
ORDER.push('127-media-tour'); Object.assign(NEEDS, { '127-media-tour': [] });
// Media Lab 서브모델별 조립 방향 (슬라이스 W2-C): Build 줄 · 목록 · Fine-tune Model 탭
ORDER.push('140-submodel-directions'); Object.assign(NEEDS, { '140-submodel-directions': ['03-signup', '10-upload-publish'] });
// Media Lab 템플릿 통합 A: 시네마틱 쇼케이스 "Build the model first" · 이름만 말하는 토스트 · 옛 프로젝트 안내 (한 번만)
ORDER.push('143-tplmerge'); Object.assign(NEEDS, { '143-tplmerge': ['03-signup', '10-upload-publish'] });
// Media Lab 템플릿 통합 C: 설명서 홍보의 끝 글 = 설명서 링크 (Closing line을 보통 글 항목으로 · Add my instructions link · 미리보기에서 고치기 · 옮기기 · 지우기)
ORDER.push('145-instructions-link'); Object.assign(NEEDS, { '145-instructions-link': ['03-signup', '10-upload-publish'] });
// Media Lab 템플릿 통합 B: 모델 투어 — Auto 배치 · 클로즈업 1~3 · 가까이 볼 곳 고르기 · 클로즈업으로 시작 · 옛 Detail Shorts 프로젝트 안내
ORDER.push('144-model-tour'); Object.assign(NEEDS, { '144-model-tour': ['03-signup', '10-upload-publish'] });
// Media Lab Fine-tune 타임라인 조작 (슬라이스 A): 줄 잠금 · 숨김 · 클립 메뉴 · 복제 · 복사/붙여넣기 · 리플 · 앞/뒤 자르기 · 마커 · 단축키 시트
ORDER.push('146-media-timeline'); Object.assign(NEEDS, { '146-media-timeline': ['03-signup', '10-upload-publish'] });
// Media Lab Fine-tune 글자 모양 · 움직임 · 글자 카드 (슬라이스 C): Looks · 글꼴 · 미리보기 = 내보낸 프레임 · In/Out/Loop · 글자 카드 · 휴대폰 시트
ORDER.push('147-media-text-style'); Object.assign(NEEDS, { '147-media-text-style': ['03-signup', '10-upload-publish'] });
// Media Lab Fine-tune 슬라이스 B: 미리보기에서 직접 조작 (손잡이 · 크기 · 회전 · 붙기 · 툴바 · 키보드 · 폰)
ORDER.push('148-media-direct'); Object.assign(NEEDS, { '148-media-direct': ['03-signup', '10-upload-publish'] });
// Media Lab 글자는 모델 위에 얹힌다: 글자를 옮겨도 모델의 크기 · 자리와 미리보기 크기가 그대로 · 내보낸 그림에서도 글자가 모델 위 (Template · Fine-tune · 폰)
ORDER.push('149-text-over-model'); Object.assign(NEEDS, { '149-text-over-model': ['03-signup', '10-upload-publish'] });
// Media Lab Quick "Camera" 직접 조작 (OrbitControls의 느낌): 끌면 모델 둘레를 같은 거리로 돈다 · 관성 · 휠 · 옮기기 · 맞추기 · 키보드 · 폰 핀치 · 수치 · 안내문 없음
ORDER.push('149-camera-orbit'); Object.assign(NEEDS, { '149-camera-orbit': ['03-signup', '10-upload-publish'] });
// Media Lab 부드러운 재생: 조립 미리보기 · 설명서 홍보의 카메라는 컷을 넘어 하나의 턴테이블 (일정한 각속도 · 같은 고도)
ORDER.push('151-smooth-motion'); Object.assign(NEEDS, { '151-smooth-motion': ['03-signup', '10-upload-publish'] });
// Media Lab Quick "Camera" 도크 (D15 옵션 C): 영상 밑 한 줄 · 시작/끝 점 · 아이콘 단추 셋 · 한 번만 보이는 안내 · 영상 크기는 도크가 열릴 때 한 번만 · 폰 시트
ORDER.push('152-camera-dock'); Object.assign(NEEDS, { '152-camera-dock': ['03-signup', '10-upload-publish'] });
// Media Lab 실물 창작자 P0 (사진 · 영상 입력 안정화): HEIC 거절 안내 · MOV 받기 · HEVC 알림 · 큰 사진 6장 내보내기가 같은 크기 · 같은 모습 (다크 · 라이트 · 390px)
ORDER.push('156-media-physical-input'); Object.assign(NEEDS, { '156-media-physical-input': [] });
// Media Lab Fine-tune 슬라이스 D · 전환 (효과 칩 · 방향 · 길이 · 타임라인 블록 · 모든 전환에 적용 · 휴대폰 시트)
ORDER.push('153-media-ft-transitions'); Object.assign(NEEDS, { '153-media-ft-transitions': [] });
// Media Lab Fine-tune 슬라이스 D · 음악 줄 (파형 · 볼륨 선과 점 · 페이드 손잡이 · 미리보기 = 내보내기의 소리 일정 · 휴대폰 시트)
ORDER.push('154-media-ft-audio'); Object.assign(NEEDS, { '154-media-ft-audio': [] });
// Media Lab 실물 창작자 P1 (D16): 작품의 Build Log 사진으로 Build Timelapse · Before & After (Media New 카드 · 편집기 묶음 · Day 글자 · 사진 순서 · 미리보기 = 내보내기 · 휴대폰)
ORDER.push('155-media-physical-p1'); Object.assign(NEEDS, { '155-media-physical-p1': [] });
// Media Lab 실물 창작자 P2 (D17): Detail Reveal(점 찍기 · 끌기 · Zoom level · Hold time · 3개 한도 · 미리보기 = 내보내기) · Final Brick(영상 Speed · 소리 흐림 · 한 줄 + Speed up to fit · 마지막 벽돌 느리게 · Credit line) · Fine-tune Speed · 휴대폰
ORDER.push('157-media-physical-p2'); Object.assign(NEEDS, { '157-media-physical-p2': [] });
// Media Lab 실물 창작자 P3 (D18): Technique Tutorial(단계 · 설명 · 부품 칩 · 순서 · 8개 한도 · 번호 모양 · 시간 · Ending · 크레딧 시작 칩) · Photo carousel(슬라이드 이동 · Carousel 내보내기: 받은 zip 안의 PNG 10개와 크기 · 이미지 1개만 센다 · 서버에 올리지 않는다 · 미리보기 = 슬라이드) · 휴대폰
ORDER.push('158-media-physical-p3'); Object.assign(NEEDS, { '158-media-physical-p3': [] });
// Media Lab 실물 창작자 "How to shoot" (D19): Media New의 한 줄 팁과 Quick의 Shooting tips 단추가 같은 안내를 연다 (여섯 템플릿 · 칩 · 대화상자 접근성 · 팁 닫기가 이 브라우저에 남고 localStorage가 막혀도 동작 · 휴대폰 시트 · ko/ja 글 넘침 없음 · axe 라이트/다크)
ORDER.push('159-media-physical-howto'); Object.assign(NEEDS, { '159-media-physical-howto': [] });
// 모든 화면 훑기: 라우터의 화면을 하나도 빼지 않고 맞는 로그인 상태로 열어 오류 · 실패한 요청 · axe · 휴대폰 가로 스크롤을 본다 (표: e2e/route-smoke-table.mjs, CI 검사: apps/api/test/route-smoke-table.test.ts).
// 시드 계정(alex · samples)에 컬렉션 · 견적 · 주문 같은 고정물을 만들고 가입 계정으로 Founding 신청을 내므로 맨 뒤에 둔다 (앞 시나리오가 "비어 있음"을 가정하지 않게)
ORDER.push('160-route-smoke'); Object.assign(NEEDS, { '160-route-smoke': ['03-signup', '04-handle'] });
// Studio IA v2 · S3 진입 배선: 만들기 메뉴 넷 · 새 작품은 사진·3D 탭 · Works 머리의 Upload model version · 가져오기 화면에서 Works · 계정 메뉴의 Studio · 가져오기 완료 주 단추 · 휴대폰 서랍에 알림 줄 없음 (자기 계정을 만든다)
ORDER.push('161-studio-entry'); Object.assign(NEEDS, { '161-studio-entry': [] });
// Studio IA v2 사진·3D 탭 (S4): 162 데스크톱(빈 상태 · 고르기 ≠ 표지 · 순서 세 길 · COVER_CHANGED · 표지 빼기 확인 · 3D 렌더 표지와 버전 유지), 163 휴대폰 390px(사진 한 장으로 공개 · Media Lab 없이 · axe · 44px)
ORDER.push('162-showcase-tab', '163-showcase-phone'); Object.assign(NEEDS, { '162-showcase-tab': ['03-signup'], '163-showcase-phone': ['03-signup'] });
// Studio IA v2 빠른 편집 (S5): Touch up 옆 패널 · 휴대폰 아래 시트 — 취소하면 사진 · 순서 그대로(인수 테스트 2) · 키보드 · 비교 · 1:1 적용(같은 자리 · 표지 그대로) · 원본으로 · ⋯에서 표지 다듬기 · axe · 44px
ORDER.push('164-showcase-quick-edit'); Object.assign(NEEDS, { '164-showcase-quick-edit': ['03-signup'] });
// Studio IA v2 S6: 작품에서 Media Lab으로 (Setup부터 · 주소만으로는 아무것도 만들지 않음 · 고른 사진만 · 남의 것 · 모르는 값은 버림 · 목록의 작품 필터 · v2 꺼짐 안내는 E2E_MEDIA_V2=0) — 자기 계정을 만든다
ORDER.push('165-media-entry'); Object.assign(NEEDS, { '165-media-entry': [] });
// Studio IA v2 S7: Media Lab 왕복 (작품에서 고른 사진으로 편집 · 취소하면 자리 복원 · ← 작품 · 결과 저장 → 갤러리에 추가 · 다시 적용해도 하나 · 표지로 사용은 맨 앞 · 공개본은 그대로 · 이어서/새로 · 결과를 지울 때 작품에 쓰인 수 · 휴대폰 · 꺼짐은 E2E_MEDIA_V2=0) — 자기 계정을 만든다
ORDER.push('166-media-round-trip'); Object.assign(NEEDS, { '166-media-round-trip': [] });
// Studio IA v2 S8 인수 (스펙 §9 · 9 · 10): 플래그 조합(E2E_MEDIA_V2=0 · E2E_MEDIA_LAB=0으로 다시) · 구형 북마크 · 렌더 실패 · 한도 소진 · 권한 상실에서 막다른 링크 · 남의 자료 없음, 진입 주소 새로고침은 아무것도 만들지 않음 — 자기 계정을 만든다
ORDER.push('167-ia-acceptance'); Object.assign(NEEDS, { '167-ia-acceptance': [] });
// 작품 화면 개요 탭의 제작 기록 카드 (D23): 기본 정보 아래 · progress 글만 센다 · 쓰기 단추 위계(기록 있음 = 보조, 빈 상태 = 주) · 쓰기 / 모두 보기 주소 · 휴대폰 390px 전체 폭 단추 · axe 라이트/다크 · 44px — 자기 계정을 만든다
ORDER.push('168-studio-buildlog'); Object.assign(NEEDS, { '168-studio-buildlog': [] });

// Media Lab 이미지 모드 (FT-MI-A1 · A1b · AM1 · B1 · C1): Type 단계 · 사진 한 장 · 길이 없음 · 타임라인 없는 편집기 · 글자는 프레임 0 · PNG가 설정한 크기 그대로 · 영상 흐름 그대로 · axe 라이트/다크 · 390px (자기 계정을 만든다)
ORDER.push('169-media-image'); Object.assign(NEEDS, { '169-media-image': [] });

// Media Lab 이미지 모드 글자 패널 (FT-MI-T0~T3b · TM1): 글자 레이어를 고르면(캔버스 · Layers 같은 선택) 오른쪽 칸이 글자 패널 · 글꼴 목록 · 굵기 · 크기 · 색(견본 · 색 번호 · 대비 안내 · 브랜드 색) · 저장 · PNG에 반영 · ko/ja · axe · 휴대폰 시트 (자기 계정을 만든다)
ORDER.push('170-media-image-text'); Object.assign(NEEDS, { '170-media-image-text': [] });

// Media Lab 이미지 모드 보정 (D26 FT-MI-R0~R4b · RM1): Look 자리가 Retouch · 타일 8개(사용자의 사진) · Vignette가 미리보기 가장자리를 어둡게(픽셀) · 세기 · 되돌리기 · Original이 필드를 지움 · 저장 · 새로고침 · 내보낸 PNG에도 같은 보정 · Details의 배경 · 조명 · 3D 소스 · ko/ja · axe · 휴대폰 시트 (자기 계정을 만든다)
ORDER.push('171-media-image-retouch'); Object.assign(NEEDS, { '171-media-image-retouch': [] });

// Media Lab 이미지 모드 시점 (View): 3D 소스의 Details에 각도 칩 3개 · 크기 슬라이더 · 미리보기 픽셀과 저장된 카메라가 바뀜 · 되돌리기 · 새로고침 · 사진 이미지와 3D 영상에는 없음 · ko/ja · axe · 휴대폰 시트 (자기 계정을 만든다)
ORDER.push('172-media-image-camera'); Object.assign(NEEDS, { '172-media-image-camera': [] });

// Media Lab 브랜드 엔딩 크레딧 (D27 FT-MI-O0~O3c · OM1 · OM1b): 내보내기 패널의 Ending 묶음(기본 켬 · 내 로고는 브랜드 로고가 있을 때만 · 57초 넘으면 꺼짐 + 이유) · 끝까지 내보낸 영상이 몸 + 3초이고 · 공개 작품이면 카드에 링크 줄이 있고 마지막 프레임이 카드 그림과 같음 · 끄면 길이 그대로 · 라이트 카드 · 완료 화면 캡션(공개 작품일 때만 3D 주소 줄) · Copied · ko/ja · axe · 휴대폰 (자기 계정을 만들고, 라이트 카드 · 주소 줄은 공유 계정의 공개 3D 작품 E2E Car로)
ORDER.push('173-media-outro'); Object.assign(NEEDS, { '173-media-outro': ['03-signup', '04-handle', '10-upload-publish'] });

// Media Lab 템플릿 개편 S2 (FT-TV3 F1~F8 · 폰 F1m~F8m): 갤러리 3D/사진 구역 · 목적 칩 · 호버한 카드 한 장만 움직임 · reduced motion 정지 · 카드 자세히 · Make it yours 5묶음 · Mood가 direction.atmosphere를 저장하고 템플릿을 바꿔도 남음 · Feel · 폰 탭 5개 · axe 라이트/다크 · 390px · 플래그 꺼짐(E2E_TPL_V3=0)은 지금 화면 그대로 (자기 계정을 만들지 않는다 — 10-upload-publish의 E2E Car)
ORDER.push('174-media-tpl-shell'); Object.assign(NEEDS, { '174-media-tpl-shell': ['03-signup', '04-handle', '10-upload-publish'] });
// Media Lab 템플릿 개편 S3 — Exploded View(MEDIA_TEMPLATES_V3 켬): 공개 화면 · 10초 프로젝트 · 프레임이 벌어졌다 돌아옴 · 내보내기 끝까지 · axe 라이트 · 다크 · 390px
ORDER.push('175-media-tpl-exploded'); Object.assign(NEEDS, { '175-media-tpl-exploded': ['03-signup', '10-upload-publish'] });

// Media Lab 프레임 후처리 (S6 · 비네트 · 그레인): snapshot.post가 미리보기 캔버스와 내보낸 PNG에 같게 그려짐 · post 없음/0 = 같은 픽셀 · 같은 프레임 = 같은 그레인(새로고침 · 스크럽) · 다른 프레임 = 다른 그레인 · 미리보기를 막는 층 없음 (자기 계정을 만든다)
ORDER.push('179-media-post'); Object.assign(NEEDS, { '179-media-post': [] });


// Media Lab 템플릿 개편 S4 · Infinite Loop (MEDIA_TEMPLATES_V3): 갤러리 카드 → 6초 프로젝트 · Make it yours의 Loop 묶음(Variant 셋이 미리보기 그림 · 장면 이름을 바꾸고 길이는 6초 그대로 · Loop check · 되돌리기) · 내보내기 패널의 엔딩 기본 꺼짐 + 안내 · 이음새 체크리스트 · 엔딩을 켜면 경고 · 내보내기 시작 · ko · axe 라이트/다크 · 휴대폰 390px (자기 계정을 만든다)
ORDER.push('178-media-tpl-loop'); Object.assign(NEEDS, { '178-media-tpl-loop': [] });
// Media Lab 이벤트 효과음 (S8): 효과음을 켜면(direction.sfx) 내보낸 영상에 소리 트랙이 생기고 길이가 영상과 같다 · 끄면(기본) 소리 트랙이 없다 (공유 계정의 E2E Car로)
ORDER.push('180-media-sfx'); Object.assign(NEEDS, { '180-media-sfx': ['03-signup', '04-handle', '10-upload-publish'] });

// Media Lab 템플릿 개편 S10 · Satisfying Build (MEDIA_TEMPLATES_V3): 갤러리 카드 → 12초 · 장면 셋(Burst · Build · Complete) · 첫 프레임이 모델 전체 · 끝이 처음 구도 · Variant(Rain · Magnetic)가 그림을 바꿈 · 내보내기 확인 목록의 순서 안내 · 끝까지 내보내기(12초 · 소리 트랙) · axe · 390px
ORDER.push('182-media-tpl-build'); Object.assign(NEEDS, { '182-media-tpl-build': [] });
// Media Lab 템플릿 개편 S14 · Build Story (MEDIA_TEMPLATES_V3): 카드 → 25초 · 장면 셋 · 조립 트랙이 실제 단계 순서 · 선택(단계 번호 · 앞 부품 반투명 · 멈춤)은 기본 꺼짐이고 켜면 direction.story · 내보내기(25초 + 엔딩 · 소리 트랙) · axe 라이트 · 다크 · 휴대폰 390px · 44px
ORDER.push('183-media-tpl-story'); Object.assign(NEEDS, { '183-media-tpl-story': [] });
// Media Lab 템플릿 개편 S9 · Cinematic (MEDIA_TEMPLATES_V3): 카드 → 18초(프레임 0~539) · First glimpse로 시작 Hero reveal · Signature로 끝 · 조립 장면 없음 · 첫 프레임이 Hero reveal보다 어둡다 · Mood 셋(DB의 direction.atmosphere)이 배경 · 후처리 · 미리보기 그림을 바꾼다 · 내보내기 mp4 18초 + 효과음 소리 트랙 · axe 라이트/다크 · 휴대폰 390px (공유 계정의 E2E Car로)
ORDER.push('181-media-tpl-cinematic'); Object.assign(NEEDS, { '181-media-tpl-cinematic': ['03-signup', '10-upload-publish'] });
ORDER.push('195-media-lens'); Object.assign(NEEDS, { '195-media-lens': ['03-signup', '10-upload-publish'] });
// Media Lab 템플릿 개편 S12 · Detail Edit (MEDIA_TEMPLATES_V3): 카드 → 9초 · 컷 여덟(전역 최소 장면 길이 0.5초) · 글자 줄 숨김 · 끝 프레임이 첫 프레임으로 이어짐 · Mood · Feel · 내보내기(9초 + 엔딩 · 소리 트랙) · axe · 390px
ORDER.push('188-media-tpl-detail'); Object.assign(NEEDS, { '188-media-tpl-detail': [] });
// Photo Mode 촬영 화면 S-D (PHOTO_MODE): 사진·3D의 'Shoot from this angle' → 촬영 · 설정 · 접사 · 저장 실패와 다시 저장 · 꺼짐이면 옛 화면 · axe 라이트 · 다크 · 휴대폰 390px · 44px
ORDER.push('200-photo-shoot'); Object.assign(NEEDS, { '200-photo-shoot': ['03-signup', '04-handle'] });
ORDER.push('203-showcase-sections'); Object.assign(NEEDS, { '203-showcase-sections': ['03-signup', '04-handle'] }); // 사진·3D 탭의 두 구역 (D31)

// Media Lab 이미지 모드 조명 (F-L1~F-Lm2): 3D 소스의 Details에 프리셋 · 밝기 0%~300% · 빛 방향 · 조명 되돌리기 · 미리보기 픽셀 · 저장된 environment.lighting · 내보낸 PNG가 미리보기와 같은 조명 · 되돌리기 · 새로고침 · ko/ja · axe · 휴대폰 시트 (자기 계정을 만든다)
ORDER.push('199-media-image-light'); Object.assign(NEEDS, { '199-media-image-light': [] });
// Photo Mode 작품에 사용 · 촬영한 사진 S-E (PHOTO_MODE): 대표로 사용(S4 비교 · 카드 비율) · 촬영한 사진(S5) · 두 장 추가 · 중복 제외 · 대표 교체 · 다른 탭 재비교 · 공개 작품 편집본 안내 · 삭제 가드 · 이전 버전 사진 · shot= · axe · 390px · 44px
ORDER.push('201-photo-apply'); Object.assign(NEEDS, { '201-photo-apply': ['03-signup', '04-handle'] });
// Photo Mode를 Media Lab 이미지에서도 (D30 · PHOTO_MODE + MEDIA_LAB_V2): 어떻게 만들까요? → 촬영(네 가지 화면비, 4:5) → 결과 두 갈래 → 미디어 랩에서 편집 → 편집기 카드 → 다시 촬영해도 글자 유지 → 작품에 사용 · 3D 없는 작품 안내 · 꺼짐이면 옛 화면 · axe · 390px · 44px
ORDER.push('202-photo-medialab'); Object.assign(NEEDS, { '202-photo-medialab': ['03-signup', '04-handle'] });
// 구매 계획의 "BrickLink에서 구매 준비" 서랍 (D38 S4): 요약 단추 → 옆 서랍(폰은 시트) · 파일 고르기 · Wanted List 받기 · 닫기 · 포커스 복귀 · axe · 390px · 44px
ORDER.push('204-parts-fewest'); Object.assign(NEEDS, { '204-parts-fewest': ['03-signup', '04-handle'] });
// Parts 탭 "가격 계산" 필터 (D37): 한 버튼 → 팝오버(폰은 시트) · 기준/상태 라디오 · 줄별 새것/중고 · 전부 바꾸기 확인 · 수량 부족은 평균으로 · axe · 390px · 44px
ORDER.push('205-parts-plan'); Object.assign(NEEDS, { '205-parts-plan': ['03-signup', '04-handle'] });
ORDER.push('206-parts-studio-d38'); Object.assign(NEEDS, { '206-parts-studio-d38': ['03-signup', '04-handle'] });
// 개인 구매 계획 화면 (D38 S2): 요약 하나 · 내 부품 스위치 · 금액이 달라진 이유(합이 정확히 맞을 때만) · 5열 표 · 줄 펼침 · 전부 보유 · 재고 확인 실패 · axe · 390px · 44px
ORDER.push('210-parts-plan-d38'); Object.assign(NEEDS, { '210-parts-plan-d38': ['03-signup', '04-handle'] });
// 구매 목록 내보내기 대조 (D38 S4): 받기 전 확인 = 표 · "확인한 항목만" 직접 골랐을 때만 번호 미확인 줄을 빼고 서랍과 파일 끝 메모에 적는다 · 두 파일의 합 = 전체, 겹침 없음 · 가격 없는 줄 포함 · axe · 390px
ORDER.push('211-parts-export-d38'); Object.assign(NEEDS, { '211-parts-export-d38': ['03-signup', '04-handle'] });
ORDER.push('212-parts-savings-d38'); Object.assign(NEEDS, { '212-parts-savings-d38': ['03-signup', '04-handle'] });
// Media Lab 배경 사진 (environment.backgroundImage): 올리기 · 어둡게 · 맞춤 · 확대 · 위치 · 밝기 · 지우기 · 미리보기 = 내보내기 화소 · 모델 빛은 그대로 · ko/ja · axe · 휴대폰 390px · 44px
ORDER.push('213-media-bgphoto'); Object.assign(NEEDS, { '213-media-bgphoto': [] });
// Media Lab 영상 길이 (Auto · 목표 · Manual): 마법사에 길이 칩 없음 · Length 칩이 길이를 바꾸고 snapshot.length에 저장 · 직접 입력 · Full Build · 손으로 고치면 Manual · 내보내기는 90초를 막지 않고 큰 값에서 안내 · axe · 390px · 44px (자기 계정을 만든다)
ORDER.push('214-media-length'); Object.assign(NEEDS, { '214-media-length': [] });
// Media Lab Exploded Assembly · Dynamic Assembly 화면: 두 템플릿 · 분해 거리 · 끝에서 흩어지기 · 장면 속성 조립 방식(종류 · 설정 · Undo) · 내보내기 길이 · axe · 390px · 44px · ko/ja (자기 계정을 만든다)
ORDER.push('217-media-tplseq'); Object.assign(NEEDS, { '217-media-tplseq': [] });

// Media Lab 템플릿 반복 미리보기 (고르기 전에 보는 짧은 반복 재생): 로그아웃 공개 목록 · 상세에서 샘플 모델로 실제 프레임이 움직이고(두 시점 화소 차이) · 보이는 카드만 · 동시에 둘까지 · WebGL 컨텍스트 상한 · 멈춤 · 재생 · 탭 숨김 · 움직임 줄이기(재생 단추 한 바퀴) · 그리지 못하면 정지 그림 · axe 라이트 · 다크 · 390px · 44px
ORDER.push('216-media-tplpreview'); Object.assign(NEEDS, { '216-media-tplpreview': [] });
ORDER.push('218-media-showcase-follow-frames'); Object.assign(NEEDS, { '218-media-showcase-follow-frames': [] });
// 작품 편집기 "Log & posts"(기록·게시물) 탭 (work-feed): 사진 · 제작 기록 · 게시물을 한 목록에 · 상태 칩 · 필터 · 줄 → 편집 화면 / 사진 탭 · 빈 상태 · 더 보기 · ko/ja · axe · 390px · 44px (자기 계정을 만든다)
ORDER.push('219-work-feed'); Object.assign(NEEDS, { '219-work-feed': [] });
// 제작 기록 → 글 화면: 사진 없는 제작 기록(3D 모델 붙음)을 누르면 3D 댓글이 아니라 글이 열린다 · 개요 줄 단추 "Read post" · 3D 댓글은 자기 단추에서만 (공식 샘플 작품에 글을 달고 지운다)
ORDER.push('220-buildlog-opens-log'); Object.assign(NEEDS, { '220-buildlog-opens-log': [] });
// 구매 계획 3가지 비교 (SELLER_PLANS · 판매자 인지 S5): 카드 3장 · 판매자별 표 · 배송지 · 진행 줄 · 못 채운 부품 · 매장 링크 · 목록 복사 · 작품 Parts 탭 요약 · axe 라이트 · 다크 · 휴대폰 390px · 44px · 꺼짐이면 예전 화면
// 피드백 시스템: 어느 화면에서나 작성 창 · 유형별 안내 · 실패 뒤 다시 보내기 · 내 피드백 · 운영 대시보드 · 답변 · 상태 알림 · 재테스트 · axe 라이트/다크 · 390px · 44px
ORDER.push('270-feedback'); Object.assign(NEEDS, { '270-feedback': ['03-signup', '04-handle'] });
ORDER.push('231-seller-plans'); Object.assign(NEEDS, { '231-seller-plans': ['03-signup', '04-handle'] });
// 조립 재설계 S2 · 조립 템플릿 + 조립 스타일 (MEDIA_ASSEMBLY_V1 — E2E_ASM=1로 켠다): 갤러리의 3D 카드는 조립 · 모델 투어뿐 · 스타일(설명서처럼 · 퍼져서 모이기)이 미리보기 · 저장된 장면을 바꿈 · 되돌리기 · 내보내기 시작 · axe 라이트 · 다크 · 휴대폰 390px · 44px · 꺼짐(기본)이면 옛 갤러리 그대로
ORDER.push('250-media-assembly'); Object.assign(NEEDS, { '250-media-assembly': [] });
ORDER.push('252-media-assembly-chunks'); Object.assign(NEEDS, { '252-media-assembly-chunks': [] });
// Media Lab 내보내기 패널 → 글쓰기: 완료 화면의 "Write a post with it" 단추 셋 · 먼저 보관 · 결과가 붙은 새 글 화면(이미지 · 영상) · 작품 없는 프로젝트 · 샘플 거절 · axe 라이트/다크 · 휴대폰 390px · 44px
ORDER.push('240-media-to-post'); Object.assign(NEEDS, { '240-media-to-post': ['03-signup', '10-upload-publish'] });
// Media Lab 카메라 시작 · 끝 지점 (E2E_ASM=1 — 조립 템플릿의 후크 · 등장): 장면 줄 아래 · 미리보기를 돌려 정하기 · 키프레임 둘 + 표시 저장 · 시작에서 끝까지 한쪽으로 · 새로 고침 유지 · Go there · Back to auto · 되돌리기 · axe · 휴대폰 390px · 44px
ORDER.push('260-media-camera-ends'); Object.assign(NEEDS, { '260-media-camera-ends': [] });
// Media Lab v3.1 진입 흐름: 새로 만들기(추천 2개 · 모든 형식) · 올린 직후 제안 · 휴대폰 (자기 계정을 만든다)
ORDER.push('221-media-v31-entry'); Object.assign(NEEDS, { '221-media-v31-entry': [] });
// Media Lab 사진 편집 (PRD v3.1 R03): 자르기 · 확대 · 밝기 · 원본 비교 · 처음으로 · 잘림/흐려짐 안내와 고치기 · 내보낸 PNG = 미리보기 · ko/ja · axe 라이트 · 다크 · 390px · 44px (자기 계정을 만든다)
ORDER.push('281-media-photo-edit'); Object.assign(NEEDS, { '281-media-photo-edit': [] });
// 관람 포인트 · 다른 형식 만들기 (Media Lab v3.1): 그리기 · 순서 · 카드뉴스 → 영상(하나만, 순서 · 글 · 초점 그대로) · 따로 고치기 · 원본 다시 가져오기 · ZIP · ko/ja · axe · 390px · 44px (자기 계정을 만든다)
ORDER.push('282-media-viewpoints'); Object.assign(NEEDS, { '282-media-viewpoints': [] });
// Media Lab 저장 안전장치 (PRD v3.1 R06): 마지막 저장 시각 · 저장 실패 상태로 나갈 때 확인 · 작품 삭제 전 연결 작업 안내
ORDER.push('283-media-save-safety'); Object.assign(NEEDS, { '283-media-save-safety': [] });
// Media Lab v3.1 핵심 흐름: 사진 → 포인트 → 영상 → 웹 투어 게시 → 비로그인 열람 (자기 계정 · 작품을 만든다)
ORDER.push('284-media-v31-flow'); NEEDS['284-media-v31-flow'] = [];
// 저장 없이 게시 · 게시 중 작품의 새 버전 · 내려받기 끔 · Explore 거르기 유지
ORDER.push('290-private-leaks'); Object.assign(NEEDS, { '290-private-leaks': ['03-signup', '04-handle'] });
// 창작자 공간 QR 라벨 · 작가 카드: 시드 jun으로 PNG · PDF의 QR을 실제로 읽고 쪽 크기(mm)를 본다 (CREATOR_SPACE_ENABLED)
ORDER.push('293-creator-labels'); Object.assign(NEEDS, { '293-creator-labels': [] });
// 창작자 공간 · 시리즈와 전시: 만들기 → 공개 확인 → 방문자(비공개 작품은 빠진다) → 순서 바꾸기 → 전시 이력/관람 페이지 → 전시 모드 → 지우기 · axe · 390px (시드 계정)
ORDER.push('292-creator-series'); NEEDS['292-creator-series'] = [];
// 창작자 공간: 스토리 쇼케이스 (CREATOR_SPACE_ENABLED) — 시드 계정의 작품을 쓴다
ORDER.push('294-story-showcase'); NEEDS['294-story-showcase'] = [];
// 창작자 공간 › 작가 전시관 (A01 · A02, CREATOR_SPACE_ENABLED): 시드 계정 jun
ORDER.push('291-creator-gallery'); NEEDS['291-creator-gallery'] = [];

// 작업실 개편 자리 (각 갈래가 시나리오를 더할 때 ORDER.push): 295-studio-autosave (S01 · S02) · 296-journal (J01) · 297-publish-check (S04)
ORDER.push('297-publish-check'); NEEDS['297-publish-check'] = [];
// 작업실 작품 편집 (S02): 자동 저장 · 두 탭 충돌 · 저장 실패 복구 · 게시 중 작품의 공개본 유지 · 390px (시드 계정 sana)
ORDER.push('300-studio-autosave'); NEEDS['300-studio-autosave'] = [];
// 제작 일지 (J01, CREATOR_SPACE_ENABLED): 시드 계정 sana
ORDER.push('296-journal'); NEEDS['296-journal'] = [];
// 작업실 작품 목록 (S01, CREATOR_SPACE_ENABLED): 자기 계정을 만든다
ORDER.push('301-studio-list'); NEEDS['301-studio-list'] = [];
// 창작자 공간: 작품 화면의 구매 정보 (C01) — 시드 작품을 쓰고 되돌린다
ORDER.push('295-purchase-info'); NEEDS['295-purchase-info'] = [];
// 탐색 첫 화면 (E01) · 전역 만들기 (CREATOR_SPACE_ENABLED): 시드 계정 jun의 작품을 쓴다
ORDER.push('298-explore-home'); NEEDS['298-explore-home'] = [];
// 검색 E02 (CREATOR_SPACE_ENABLED): 시리즈 · 전시 탭, 주제 · 제작 방식 · 감상 방식 거르기 (시드 계정 jun)
ORDER.push('299-creator-search'); NEEDS['299-creator-search'] = [];
// Media Lab IA 남은 항목: 포인트 대체 설명 · 출력 전 작가명 · 워터마크 · 실패한 사진만 바꿔 다시 (자기 계정)
ORDER.push('310-media-rest'); NEEDS['310-media-rest'] = [];
// 전시 구성의 투어 블록 · 설계와 실물 (CREATOR_SPACE_ENABLED): 시드의 3D · 사진이 있는 작품에 웹 투어를 게시해 쓰고 되돌린다
ORDER.push('311-story-blocks'); NEEDS['311-story-blocks'] = [];
// 전시 구성에서 대표 이미지 · 시리즈 연결 · 미리보기 크기, 표현 목적 설명 (시드 계정 sana)
ORDER.push('312-story-edit'); NEEDS['312-story-edit'] = [];
// Media Lab 영상 프리셋 3종 (시안 7-10 ~ 7-13): 고르기 · 제작 다큐 · 이야기 · 전시 상영(실제 내보내기 1건). 자기 계정
ORDER.push('313-video-presets'); NEEDS['313-video-presets'] = [];
// 스토리 시작 흐름 (질문 3개 · 두 입구, CREATOR_SPACE_ENABLED): 시드 계정 sana의 사진으로 임시 작품을 만든다
ORDER.push('316-story-start'); NEEDS['316-story-start'] = [];
// 전시관 '소개와 철학' 구역: 인용문 · 소개 · 관심 주제 · 링크, 빈 칸 숨김 (CREATOR_SPACE_ENABLED, 시드 계정 jun)
ORDER.push('315-gallery-intro'); NEEDS['315-gallery-intro'] = [];
// 전시 포스터 (시안 7-20 · 7-21, CREATOR_SPACE_ENABLED): 전시 편집 → 양식 셋 · A3/A2 · 실제 크기의 PNG · PDF에서 QR 읽기 · 공개 작품만 · 공개 전에는 내려받기 없음 · axe · 390px
ORDER.push('314-exhibition-poster'); NEEDS['314-exhibition-poster'] = [];
// 작품 전용 랜딩 · 전시 모드 (CREATOR_SPACE_ENABLED · STORY_3D_ENABLED): 시드의 Gingerbread 버전을 빌린 임시 작품
ORDER.push('317-story-landing'); NEEDS['317-story-landing'] = [];
// CBT 접근 · 운영 화면 (FR-02 · 03 · 06). E2E_SERVICE_PHASE=CBT에서만 돈다
ORDER.push('370-cbt-access'); NEEDS['370-cbt-access'] = [];
// 작품 공개 설정(B05)과 CBT 공개 화면 (FR-03 · 04). E2E_SERVICE_PHASE=CBT에서만 돈다. 시드 계정 samples · sana · jun · ops
ORDER.push('380-publication'); NEEDS['380-publication'] = [];
// OBT 알림 신청 (P04 · FR-05): 신청 화면 · 철회와 재신청 · 모달과 시트. E2E_SERVICE_PHASE=CBT에서만 돈다. 자기 데이터를 만들고 지운다
ORDER.push('360-waitlist-form', '361-waitlist-manage', '362-waitlist-sheet'); Object.assign(NEEDS, { '360-waitlist-form': [], '361-waitlist-manage': [], '362-waitlist-sheet': [] });
// CBT 참여 신청 (CBT_APPLY_ENABLED · 시안 11 · 12): 신청 폼 → 접수 → 같은 메일 다시 → 메일의 상태 링크 → 철회 → 옛 링크는 만료, 홈의 입구. 켜진 모습은 E2E_SERVICE_PHASE=CBT, 꺼진 모습(새 신청만 404, 상태 확인 · 철회는 열림)은 E2E_CBT_APPLY=0
ORDER.push('363-cbt-apply'); NEEDS['363-cbt-apply'] = [];
// CBT 랜딩 (FR-01 · T12~T15): 스크롤 장면 · 신청 · 3D 실패. E2E_SERVICE_PHASE=CBT에서 랜딩을 보고, 그 밖에서는 / → /explore만 본다
ORDER.push('390-cbt-landing'); NEEDS['390-cbt-landing'] = [];
// 선택형 3D 스토리의 편집 화면 (CREATOR_SPACE_ENABLED · STORY_3D_ENABLED): 장면 저장 · 블록 연결 · 관람 순서 · 게시까지, 임시 작품
ORDER.push('318-story-editor'); NEEDS['318-story-editor'] = [];
// 저장한 3D 장면으로 영상 · 카드 만들기 (STORY_3D_ENABLED)와 작품의 담긴 시리즈 — 시드의 samples 작품을 빌린 임시 작품
ORDER.push('319-story-reuse'); NEEDS['319-story-reuse'] = [];
// Ops 새 화면(시안 v3): 382 = 틀 · Today · Jump · 휴대폰 서랍 · 옛 화면이 같은 틀 안에서, 383 = Testers · Applied(CBT 신청) · Inbox. 자기 데이터를 만들고 지운다. CBT에서도 돈다(E2E_SERVICE_PHASE=CBT → 테스터 주소)
ORDER.push('382-ops-today', '383-ops-people-inbox'); Object.assign(NEEDS, { '382-ops-today': [], '383-ops-people-inbox': [] });

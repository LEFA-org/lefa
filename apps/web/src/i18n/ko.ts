// ko: 묶음 파일을 합친다
import type { Catalog } from '.';
import { account } from './ko/account';
import { discover } from './ko/discover';
import { build } from './ko/build';
import { guide } from './ko/guide';
import { legal } from './ko/legal';
import { legalNotices } from './ko/legal-notices';
import { importing } from './ko/import';
import { parts } from './ko/parts';
import { plan } from './ko/plan';
import { project } from './ko/project';
import { shell } from './ko/shell';
import { studio } from './ko/studio';
import { links } from './ko/links';
import { landing } from './ko/landing';
import { portfolio } from './ko/portfolio';
import { founding } from './ko/founding';
import { media } from './ko/media';
import { mediaEditor } from './ko/media-editor';
import { mediaEditorText } from './ko/media-editor-text';
import { mediaPhoto } from './ko/media-photo';
import { analytics } from './ko/analytics';
import { invites } from './ko/invites';
import { editor } from './ko/editor';
import { ops } from './ko/ops';
import { mediaEditorScene } from './ko/media-editor-scene';

export const ko: Catalog = { ...shell, ...discover, ...project, ...studio, ...importing, ...account, ...parts, ...plan, ...build, ...guide, ...legal, ...legalNotices, ...links, ...landing, ...portfolio, ...founding, ...media, ...analytics, ...invites, ...editor, ...ops, ...mediaEditor, ...mediaEditorScene, ...mediaEditorText, ...mediaPhoto };
// Media Lab v2 Camera · Model 패널 (한 줄씩 덧붙인다)
import { mediaEditorCamera } from './ko/media-editor-camera';
Object.assign(ko, mediaEditorCamera);
// Media Lab v2 음원 올리기 · 되풀이 (한 줄씩 덧붙인다)
import { mediaAudio } from './ko/media-audio';
Object.assign(ko, mediaAudio);
// Media Lab v2 · 만든 뒤 파일 더하기 · 영상 장면 · Elements (W1B)
import { mediaW1b } from './ko/media-w1b';
Object.assign(ko, mediaW1b);
// Media Lab v2 · Quick Create 스토리보드 · 크기 글자 · 다시 배치 (W1C)
import { mediaW1c } from './ko/media-w1c';
Object.assign(ko, mediaW1c);
// Media Lab v2 뷰포트 도구 · 조명 (W1A)
import { mediaW1a } from './ko/media-w1a';
Object.assign(ko, mediaW1a);
// Media Lab v2 프로젝트 상태 · 진입 · 오류 화면 (W1D)
import { mediaW1d } from './ko/media-w1d';
Object.assign(ko, mediaW1d);
// Ops › Funnel · Media Lab (W2-1)
import { mediaW2a } from './ko/media-w2a';
Object.assign(ko, mediaW2a);
// Media Lab · 결과를 계정에 보관하기 (W2B)
import { mediaW2b } from './ko/media-w2b';
Object.assign(ko, mediaW2b);
// Media Lab v2 비율별 글자 자리 · 얼린 내보내기 판 (W2-3)
import { mediaW2c } from './ko/media-w2c';
Object.assign(ko, mediaW2c);
// Media Lab v2 브랜드 프리셋 (W3A)
import { mediaW3a } from './ko/media-w3a';
Object.assign(ko, mediaW3a);
// Media Lab v2 · Ops › Media · 변환 취소 (W2D)
import { mediaW2d } from './ko/media-w2d';
Object.assign(ko, mediaW2d);
// Media Lab v2 음악 비트 · 부품 묶음 회전 (W3-E)
import { mediaW3e } from './ko/media-w3e';
Object.assign(ko, mediaW3e);
// Media Lab v2 부품 숨기기 · X-ray · 라벨 · 모델 버전 바꾸기 (W3H)
import { mediaW3h } from './ko/media-w3h';
Object.assign(ko, mediaW3h);
// Media Lab 구도 (frame)
import { mediaFrame } from './ko/media-frame';
Object.assign(ko, mediaFrame);
// Media Lab v2 영상 연출: 정면 고르기
import { mediaDirection } from './ko/media-direction';
Object.assign(ko, mediaDirection);
// Media Lab v2 영상 연출: 스타일
import { mediaStyle } from './ko/media-style';
Object.assign(ko, mediaStyle);
// Media Lab v2 영상 연출: 디렉터 템플릿 · 디테일 고르기
import { mediaDirector } from './ko/media-director';
Object.assign(ko, mediaDirector);
// Media Lab v2 영상 품질 점검
import { mediaCheck } from './ko/media-check';
Object.assign(ko, mediaCheck);
// Media Lab v2 엔딩 카드 · 정직 규칙
import { mediaEnding } from './ko/media-ending';
Object.assign(ko, mediaEnding);
// Media Lab 배경 "Sunny" (Playful Build)
import { mediaSunny } from './ko/media-sunny';
Object.assign(ko, mediaSunny);
// Media Lab 편집기 D5 엔진 (engine5)
import { mediaD5Engine } from './ko/media-d5-engine';
Object.assign(ko, mediaD5Engine);
// Media Lab 편집기 한 화면 (D5 껍데기)
import { mediaD5Shell } from './ko/media-d5-shell';
Object.assign(ko, mediaD5Shell);
// Media Lab D5 내보내기 패널
import { mediaD5ExportPanel } from './ko/media-d5-exportpanel';
Object.assign(ko, mediaD5ExportPanel);
// Media Lab D5 Template 모드의 "Make it yours"
import { mediaD5Makeit } from './ko/media-d5-makeit';
Object.assign(ko, mediaD5Makeit);
import { mediaWords } from './ko/media-words';
Object.assign(ko, mediaWords);
// Media Lab D5 템플릿 갤러리
import { mediaD5Gallery } from './ko/media-d5-gallery';
Object.assign(ko, mediaD5Gallery);

import { mediaSoon } from './ko/media-soon';
Object.assign(ko, mediaSoon);

// 3D 뷰어 테두리 (Edges)
import { viewerEdges } from './ko/viewer-edges';
Object.assign(ko, viewerEdges);

// 부품 자세히 보기 (D8)
import { partDetail } from './ko/part-detail';
Object.assign(ko, partDetail);

// 부적절한 말 검사
import { contentFilter } from './ko/content-filter';
Object.assign(ko, contentFilter);

// 3D 뷰어 안내 줄 (모드 전환 없음)
import { viewerClick } from './ko/viewer-click';
Object.assign(ko, viewerClick);

// 처음 온 사람의 Explore (빈 화면 대신)
import { exploreFirst } from './ko/explore-first';
Object.assign(ko, exploreFirst);

// Media Lab이 꺼져 있을 때의 혜택 · 창작자 안내 문구
import { mediaBenefitsSoon } from './ko/media-benefits-soon';
Object.assign(ko, mediaBenefitsSoon);

// 공개 프로필(Portfolio)과 계정(Settings)을 나눈 문구
import { profileSplit } from './ko/profile-split';
Object.assign(ko, profileSplit);

// 작품 라이선스 이름 (한 곳: lib/licenses.ts · components/LicenseBadge)
import { license } from './ko/license';
Object.assign(ko, license);

// 작품 화면의 댓글 영역 이름 통일 (Feedback)
import { qaWording } from './ko/qa-wording';
Object.assign(ko, qaWording);
import { studioPublishState } from './ko/studio-publish-state'; Object.assign(ko, studioPublishState); // Studio › Publish 확인 목록(표지 선택)
import { mediaFlow } from './ko/media-flow'; Object.assign(ko, mediaFlow); // Media Lab 새 프로젝트 흐름(목적 · 로고 단계 삭제)
import { mediaPerf } from './ko/media-perf'; Object.assign(ko, mediaPerf); // Media 편집기 — 모델을 기다리는 템플릿 바꾸기
import { mediaFraming } from './ko/media-framing'; Object.assign(ko, mediaFraming); // Media Lab 내보내기 안내문: 만드는 시간은 범위로
import { mediaTour } from './ko/media-tour'; Object.assign(ko, mediaTour); // Media Lab 만들기 둘러보기 (편집기 ? · 첫 한 번)
import { mediaSubdir } from './ko/media-subdir'; Object.assign(ko, mediaSubdir); // Media 조립 방향: 서브모델마다 날아오는 쪽
import { mediaConform } from './ko/media-conform'; Object.assign(ko, mediaConform); // 엔딩 문구 칸의 상태 · Quick 안전영역 표시 (설계 ED18~ED27)
import { mediaCamera } from './ko/media-camera'; Object.assign(ko, mediaCamera); // Media Lab Quick "Camera path" — 컷마다 시작 · 끝
import { mediaCameraView } from './ko/media-cameraview'; Object.assign(ko, mediaCameraView); // Media Lab Quick "Camera" — 시작 · 끝 시점, 미리보기를 끌어 정하기 (D10)
import { mediaTextMove } from './ko/media-textmove'; Object.assign(ko, mediaTextMove); // Media Lab 미리보기 글자 옮기기 · 지우기 (가이드는 가이드로만)
import { mediaTplMerge } from './ko/media-tplmerge'; Object.assign(ko, mediaTplMerge); // Media Lab 템플릿 통합 A: 시네마틱 쇼케이스 · Build the model first · 옛 프로젝트 안내
import { mediaLink } from './ko/media-link'; Object.assign(ko, mediaLink); // Media Lab 템플릿 통합 C: 설명서 홍보의 끝 글 = 설명서 링크
import { mediaTour2 } from './ko/media-tour2'; Object.assign(ko, mediaTour2); // Media Lab 템플릿 통합 B: 모델 투어 · Tour 묶음 · 클로즈업 고르기
import { mediaCamOrbit } from './ko/media-cam-orbit'; Object.assign(ko, mediaCamOrbit); // Media Lab Quick Camera 직접 조작 (OrbitControls) — 끌기 층의 키보드 · 화면 읽기 안내
import { mediaCameraPanel } from './ko/media-camera-panel'; Object.assign(ko, mediaCameraPanel); // Media Lab Quick Camera 도크 (D15) — 한 번만 보이는 조작 안내
import { mediaFtTimeline } from './ko/media-ft-timeline'; Object.assign(ko, mediaFtTimeline); // Media Lab Fine-tune 타임라인 조작: 잠금 · 숨김 · 클립 메뉴 · 마커 · 단축키 시트 (슬라이스 A)
import { mediaTextStyle } from './ko/media-text-style'; Object.assign(ko, mediaTextStyle); // Media Lab 글자 모양 · 움직임 · 글자 카드 (슬라이스 C)
import { mediaFtDirect } from './ko/media-ft-direct'; Object.assign(ko, mediaFtDirect); // Media Lab Fine-tune 슬라이스 B: 미리보기에서 직접 조작 (크기 · 회전 · 툴바)
import { mediaPhysical } from './ko/media-physical'; Object.assign(ko, mediaPhysical); // Media Lab 실물 창작자 P0: HEIC 안내 · 올린 HEVC 영상 안내
import { mediaFtTransitions } from './ko/media-ft-transitions'; Object.assign(ko, mediaFtTransitions); // Media Lab Fine-tune 슬라이스 D: 전환 고르기 (효과 칩 · 방향 · 길이 · 모든 전환에 적용)
import { mediaFtAudio } from './ko/media-ft-audio'; Object.assign(ko, mediaFtAudio); // Media Lab Fine-tune 슬라이스 D: 음악 줄 (파형 · 볼륨 점 · 페이드 프리셋)
import { mediaPhysicalP2 } from './ko/media-physical-p2'; Object.assign(ko, mediaPhysicalP2); // Media Lab 실물 창작자 P2: Detail Reveal · Final Brick · 영상 배속 · 크레딧 줄
import { mediaPhysicalP3 } from './ko/media-physical-p3'; Object.assign(ko, mediaPhysicalP3); // Media Lab 실물 창작자 P3: Technique Tutorial · Photo carousel (단계 설명 · 부품 줄 · 슬라이드 내보내기)
import { mediaPhysicalP1 } from './ko/media-physical-p1'; Object.assign(ko, mediaPhysicalP1); // Media Lab 실물 창작자 P1: Build Timelapse · Before & After (Build Log 사진으로 시작)
import { mediaPhysicalHowto } from './ko/media-physical-howto'; Object.assign(ko, mediaPhysicalHowto); // Media Lab 실물 창작자 "How to shoot": 사진 템플릿 여섯 개의 촬영 안내 (체크리스트 · 표 · 샷 목록)
import { studioIaEntry } from './ko/studio-ia-entry'; Object.assign(ko, studioIaEntry); // Studio IA v2 · S3: 만들기 메뉴 · 사이드바 Media Lab · 새 작품 안내 · 가져오기 완료 주 단추
import { studioShowcase } from './ko/studio-showcase'; Object.assign(ko, studioShowcase); // Studio IA v2 사진·3D 탭: 사진 · 표지 · 순서 · 3D 모델 (S4)
import { studioShowcaseSections } from './ko/studio-showcase-sections'; Object.assign(ko, studioShowcaseSections); // 사진·3D 탭 구역 나누기 (D31)
import { studioFeedbackAnswered } from './ko/studio-feedback-answered'; Object.assign(ko, studioFeedbackAnswered); // Studio 피드백: 답했어요로 남기기
import { partsBuy } from './ko/parts-buy'; Object.assign(ko, partsBuy); // 부품 탭: 어디서 사는지 링크
import { studioTutorial } from './ko/studio-tutorial'; Object.assign(ko, studioTutorial); // Studio 튜토리얼 (작품 올리고 게시물 만들기)
import { mediaEntry } from './ko/media-entry'; Object.assign(ko, mediaEntry); // Studio IA v2 S6: 작품에서 Media Lab으로 (Setup 출처 줄 · v2 꺼짐 안내 · 목록 탭 · 작품 필터)
import { studioQuickEdit } from './ko/studio-quick-edit'; Object.assign(ko, studioQuickEdit); // Studio IA v2 빠른 편집 Touch up: 자르기 · 돌리기 · 비교 · 원본으로 (S5)
import { mediaApply } from './ko/media-apply'; Object.assign(ko, mediaApply); // Studio IA v2 S7: Media Lab 왕복 (미디어 랩에서 편집 · 편집 작업 줄 · 결과를 작품에 쓰기 · 적용 거절 문구)
import { mediaPhotoResults } from './ko/media-photo-results'; Object.assign(ko, mediaPhotoResults); // Photo Mode S-B: 촬영 결과 보관 · 작품에 사용의 서버 문장
import { refactorC } from './ko/refactor-c'; Object.assign(ko, refactorC); // 한국어 교정 후속 C: 조각 이어 붙이기 → 완성 문장 키 (스튜디오 · 가져오기 · 부품 · 구매 계획 · 알림 · 운영)
import { mediaSceneNames } from './ko/media-scene-names'; Object.assign(ko, mediaSceneNames); // Media Lab 장면 이름 ctx 키 (비포 · 애프터 · 마무리 · 타임랩스 · 세그먼트 엔딩)
import { ctxSplit } from './ko/ctx-split'; Object.assign(ko, ctxSplit); // 화면마다 뜻이 달라 ctx로 나눈 키 (부품 Exports · 가져오기 Result · 게시물 Linked work)
import { studioBuildlog } from './ko/studio-buildlog'; Object.assign(ko, studioBuildlog); // 스튜디오 작품 화면 개요 탭의 제작 기록 카드 (D23)
import { mediaRefB } from './ko/media-ref-b'; Object.assign(ko, mediaRefB); // 한국어 후속: 조각을 이어 붙이던 호출부를 완성 문장 키로 (B1~B3 리팩터 목록)
import { studioUiC } from './ko/studio-ui-c'; Object.assign(ko, studioUiC); // 한국어 후속 UI 변경: 분석 날짜 줄 도움말 · 혜택 사용량 단위 · 운영 Media 탭 이름
import { mediaUiB } from './ko/media-ui-b'; Object.assign(ko, mediaUiB); // 한국어 후속: UI를 바꿔 자연스러워진 곳 (글자 움직임 칸 · 카드 안내 · 크레딧 틀 · 템플릿 장면 설명)
import { mediaImage } from './ko/media-image'; Object.assign(ko, mediaImage); // Media Lab 이미지 모드: Type 단계 · 이미지 Setup · 이미지 편집기 · 이미지 내보내기
import { mediaImageText } from './ko/media-image-text'; Object.assign(ko, mediaImageText); // Media Lab 이미지 모드 글자 패널: 글꼴 · 글자 색 (D25)
import { mediaRetouch } from './ko/media-retouch'; Object.assign(ko, mediaRetouch); // Media Lab 이미지 모드 보정: Retouch 묶음 · 배경 · 조명 · 로고 · 브랜드
import { mediaImageCamera } from './ko/media-image-camera'; Object.assign(ko, mediaImageCamera); // Media Lab 이미지 모드 시점: 각도 칩 · 크기 슬라이더
import { mediaOutro } from './ko/media-outro'; Object.assign(ko, mediaOutro); // Media Lab 브랜드 엔딩 크레딧: 내보내기 패널의 엔딩 묶음 · 복사용 캡션
import { mediaTplv3Gallery } from './ko/media-tplv3-gallery';
Object.assign(ko, mediaTplv3Gallery);
import { mediaTplv3Shell } from './ko/media-tplv3-shell';
Object.assign(ko, mediaTplv3Shell);
import { mediaTplv3Exploded } from './ko/media-tplv3-exploded'; Object.assign(ko, mediaTplv3Exploded); // Media Lab 템플릿 개편 S3: Exploded View (3D 템플릿 · Variant · 구간)
import { mediaTplv3Build } from './ko/media-tplv3-build'; Object.assign(ko, mediaTplv3Build); // Media Lab 템플릿 개편 S10: Satisfying Build (Variant · 구간 · 점검)
import { mediaTplv3Story } from './ko/media-tplv3-story'; Object.assign(ko, mediaTplv3Story); // Media Lab 템플릿 개편 S14: Build Story (단계 표시 · 이전 부품 반투명 · 멈춤)
import { mediaTplV3Loop } from './ko/media-tplv3-loop'; Object.assign(ko, mediaTplV3Loop); // Media Lab 템플릿 개편 S4: Infinite Loop — 템플릿 카드 · Loop 묶음 · 루프 점검 · 내보내기 엔딩 안내
import { mediaTplv3Cinematic } from './ko/media-tplv3-cinematic'; Object.assign(ko, mediaTplv3Cinematic); // Media Lab 템플릿 개편 S9: Cinematic (3D 템플릿 · 구간 · 필요한 것)
import { mediaTplv3Detail } from './ko/media-tplv3-detail'; Object.assign(ko, mediaTplv3Detail); // Media Lab 템플릿 개편 S12: Detail Edit (3D 템플릿 · 구간 · 필요한 것)
import { mediaTplv3Instructions } from './ko/media-tplv3-instructions'; Object.assign(ko, mediaTplv3Instructions); // Media Lab 템플릿 개편 S13: Instructions Teaser (3D 템플릿 · 구간 · 필요한 것 · 끝맺는 문구 후보)
import { mediaPhotoshoot } from './ko/media-photoshoot'; Object.assign(ko, mediaPhotoshoot); // Photo Mode S-D: 촬영 화면
import { mediaPhotoshootSettings } from './ko/media-photoshoot-settings'; Object.assign(ko, mediaPhotoshootSettings); // Photo Mode S-D: 촬영 화면
import { mediaPhotoshootResult } from './ko/media-photoshoot-result'; Object.assign(ko, mediaPhotoshootResult); // Photo Mode S-D: 촬영 화면
import { mediaImgLight } from './ko/media-imglight';
Object.assign(ko, mediaImgLight);
import { mediaPhotoapply } from './ko/media-photoapply'; Object.assign(ko, mediaPhotoapply); // Photo Mode S-E: 작품에 사용 · 촬영한 사진
import { mediaPhotoMl } from './ko/media-photoml';
Object.assign(ko, mediaPhotoMl);
import { studioPartsPrice } from './ko/studio-parts-price'; Object.assign(ko, studioPartsPrice); // Parts 탭 가격 우선 (D32)
import { studioPartsBasis } from './ko/studio-parts-basis'; Object.assign(ko, studioPartsBasis); // Parts 탭 가격 기준 (D33)
import { studioPartsPricing } from './ko/studio-parts-pricing'; Object.assign(ko, studioPartsPricing); // Parts 탭 견적의 확인 범위 (PRD P0)
import { studioPartsFewest } from './ko/studio-parts-fewest'; Object.assign(ko, studioPartsFewest); // Parts 탭 판매자 적게 사기 (D34)
import { studioPartsPlan } from './ko/studio-parts-plan'; Object.assign(ko, studioPartsPlan); // Parts 탭 가격 계산 필터 · 줄별 새것/중고 (D37)
import { studioPartsRefresh } from './ko/studio-parts-refresh'; Object.assign(ko, studioPartsRefresh); // Parts 탭 가격 상태 두 가지 · 시세 새로고침 (2026-12-22)
import { studioPartsStatus } from './ko/studio-parts-status'; Object.assign(ko, studioPartsStatus); // Parts 탭 공통 상태 7가지 (D38)
import { studioPartsSummary } from './ko/studio-parts-summary'; Object.assign(ko, studioPartsSummary); // Parts 탭 S1: 가격 요약 · 표 · 줄 펼침 (D38)
import { studioPartsBuyprep } from './ko/studio-parts-buyprep'; Object.assign(ko, studioPartsBuyprep); // Parts 탭 BrickLink에서 구매 준비 (PRD S4)
import { planD38 } from './ko/plan-d38'; Object.assign(ko, planD38); // 구매 계획 (D38 S2) · BrickLink에서 구매 준비 서랍 (D38 S4)
import { planSavings } from './ko/plan-savings'; Object.assign(ko, planSavings); // 절약 제안 (D38 S3) · 3D에서 확인
import { planPolish } from './ko/plan-polish'; Object.assign(ko, planPolish); // 구매 계획 다듬기
import { planSavingsAll } from './ko/plan-savings-all'; Object.assign(ko, planSavingsAll); // 구매 계획 모두 적용
import { planStore } from './ko/plan-store'; Object.assign(ko, planStore); // 구매 계획 매장 링크
import { planSellers } from './ko/plan-sellers'; Object.assign(ko, planSellers); // 구매 계획 3종 비교 (S5)
import { mediaStoryDiorama } from './ko/media-story-diorama'; Object.assign(ko, mediaStoryDiorama); // Media Lab Build Story Diorama Variant (이름 · 안내)
import { mediaBgphoto } from './ko/media-bgphoto'; Object.assign(ko, mediaBgphoto); // Media Lab 배경 사진: Look의 "배경 사진" (올리기 · 맞춤 · 어둡게 · 확대 · 위치 · 밝기 · 채도 · 대비 · 흐림)
import { mediaLength } from './ko/media-length'; Object.assign(ko, mediaLength); // 영상 길이 Auto · 목표 · Manual · Full Build, 내보내기 오래 걸림 안내
import { mediaTplPreview } from './ko/media-tplpreview'; Object.assign(ko, mediaTplPreview); // 템플릿 미리보기(고르기 전에 보는 짧은 반복 재생)의 멈춤 단추 · 모델 출처
import { studioFeed } from './ko/studio-feed'; Object.assign(ko, studioFeed); // 작품 편집기 "기록·게시물" 탭 (work-feed)
import { mediaSeq } from './ko/media-seq'; Object.assign(ko, mediaSeq); // Media Lab 조립 시퀀스 모듈 (종류 이름 · 설정 이름표 · 선택지)
import { mediaAssembly } from './ko/media-assembly'; Object.assign(ko, mediaAssembly); // Media Lab 조립 템플릿 · 조립 스타일 (이름 · 설명 · 스타일 이름 · 안내)
import { mediaChunks } from './ko/media-chunks'; Object.assign(ko, mediaChunks); // Media Lab 조립 덩어리 나누기 화면 (이름 · 안내 · 단추)
import { mediaTplseq } from './ko/media-tplseq'; Object.assign(ko, mediaTplseq); // Media Lab Exploded Assembly · Dynamic Assembly (이름 · 구간 · 장면 이름) · 장면 속성 조립 방식 · 분해 거리
import { studioPostPhotos } from './ko/studio-post-photos'; Object.assign(ko, studioPostPhotos); // 작품 편집기 사진 탭: 기록·게시물에 붙은 사진
import { mediaPostStart } from './ko/media-post-start'; Object.assign(ko, mediaPostStart); // Media Lab 내보내기 패널의 게시물 쓰기 (Write a post with it)
import { mediaCameraEnds } from './ko/media-camera-ends'; Object.assign(ko, mediaCameraEnds); // Media Lab 카메라 시작 · 끝 지점 (장면 줄 아래)
import { mediaSave } from './ko/media-save'; Object.assign(ko, mediaSave); // Media Lab 저장 · 출력 안전 (v3.1)
import { notificationLines } from './ko/notification-lines'; Object.assign(ko, notificationLines); // 알림 문장
import { serverMessages } from './ko/server-messages'; Object.assign(ko, serverMessages); // 서버 액션 메시지
import { studioAuditRest } from './ko/studio-audit-rest'; Object.assign(ko, studioAuditRest); // Studio · Media 전수검사 남은 항목
import { uiFixPublic } from './ko/ui-fix-public'; Object.assign(ko, uiFixPublic); // 공개 · 계정 화면 전수검사 남은 항목
import { rdPublic } from './ko/rd-public'; Object.assign(ko, rdPublic); // 재디자인 공개 화면 (만들어 보기 카드 · 보관함 · Founding 예시)
import { rdEditor } from './ko/rd-editor'; Object.assign(ko, rdEditor); // 재디자인 편집기 · Photo Mode
import { rdPages } from './ko/rd-pages'; Object.assign(ko, rdPages); // 재디자인 pages (미디어 랩 홈 · 결과물 · 편집 작업 상세 · 피드백 필터)
import { rdStudio } from './ko/rd-studio'; Object.assign(ko, rdStudio); // Studio 재디자인
import { securityGuards } from './ko/security-guards'; Object.assign(ko, securityGuards); // 업로드 · 가져오기 · 변환 보호 장치
import { legalLinks } from './ko/legal-links'; Object.assign(ko, legalLinks); // 1100px 아래의 약관 링크 묶음
// 피드백 시스템
import { userFeedback } from './ko/user-feedback';
Object.assign(ko, userFeedback);
import { mediaV31EntryKo } from './ko/media-v31-entry'; Object.assign(ko, mediaV31EntryKo); // Media Lab v3.1 만들기 추천 · Studio 제안
// 웹 투어 (Media Lab v3.1 R05)
import { mediaWebTour } from './ko/media-web-tour';
Object.assign(ko, mediaWebTour);
import { mediaPoints } from './ko/media-points'; Object.assign(ko, mediaPoints); // Media Lab 관람 포인트
// 창작자 공간 — QR 라벨 · 작가 카드
import { creatorLabels } from './ko/creator-labels';
Object.assign(ko, creatorLabels);
// 창작자 공간 · 시리즈 · 전시
import { creatorSeries } from './ko/creator-series';
Object.assign(ko, creatorSeries);
import { creatorStory } from './ko/creator-story'; Object.assign(ko, creatorStory); // 스토리 쇼케이스
import { creatorStory3d } from './ko/creator-story3d'; Object.assign(ko, creatorStory3d); // 스토리의 선택형 3D: 편집
import { creatorStory3dView } from './ko/creator-story3d-view'; Object.assign(ko, creatorStory3dView); // 스토리의 선택형 3D: 관람
import { creatorStory3dShow } from './ko/creator-story3d-show'; Object.assign(ko, creatorStory3dShow); // 작품 전용 랜딩 · 전시 모드
import { mediaStoryReuse } from './ko/media-story-reuse'; Object.assign(ko, mediaStoryReuse); // 저장한 3D 장면으로 만들기 · 담긴 시리즈
import { restGallery } from './ko/rest-gallery'; Object.assign(ko, restGallery); // 전시관 게시본 · 전시 구성 사본
import { uiStoryEdit } from './ko/ui-story-edit'; Object.assign(ko, uiStoryEdit); // 전시 구성 대표 이미지 · 시리즈 연결 · 표현 목적
import { creatorPortfolio } from './ko/creator-portfolio'; Object.assign(ko, creatorPortfolio); // 작가 전시관
import { creatorWork } from './ko/creator-work'; Object.assign(ko, creatorWork); // 작업실 · 작품 목록 · 자동 저장
import { creatorWorkList } from './ko/creator-work-list'; Object.assign(ko, creatorWorkList); // 작업실 작품 목록 (S01)
import { creatorJournal } from './ko/creator-journal'; Object.assign(ko, creatorJournal); // 제작 일지
import { creatorPublish } from './ko/creator-publish'; Object.assign(ko, creatorPublish); // 게시 확인 · 게시 해제
import { creatorExploreBase } from './ko/creator-explore-base'; Object.assign(ko, creatorExploreBase); // 탐색 · 검색 데이터 (제작 방식 · 주제)
import { creatorSedit } from './ko/creator-sedit'; Object.assign(ko, creatorSedit); // 작업실 · 작품 편집
import { creatorPurchase } from './ko/creator-c01'; Object.assign(ko, creatorPurchase); // 구매 정보
import { creatorExplore } from './ko/creator-explore'; Object.assign(ko, creatorExplore); // 탐색 첫 화면 · 만들기
import { creatorSearch } from './ko/creator-search'; Object.assign(ko, creatorSearch); // 검색 (E02)
import { restFeedback } from './ko/rest-feedback'; Object.assign(ko, restFeedback); // 피드백 (R16 · F01)
import { uiFeedback } from './ko/ui-feedback'; Object.assign(ko, uiFeedback); // 피드백 작성 창
import { restMedia } from './ko/rest-media'; Object.assign(ko, restMedia); // Media Lab · 출력 전 작가명 · 워터마크
import { uiVideo } from './ko/ui-video'; Object.assign(ko, uiVideo); // 영상 프리셋 3종
import { uiWizard } from './ko/ui-wizard'; Object.assign(ko, uiWizard); // 스토리 시작 흐름
import { uiStoryBlocks } from './ko/ui-story-blocks'; Object.assign(ko, uiStoryBlocks); // 투어 블록 · 설계와 실물
import { uiPoster } from './ko/ui-poster'; Object.assign(ko, uiPoster); // 전시 포스터
import { cbtAccess } from './ko/cbt-access'; Object.assign(ko, cbtAccess); // CBT 접근 (CBT · OBT)
import { launch } from './ko/launch'; Object.assign(ko, launch); // 랜딩 (CBT · OBT)
import { waitlist } from './ko/waitlist'; Object.assign(ko, waitlist); // 대기 신청 (CBT · OBT)
import { cbtApply } from './ko/cbt-apply'; Object.assign(ko, cbtApply); // CBT 참여 신청
import { publication } from './ko/publication'; Object.assign(ko, publication); // 공개 승인 (CBT · OBT)
import { creatorV11 } from './ko/creator-v11'; Object.assign(ko, creatorV11); // 홍보 목적 · 설계 참고용 안내
import { privacy } from './ko/privacy'; Object.assign(ko, privacy); // 개인정보 처리방침 · 만 14세 확인

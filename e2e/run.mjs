// E2E 시나리오를 순서대로 돌린다. 앞 시나리오가 만든 상태(가입한 계정 · 페이지)를 뒤 시나리오가 이어 쓴다.
//   node e2e/run.mjs [--only <이름 일부 또는 태그>[,<또 하나>…]] [--bail [N]]   (BASE_URL · E2E_MODEL · E2E_KEEP · E2E_ARTIFACTS)
// 실패하면 그 순간의 화면을 E2E_ARTIFACTS(기본 .e2e-artifacts)에 남긴다.
// --bail [N]: N번째 실패(기본 1)에서 멈추고 나머지는 건너뛴다. 실패는 30초씩 기다리다 나므로, 앞이 깨졌을 때 뒤를 다 기다리지 않는다.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { expect, expectCount, ready } from './lib.mjs';

const ORDER = ['01-explore-logged-out', '02-like-logged-out', '03-signup', '04-handle', '05-like-save-comment', '06-import-parts', '07-quote-options', '08-direct-sale', '09-pin-3d', '10-upload-publish', '11-new-project-view', '12-pin-notification', '13-photo-project', '14-verify-email', '15-reimport-parts', '16-publish-changes', '17-navigation', '18-delete-account', '19-import-merge', '20-links-welcome', '21-import-ai', '22-plan-purchase', '23-moderation', '24-collections-support', '25-studio-tools', '26-viewer-pins', '27-community', '28-studio-basics', '29-mobile-a11y', '30-auth-session', '31-language', '32-choose-colour', '34-build-mode', '33-plan-prep', '35-guide', '36-import-organize', '37-legal-pages', '38-stock-showcase', '39-handle-signup', '40-import-ungrouped', '41-getting-started', '42-post-toast', '43-import-big-archive', '44-organize-cover-post', '45-bulk-publish', '46-link-only', '47-external-links', '48-editor-tabs', '49-landing-seo', '50-portfolio', '52-media-lab', '53-analytics', '54-parts-check', '55-founding', '56-invites', '57-editor-leftovers', '58-refused-sync', '59-p0-import-source', '60-media-queue', '61-ops-funnel', '62-signup-existing', '63-litor-hidden', '64-work-tour', '65-media-projects', '66-media-public', '67-media-editor', '68-media-export', '69-media-quick', '70-media-editor-camera', '71-media-editor-text', '72-media-editor-scene', '73-studio-phone-notice', '74-media-no-samples', '75-media-audio', '76-media-model-upload', '80-w1a-viewer', '81-w1b-assets-video', '82-w1c-quick', '83-w1d-status-states', '84-replay-tutorial', '119-part-detail', '120-studio-words', '121-signup-language', '122-mobile-sweep', '123-plan-phone', '124-content-filter'];
const base = process.env.BASE_URL ?? 'http://localhost:3000';
const model = process.env.E2E_MODEL ?? join(homedir(), 'ldraw/models/car.ldr');
const artifacts = process.env.E2E_ARTIFACTS ?? '.e2e-artifacts';
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const bailAt = process.argv.indexOf('--bail');
const bail = bailAt < 0 ? 0 : Math.max(1, Number.parseInt(process.argv[bailAt + 1], 10) || 1);
const cleanup = (...args) => execFileSync('pnpm', ['-s', '--filter', '@lefa/worker', 'e2e:cleanup', ...args], { stdio: 'inherit' });

const started = new Date().toISOString();
cleanup(); // 지난번에 중간에 멈춘 실행이 남긴 것

const b = await chromium.launch();
const p = ready(await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage());
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource: the server responded with a status of 40[34]/.test(m.text()) && errors.push(m.text().slice(0, 200)));
mkdirSync(artifacts, { recursive: true }); // 시나리오가 실패 전에도 여기에 파일을 쓴다 (25의 v2 모델)
const ctx = { p, b, base, model, email: `e2e-${Date.now()}@lefa.local`, ready, expect, expectCount, artifacts, state: {} };

// --only: 고른 시나리오 + 그것이 기대는 앞 시나리오(가입 · 계정 준비는 늘)
const NEEDS = { '05-like-save-comment': ['03-signup'], '06-import-parts': ['03-signup'], '07-quote-options': ['06-import-parts'], '08-direct-sale': ['06-import-parts'], '09-pin-3d': ['03-signup', '04-handle'], '10-upload-publish': ['03-signup'], '11-new-project-view': ['10-upload-publish'], '12-pin-notification': ['09-pin-3d'], '13-photo-project': ['03-signup'], '14-verify-email': ['03-signup'], '15-reimport-parts': ['06-import-parts'], '16-publish-changes': ['03-signup'], '17-navigation': ['03-signup', '04-handle'], '19-import-merge': ['03-signup'], '21-import-ai': ['03-signup'], '22-plan-purchase': ['03-signup'], '23-moderation': ['03-signup'], '24-collections-support': ['03-signup'], '25-studio-tools': ['03-signup'], '26-viewer-pins': ['03-signup'], '27-community': ['03-signup'], '28-studio-basics': ['03-signup'], '29-mobile-a11y': ['03-signup'], '31-language': ['03-signup'], '32-choose-colour': ['03-signup'], '34-build-mode': ['03-signup'], '33-plan-prep': ['03-signup'], '35-guide': ['10-upload-publish'], '36-import-organize': ['03-signup'], '37-legal-pages': [], '38-stock-showcase': [], '39-handle-signup': [], '40-import-ungrouped': ['03-signup'], '41-getting-started': [], '42-post-toast': ['03-signup'], '43-import-big-archive': ['03-signup'], '44-organize-cover-post': ['03-signup'], '45-bulk-publish': ['03-signup'], '46-link-only': ['03-signup'], '47-external-links': ['03-signup', '04-handle'], '48-editor-tabs': ['03-signup'], '49-landing-seo': ['03-signup'], '50-portfolio': [], '52-media-lab': ['03-signup', '10-upload-publish'], '53-analytics': [], '54-parts-check': ['03-signup'], '55-founding': ['03-signup', '04-handle'], '56-invites': [], '57-editor-leftovers': ['03-signup'], '58-refused-sync': ['03-signup'], '59-p0-import-source': ['03-signup', '10-upload-publish'], '60-media-queue': ['03-signup', '10-upload-publish'], '61-ops-funnel': [], '62-signup-existing': [], '63-litor-hidden': ['03-signup'], '64-work-tour': [], '65-media-projects': ['03-signup', '10-upload-publish'], '66-media-public': [], '67-media-editor': ['03-signup', '10-upload-publish'], '68-media-export': ['03-signup', '10-upload-publish'], '69-media-quick': ['03-signup', '10-upload-publish'], '70-media-editor-camera': ['03-signup', '10-upload-publish'], '71-media-editor-text': ['03-signup', '10-upload-publish'], '72-media-editor-scene': ['03-signup', '10-upload-publish'], '73-studio-phone-notice': ['03-signup'], '74-media-no-samples': [], '75-media-audio': [], '76-media-model-upload': ['03-signup'], '80-w1a-viewer': ['03-signup', '10-upload-publish'], '81-w1b-assets-video': [], '82-w1c-quick': ['03-signup', '10-upload-publish'], '83-w1d-status-states': ['03-signup', '10-upload-publish'], '84-replay-tutorial': [], '119-part-detail': ['03-signup'], '120-studio-words': ['03-signup'], '121-signup-language': [], '122-mobile-sweep': ['03-signup'], '123-plan-phone': ['03-signup'], '124-content-filter': ['03-signup', '04-handle'] };
// W1-E 품질 게이트 (85 접근성 · 언어, 86 지금 main에서 되는 수용 기준) — 늘 돈다.
// 84는 아직 합치지 않은 기능(모델 올리기 · 음원 · 동영상 장면 · 움직임 줄이기 CSS)의 최종 동작을 보는 수용 시나리오 — 합친 뒤 E2E_ACCEPTANCE_FULL=1로 켠다
ORDER.push('86-w1e-acceptance-main', '85-w1e-a11y-sweep');
Object.assign(NEEDS, { '85-w1e-a11y-sweep': ['03-signup', '10-upload-publish'], '86-w1e-acceptance-main': [], '84-w1e-acceptance': [] });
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
// Media Lab Quick "Camera" 도크 (D15 옵션 C): 영상 밑 한 줄 · 시작/끝 점 · 아이콘 단추 셋 · 한 번만 보이는 안내 · 영상 크기는 도크가 열릴 때 한 번만 · 폰 시트
ORDER.push('152-camera-dock'); Object.assign(NEEDS, { '152-camera-dock': ['03-signup', '10-upload-publish'] });
// Media Lab 부드러운 재생: 조립 미리보기 · 설명서 홍보의 카메라는 컷을 넘어 하나의 턴테이블 (일정한 각속도 · 같은 고도)
ORDER.push('151-smooth-motion'); Object.assign(NEEDS, { '151-smooth-motion': ['03-signup', '10-upload-publish'] });
// Media Lab 실물 창작자 P0 (사진 · 영상 입력 안정화): HEIC · MOV 거절 안내 · HEVC 알림 · 큰 사진 6장 내보내기가 같은 크기 · 같은 모습 (다크 · 라이트 · 390px)
ORDER.push('156-media-physical-input'); Object.assign(NEEDS, { '156-media-physical-input': [] });
// Media Lab Fine-tune 슬라이스 D · 전환 (효과 칩 · 방향 · 길이 · 타임라인 블록 · 모든 전환에 적용 · 휴대폰 시트)
ORDER.push('153-media-ft-transitions'); Object.assign(NEEDS, { '153-media-ft-transitions': [] });
// Media Lab Fine-tune 슬라이스 D · 음악 줄 (파형 · 볼륨 선과 점 · 페이드 손잡이 · 미리보기 = 내보내기의 소리 일정 · 휴대폰 시트)
ORDER.push('154-media-ft-audio'); Object.assign(NEEDS, { '154-media-ft-audio': [] });
// Media Lab 실물 창작자 P1 (D16): 작품의 Build Log 사진으로 Build Timelapse · Before & After (Media New 카드 · 편집기 묶음 · Day 글자 · 사진 순서 · 미리보기 = 내보내기 · 휴대폰)
ORDER.push('155-media-physical-p1'); Object.assign(NEEDS, { '155-media-physical-p1': [] });
const wanted = new Set(['03-signup', '04-handle']);
if (only) {
  const add = (f) => { if (wanted.has(f) && !['03-signup', '04-handle'].includes(f)) return; wanted.add(f); for (const d of NEEDS[f] ?? []) add(d); };
  for (const f of ORDER) { const sc = (await import(`./scenarios/${f}.mjs`)).default; if (only.split(',').some((o) => f.includes(o) || sc.name.includes(o) || sc.tags.includes(o))) add(f); }
}
const results = []; let failed = 0;
// 시나리오가 끝나는 대로 한 줄씩 바로 보인다 (끝까지 기다리지 않고 진행과 실패를 본다). 마지막에 요약을 다시 한 번 낸다
const total = ORDER.filter((f) => !only || wanted.has(f)).length; let done = 0;
const record = (line) => { results.push(line); console.log(`[${++done}/${total}] ${line}`); };
for (const file of ORDER) {
  const sc = (await import(`./scenarios/${file}.mjs`)).default;
  if (only && !wanted.has(file)) continue;
  // 앞 시나리오가 화면 언어를 바꿔 놓고(120은 ko → ja) 끝나도, 뒤 시나리오는 기본 언어(영어)에서 시작한다. 실패로 끝난 시나리오도 마찬가지
  await p.context().clearCookies({ name: 'lefa_lang' });
  const t = Date.now();
  try { await sc.run(ctx); record(`✓ ${sc.name} (${Date.now() - t}ms)`); }
  catch (e) {
    failed++;
    const at = e.stack?.split('\n').find((l) => l.includes('/scenarios/'))?.match(/scenarios\/([^:]+:\d+)/)?.[1];
    record(`✗ ${sc.name}: ${e.message.split('\n')[0]}${at ? ` (${at})` : ''}`);
    // 첫 줄만으로는 무엇이 깨졌는지 모를 때가 많다 (목록 · 겹친 요소 같은 상세가 뒤에 온다)
    const more = e.message.split('\n').slice(1, 60).filter((l) => l.trim()); if (more.length) console.log(more.map((l) => `      ${l.slice(0, 300)}`).join('\n'));
    try { mkdirSync(artifacts, { recursive: true }); await p.screenshot({ path: join(artifacts, `${file}.png`), fullPage: true }); } catch { /* 화면이 없을 수도 */ }
    if (bail && failed >= bail) {
      const line = `… stopped after ${failed} failed (--bail ${bail}); ${total - done} not run`;
      results.push(line); console.log(line);
      break;
    }
  }
}
if (errors.length) { failed++; results.push(`✗ no page errors: ${errors.length}: ${[...new Set(errors)].slice(0, 3).join(' | ')}`); } else results.push('✓ no page errors');
await b.close();
if (process.env.E2E_KEEP !== '1') cleanup('--since', started);
console.log(results.join('\n'));
console.log(failed ? `\n${failed} failed${failed ? ` — screenshots in ${artifacts}/` : ''}` : '\nall passed');
process.exit(failed ? 1 : 0);

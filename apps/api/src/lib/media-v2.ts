// Media Lab v2 (프로젝트 · 템플릿 · 장면 · 타임라인, D4)는 다 만들 때까지 기본으로 꺼 둔다 — MEDIA_LAB_V2=1로 켠다.
// 꺼져 있으면 지금의 Media Lab(소개 · 샘플 체험 · Studio › Media)이 그대로고, 새 경로와 media-projects 액션은 없다(404)
export const mediaV2On = () => mediaLabOn() && process.env.MEDIA_LAB_V2 === '1';
// Media Lab 통째(소개 · 샘플 체험 · Studio › Media · 액션). 기본 켜짐 — MEDIA_LAB=0이면 모든 Media 경로가 404이고 메뉴 · 링크도 숨는다.
// 이미 내보낸 영상의 짧은 주소(/r/…)와 Ops › Media는 이 스위치와 상관없이 연다
export const mediaLabOn = () => process.env.MEDIA_LAB !== '0';
// 템플릿 개편 V3(새 3D 템플릿 · Make it yours 5묶음, 계약서 LEFA_Media_Template_Overhaul_Contract) — 기본으로 꺼 둔다, MEDIA_TEMPLATES_V3=1로 켠다.
// 꺼져 있으면 갤러리 · 공개 템플릿 화면 · 만들기가 지금 그대로다(새 slug는 목록에 없고 만들 수 없다). 새 slug로 이미 저장된 프로젝트를 여는 것은 플래그와 상관없다.
// MEDIA_LAB_V2가 꺼져 있으면 이 스위치는 의미가 없다
export const mediaTemplatesV3On = () => mediaV2On() && process.env.MEDIA_TEMPLATES_V3 === '1';
// 조립 재설계 V1("조립" 템플릿 · 조립 스타일 — 설계서 LEFA-조립-재설계 S2) — 기본으로 꺼 둔다, MEDIA_ASSEMBLY_V1=1로 켠다.
// 꺼져 있으면 갤러리 · 편집기 · 만들기가 지금 그대로다(assembly slug는 목록에 없고 새 프로젝트로 만들 수 없다). 켜면 3D 프로젝트의 새 선택에 "조립"과 "모델 투어"만 보인다 (옛 3D 템플릿은 숨기기만 — 저장된 프로젝트는 열리고 저장되고 내보내진다).
// 이미 assembly로 저장된 프로젝트를 여는 것은 플래그와 상관없다. MEDIA_LAB_V2가 꺼져 있으면 이 스위치는 의미가 없다 (MEDIA_TEMPLATES_V3와 같다)
export const mediaAssemblyV1On = () => mediaV2On() && process.env.MEDIA_ASSEMBLY_V1 === '1';

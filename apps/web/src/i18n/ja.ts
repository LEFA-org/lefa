// ja: 묶음 파일을 합친다
import type { Catalog } from '.';
import { account } from './ja/account';
import { discover } from './ja/discover';
import { build } from './ja/build';
import { guide } from './ja/guide';
import { legal } from './ja/legal';
import { legalNotices } from './ja/legal-notices';
import { importing } from './ja/import';
import { parts } from './ja/parts';
import { plan } from './ja/plan';
import { project } from './ja/project';
import { shell } from './ja/shell';
import { studio } from './ja/studio';
import { links } from './ja/links';
import { landing } from './ja/landing';
import { portfolio } from './ja/portfolio';
import { founding } from './ja/founding';
import { media } from './ja/media';
import { mediaEditor } from './ja/media-editor';
import { mediaEditorText } from './ja/media-editor-text';
import { mediaPhoto } from './ja/media-photo';
import { analytics } from './ja/analytics';
import { invites } from './ja/invites';
import { editor } from './ja/editor';
import { ops } from './ja/ops';
import { mediaEditorScene } from './ja/media-editor-scene';

export const ja: Catalog = { ...shell, ...discover, ...project, ...studio, ...importing, ...account, ...parts, ...plan, ...build, ...guide, ...legal, ...legalNotices, ...links, ...landing, ...portfolio, ...founding, ...media, ...analytics, ...invites, ...editor, ...ops, ...mediaEditor, ...mediaEditorScene, ...mediaEditorText, ...mediaPhoto };
// Media Lab v2 Camera · Model パネル (1行ずつ追加)
import { mediaEditorCamera } from './ja/media-editor-camera';
Object.assign(ja, mediaEditorCamera);
// Media Lab v2 音楽のアップロード · 繰り返し (1行ずつ追加)
import { mediaAudio } from './ja/media-audio';
Object.assign(ja, mediaAudio);
// Media Lab v2 · 만든 뒤 파일 더하기 · 영상 장면 · Elements (W1B)
import { mediaW1b } from './ja/media-w1b';
Object.assign(ja, mediaW1b);
// Media Lab v2 · Quick Create ストーリーボード · サイズ表示 · 再配置 (W1C)
import { mediaW1c } from './ja/media-w1c';
Object.assign(ja, mediaW1c);
// Media Lab v2 ビューポートツール · 照明 (W1A)
import { mediaW1a } from './ja/media-w1a';
Object.assign(ja, mediaW1a);
// Media Lab v2 プロジェクトの状態 · 入口 · エラー画面 (W1D)
import { mediaW1d } from './ja/media-w1d';
Object.assign(ja, mediaW1d);
// Ops › Funnel · Media Lab (W2-1)
import { mediaW2a } from './ja/media-w2a';
Object.assign(ja, mediaW2a);
// Media Lab · 결과를 계정에 보관하기 (W2B)
import { mediaW2b } from './ja/media-w2b';
Object.assign(ja, mediaW2b);
// Media Lab v2 比率ごとの文字位置 · 固定した書き出し版 (W2-3)
import { mediaW2c } from './ja/media-w2c';
Object.assign(ja, mediaW2c);
// Media Lab v2 ブランドプリセット (W3A)
import { mediaW3a } from './ja/media-w3a';
Object.assign(ja, mediaW3a);
// Media Lab v2 · Ops › Media · 変換キャンセル (W2D)
import { mediaW2d } from './ja/media-w2d';
Object.assign(ja, mediaW2d);
// Media Lab v2 音楽のビート · パーツの回転 (W3-E)
import { mediaW3e } from './ja/media-w3e';
Object.assign(ja, mediaW3e);
// Media Lab v2 パーツを隠す · X線 · ラベル · モデルのバージョン切り替え (W3H)
import { mediaW3h } from './ja/media-w3h';
Object.assign(ja, mediaW3h);
// Media Lab 構図 · 文字とモデルの重なり (frame)
import { mediaFrame } from './ja/media-frame';
Object.assign(ja, mediaFrame);
// Media Lab v2 映像の演出: 正面を選ぶ
import { mediaDirection } from './ja/media-direction';
Object.assign(ja, mediaDirection);
// Media Lab v2 映像の演出: スタイル
import { mediaStyle } from './ja/media-style';
Object.assign(ja, mediaStyle);
// Media Lab v2 映像の演出: ディレクターテンプレート · ディテールの選択
import { mediaDirector } from './ja/media-director';
Object.assign(ja, mediaDirector);
// Media Lab v2 映像の品質チェック
import { mediaCheck } from './ja/media-check';
Object.assign(ja, mediaCheck);
// Media Lab v2 エンディングカード・正直さのルール
import { mediaEnding } from './ja/media-ending';
Object.assign(ja, mediaEnding);
// Media Lab 背景「Sunny」(Playful Build)
import { mediaSunny } from './ja/media-sunny';
Object.assign(ja, mediaSunny);
// Media Lab エディター D5 エンジン (engine5)
import { mediaD5Engine } from './ja/media-d5-engine';
Object.assign(ja, mediaD5Engine);
// Media Lab エディター1画面 (D5 シェル)
import { mediaD5Shell } from './ja/media-d5-shell';
Object.assign(ja, mediaD5Shell);
// Media Lab D5 書き出しパネル
import { mediaD5ExportPanel } from './ja/media-d5-exportpanel';
Object.assign(ja, mediaD5ExportPanel);
// Media Lab D5 Template 모드의 "Make it yours"
import { mediaD5Makeit } from './ja/media-d5-makeit';
Object.assign(ja, mediaD5Makeit);
import { mediaWords } from './ja/media-words';
Object.assign(ja, mediaWords);
// Media Lab D5 テンプレートギャラリー
import { mediaD5Gallery } from './ja/media-d5-gallery';
Object.assign(ja, mediaD5Gallery);
Object.assign(ja, { 'Media Lab': 'メディアラボ' });

import { mediaSoon } from './ja/media-soon';
Object.assign(ja, mediaSoon);

// 3D 뷰어 테두리 (Edges)
import { viewerEdges } from './ja/viewer-edges';
Object.assign(ja, viewerEdges);

// 부품 자세히 보기 (D8)
import { partDetail } from './ja/part-detail';
Object.assign(ja, partDetail);

// 부적절한 말 검사
import { contentFilter } from './ja/content-filter';
Object.assign(ja, contentFilter);

// 3D 뷰어 안내 줄 (모드 전환 없음)
import { viewerClick } from './ja/viewer-click';
Object.assign(ja, viewerClick);

// 初めて来た人の Explore (空の画面の代わり)
import { exploreFirst } from './ja/explore-first';
Object.assign(ja, exploreFirst);

// Media Lab がオフのときの特典・クリエイター案内の文言
import { mediaBenefitsSoon } from './ja/media-benefits-soon';
Object.assign(ja, mediaBenefitsSoon);

// 公開プロフィール(Portfolio)とアカウント(Settings)を分けた文言
import { profileSplit } from './ja/profile-split';
Object.assign(ja, profileSplit);

// 作品のライセンス名 (lib/licenses.ts · components/LicenseBadge)
import { license } from './ja/license';
Object.assign(ja, license);

// 作品ページのコメント欄の名前を統一 (Feedback)
import { qaWording } from './ja/qa-wording';
Object.assign(ja, qaWording);
import { studioPublishState } from './ja/studio-publish-state'; Object.assign(ja, studioPublishState); // Studio › Publish 確認リスト(カバー任意)
import { mediaFlow } from './ja/media-flow'; Object.assign(ja, mediaFlow); // Media Lab 新規プロジェクトの流れ(目的・ロゴの手順を削除)
import { mediaPerf } from './ja/media-perf'; Object.assign(ja, mediaPerf); // Media エディター — モデルを待つテンプレート切り替え
import { mediaFraming } from './ja/media-framing'; Object.assign(ja, mediaFraming); // Media Lab 내보내기 안내문: 만드는 시간은 범위로
import { mediaTour } from './ja/media-tour'; Object.assign(ja, mediaTour); // Media Lab 만들기 둘러보기 (편집기 ? · 첫 한 번)
import { mediaSubdir } from './ja/media-subdir'; Object.assign(ja, mediaSubdir); // Media 組み立て方向: サブモデルごとに飛んでくる方向
import { mediaConform } from './ja/media-conform'; Object.assign(ja, mediaConform); // 엔딩 문구 칸의 상태 · Quick 안전영역 표시 (설계 ED18~ED27)
import { mediaCamera } from './ja/media-camera'; Object.assign(ja, mediaCamera); // Media Lab Quick "Camera path" — 컷마다 시작 · 끝
import { mediaCameraView } from './ja/media-cameraview'; Object.assign(ja, mediaCameraView); // Media Lab Quick "Camera" — 시작 · 끝 시점, 미리보기를 끌어 정하기 (D10)
import { mediaTextMove } from './ja/media-textmove'; Object.assign(ja, mediaTextMove); // Media Lab 미리보기 글자 옮기기 · 지우기 (가이드는 가이드로만)
import { mediaTplMerge } from './ja/media-tplmerge'; Object.assign(ja, mediaTplMerge); // Media Lab 템플릿 통합 A: 시네마틱 쇼케이스 · Build the model first · 옛 프로젝트 안내
import { mediaLink } from './ja/media-link'; Object.assign(ja, mediaLink); // Media Lab 템플릿 통합 C: 설명서 홍보의 끝 글 = 설명서 링크
import { mediaTour2 } from './ja/media-tour2'; Object.assign(ja, mediaTour2); // Media Lab 템플릿 통합 B: 모델 투어 · Tour 묶음 · 클로즈업 고르기
import { mediaCamOrbit } from './ja/media-cam-orbit'; Object.assign(ja, mediaCamOrbit); // Media Lab Quick Camera 직접 조작 (OrbitControls) — 끌기 층의 키보드 · 화면 읽기 안내
import { mediaCameraPanel } from './ja/media-camera-panel'; Object.assign(ja, mediaCameraPanel); // Media Lab Quick Camera 도크 (D15) — 한 번만 보이는 조작 안내
import { mediaFtTimeline } from './ja/media-ft-timeline'; Object.assign(ja, mediaFtTimeline); // Media Lab Fine-tune 타임라인 조작: 잠금 · 숨김 · 클립 메뉴 · 마커 · 단축키 시트 (슬라이스 A)
import { mediaTextStyle } from './ja/media-text-style'; Object.assign(ja, mediaTextStyle); // Media Lab 글자 모양 · 움직임 · 글자 카드 (슬라이스 C)
import { mediaFtDirect } from './ja/media-ft-direct'; Object.assign(ja, mediaFtDirect); // Media Lab Fine-tune 슬라이스 B: 미리보기에서 직접 조작 (크기 · 회전 · 툴바)
import { mediaPhysical } from './ja/media-physical'; Object.assign(ja, mediaPhysical); // Media Lab 実物クリエイター P0: HEIC の案内 · 追加した HEVC 動画の案内 (日本語は下書き)
import { mediaFtTransitions } from './ja/media-ft-transitions'; Object.assign(ja, mediaFtTransitions); // Media Lab Fine-tune 슬라이스 D: 전환 고르기 (효과 칩 · 방향 · 길이 · 모든 전환에 적용)
import { mediaFtAudio } from './ja/media-ft-audio'; Object.assign(ja, mediaFtAudio); // Media Lab Fine-tune 슬라이스 D: 음악 줄 (파형 · 볼륨 점 · 페이드 프리셋)
import { mediaPhysicalP2 } from './ja/media-physical-p2'; Object.assign(ja, mediaPhysicalP2); // Media Lab 実物クリエイター P2: Detail Reveal · Final Brick · 動画の再生速度 · クレジット行 (日本語は下書き)
import { mediaPhysicalP3 } from './ja/media-physical-p3'; Object.assign(ja, mediaPhysicalP3); // Media Lab 実物クリエイター P3: Technique Tutorial · Photo carousel (ステップの説明 · パーツ行 · スライド書き出し — 日本語は下書き)
import { mediaPhysicalP1 } from './ja/media-physical-p1'; Object.assign(ja, mediaPhysicalP1); // Media Lab 실물 창작자 P1: Build Timelapse · Before & After (Build Log 사진으로 시작)
import { mediaPhysicalHowto } from './ja/media-physical-howto'; Object.assign(ja, mediaPhysicalHowto); // Media Lab 実物クリエイター "How to shoot": 写真テンプレート6つの撮影ガイド (チェックリスト · 表 · 撮影リスト — 日本語は下書き)
import { studioIaEntry } from './ja/studio-ia-entry'; Object.assign(ja, studioIaEntry); // Studio IA v2 · S3: 만들기 메뉴 · 사이드바 Media Lab · 새 작품 안내 · 가져오기 완료 주 단추
import { studioShowcase } from './ja/studio-showcase'; Object.assign(ja, studioShowcase); // Studio IA v2 사진·3D 탭: 사진 · 표지 · 순서 · 3D 모델 (S4)
import { studioShowcaseSections } from './ja/studio-showcase-sections'; Object.assign(ja, studioShowcaseSections); // 写真・3D タブの区分 (D31)
import { studioFeedbackAnswered } from './ja/studio-feedback-answered'; Object.assign(ja, studioFeedbackAnswered); // Studio フィードバック: 返信済みとして残す
import { partsBuy } from './ja/parts-buy'; Object.assign(ja, partsBuy); // パーツタブ: 買う場所のリンク
import { studioTutorial } from './ja/studio-tutorial'; Object.assign(ja, studioTutorial); // Studio 튜토리얼 (작품 올리고 게시물 만들기)
import { mediaEntry } from './ja/media-entry'; Object.assign(ja, mediaEntry); // Studio IA v2 S6: 作品から Media Lab へ (Setup の出どころ行 · v2 オフの案内 · 一覧のタブ · 作品フィルター)
import { studioQuickEdit } from './ja/studio-quick-edit'; Object.assign(ja, studioQuickEdit); // Studio IA v2 クイック編集 Touch up: 切り抜き · 回転 · 比較 · 元に戻す (S5)
import { mediaApply } from './ja/media-apply'; Object.assign(ja, mediaApply); // Studio IA v2 S7: Media Lab の往復 (Media Lab で編集 · 編集作業の行 · 結果を作品に使う · 適用の拒否文言)
import { mediaPhotoResults } from './ja/media-photo-results'; Object.assign(ja, mediaPhotoResults); // Photo Mode S-B: 촬영 결과 보관 · 작품에 사용의 서버 문장
import { refactorC } from './ja/refactor-c'; Object.assign(ja, refactorC); // 韓国語の見直し C: 断片のつなぎ合わせ → 文のキー (スタジオ · インポート · パーツ · 購入プラン · 通知 · 運営)
import { mediaSceneNames } from './ja/media-scene-names'; Object.assign(ja, mediaSceneNames); // Media Lab シーン名の ctx キー (Before · After · Final · Timelapse · セグメントのエンディング)
import { ctxSplit } from './ja/ctx-split'; Object.assign(ja, ctxSplit); // 画面ごとに意味が違い ctx で分けたキー (Remove · Title 並べ替え · Parts の Exports · 取り込み履歴の Result · 投稿の Linked work)
import { studioBuildlog } from './ja/studio-buildlog'; Object.assign(ja, studioBuildlog); // スタジオの作品画面「概要」タブの制作記録カード (D23)
import { mediaRefB } from './ja/media-ref-b'; Object.assign(ja, mediaRefB); // 韓国語の後続: 断片をつないでいた呼び出し側を完成した文のキーに (B1~B3 リファクタ一覧)
import { studioUiC } from './ja/studio-ui-c'; Object.assign(ja, studioUiC); // 韓国語の後続 UI 変更: 分析の日付行のヘルプ · 特典の使用量の単位 · 運営 Media のタブ名
import { mediaUiB } from './ja/media-ui-b'; Object.assign(ja, mediaUiB); // 韓国語の後続: UI を変えて自然になった箇所 (テキストの動きの枠 · カード案内 · クレジットの枠 · テンプレートのシーン説明)
import { mediaImage } from './ja/media-image'; Object.assign(ja, mediaImage); // Media Lab 이미지 모드: Type 단계 · 이미지 Setup · 이미지 편집기 · 이미지 내보내기
import { mediaImageText } from './ja/media-image-text'; Object.assign(ja, mediaImageText); // Media Lab 이미지 모드 글자 패널: 글꼴 · 글자 색 (D25)
import { mediaRetouch } from './ja/media-retouch'; Object.assign(ja, mediaRetouch); // Media Lab 이미지 모드 보정: Retouch 묶음 · 배경 · 조명 · 로고 · 브랜드
import { mediaImageCamera } from './ja/media-image-camera'; Object.assign(ja, mediaImageCamera); // Media Lab 이미지 모드 시점: 각도 칩 · 크기 슬라이더
import { mediaOutro } from './ja/media-outro'; Object.assign(ja, mediaOutro); // Media Lab ブランドのエンディングクレジット: 書き出しパネルのエンディング欄 · コピー用キャプション
import { mediaTplv3Gallery } from './ja/media-tplv3-gallery';
Object.assign(ja, mediaTplv3Gallery);
import { mediaTplv3Shell } from './ja/media-tplv3-shell';
Object.assign(ja, mediaTplv3Shell);
import { mediaTplv3Exploded } from './ja/media-tplv3-exploded'; Object.assign(ja, mediaTplv3Exploded); // Media Lab 템플릿 개편 S3: Exploded View (3D 템플릿 · Variant · 구간)
import { mediaTplv3Build } from './ja/media-tplv3-build'; Object.assign(ja, mediaTplv3Build); // Media Lab 템플릿 개편 S10: Satisfying Build (Variant · 구간 · 점검)
import { mediaTplv3Story } from './ja/media-tplv3-story'; Object.assign(ja, mediaTplv3Story); // Media Lab 템플릿 개편 S14: Build Story (단계 표시 · 이전 부품 반투명 · 멈춤)
import { mediaTplV3Loop } from './ja/media-tplv3-loop'; Object.assign(ja, mediaTplV3Loop); // Media Lab テンプレート刷新 S4: Infinite Loop — テンプレートカード · Loop欄 · ループ確認 · 書き出しのエンディング案内
import { mediaTplv3Cinematic } from './ja/media-tplv3-cinematic'; Object.assign(ja, mediaTplv3Cinematic); // Media Lab テンプレート刷新 S9: Cinematic (3Dテンプレート · 区間 · 必要なもの)
import { mediaTplv3Detail } from './ja/media-tplv3-detail'; Object.assign(ja, mediaTplv3Detail); // Media Lab テンプレート刷新 S12: Detail Edit (3Dテンプレート · 区間 · 必要なもの)
import { mediaTplv3Instructions } from './ja/media-tplv3-instructions'; Object.assign(ja, mediaTplv3Instructions); // Media Lab テンプレート刷新 S13: Instructions Teaser (3Dテンプレート · 区間 · 必要なもの · 締めの一言)
import { mediaPhotoshoot } from './ja/media-photoshoot'; Object.assign(ja, mediaPhotoshoot); // Photo Mode S-D: 촬영 화면
import { mediaPhotoshootSettings } from './ja/media-photoshoot-settings'; Object.assign(ja, mediaPhotoshootSettings); // Photo Mode S-D: 촬영 화면
import { mediaPhotoshootResult } from './ja/media-photoshoot-result'; Object.assign(ja, mediaPhotoshootResult); // Photo Mode S-D: 촬영 화면
import { mediaImgLight } from './ja/media-imglight';
Object.assign(ja, mediaImgLight);
import { mediaPhotoapply } from './ja/media-photoapply'; Object.assign(ja, mediaPhotoapply); // Photo Mode S-E: 작품에 사용 · 촬영한 사진
import { mediaPhotoMl } from './ja/media-photoml';
Object.assign(ja, mediaPhotoMl);
import { studioPartsPrice } from './ja/studio-parts-price'; Object.assign(ja, studioPartsPrice); // Parts タブ 価格優先 (D32)
import { studioPartsBasis } from './ja/studio-parts-basis'; Object.assign(ja, studioPartsBasis); // Parts タブ 価格の基準 (D33)
import { studioPartsPricing } from './ja/studio-parts-pricing'; Object.assign(ja, studioPartsPricing); // Parts タブ 見積もりの確認範囲 (PRD P0)
import { studioPartsFewest } from './ja/studio-parts-fewest'; Object.assign(ja, studioPartsFewest); // Parts タブ 販売者を少なく買う (D34)
import { studioPartsPlan } from './ja/studio-parts-plan'; Object.assign(ja, studioPartsPlan); // Parts タブ 価格計算フィルター・行ごとの新品/中古 (D37)
import { studioPartsRefresh } from './ja/studio-parts-refresh'; Object.assign(ja, studioPartsRefresh); // Parts タブ 価格の状態2種類 · 相場の更新 (2026-12-22)
import { studioPartsStatus } from './ja/studio-parts-status'; Object.assign(ja, studioPartsStatus); // Parts タブ 共通の状態7種類 (D38)
import { studioPartsSummary } from './ja/studio-parts-summary'; Object.assign(ja, studioPartsSummary); // Parts タブ S1: 価格サマリー · 表 · 行の展開 (D38)
import { studioPartsBuyprep } from './ja/studio-parts-buyprep'; Object.assign(ja, studioPartsBuyprep); // Parts 탭 BrickLink에서 구매 준비 (PRD S4)
import { planD38 } from './ja/plan-d38'; Object.assign(ja, planD38); // 購入プラン (D38 S2) · BrickLinkで購入の準備ドロワー (D38 S4)
import { planSavings } from './ja/plan-savings'; Object.assign(ja, planSavings); // 절약 제안 (D38 S3) · 3D에서 확인
import { planPolish } from './ja/plan-polish'; Object.assign(ja, planPolish); // 구매 계획 다듬기
import { planSavingsAll } from './ja/plan-savings-all'; Object.assign(ja, planSavingsAll); // 구매 계획 모두 적용
import { planStore } from './ja/plan-store'; Object.assign(ja, planStore); // 구매 계획 매장 링크
import { planSellers } from './ja/plan-sellers'; Object.assign(ja, planSellers); // 구매 계획 3종 비교 (S5)
import { mediaStoryDiorama } from './ja/media-story-diorama'; Object.assign(ja, mediaStoryDiorama); // Media Lab Build Story Diorama Variant (名前 · 案内)
import { mediaBgphoto } from './ja/media-bgphoto'; Object.assign(ja, mediaBgphoto); // Media Lab 背景写真: Look の「背景写真」 (アップロード · フィット · 暗くする · 拡大 · 位置 · 明るさ · 彩度 · コントラスト · ぼかし — 日本語は下書き)
import { mediaLength } from './ja/media-length'; Object.assign(ja, mediaLength); // 영상 길이 Auto · 목표 · Manual · Full Build, 내보내기 오래 걸림 안내
import { mediaTplPreview } from './ja/media-tplpreview'; Object.assign(ja, mediaTplPreview); // テンプレートのプレビュー (選ぶ前の短い繰り返し再生) の一時停止ボタン・モデルの出典
import { studioFeed } from './ja/studio-feed'; Object.assign(ja, studioFeed); // 作品エディター「記録・投稿」タブ (work-feed)
import { mediaSeq } from './ja/media-seq'; Object.assign(ja, mediaSeq); // Media Lab 組み立てシーケンスモジュール (種類の名前 · 設定のラベル · 選択肢)
import { mediaAssembly } from './ja/media-assembly'; Object.assign(ja, mediaAssembly); // Media Lab 組み立てテンプレート · 組み立てスタイル
import { mediaChunks } from './ja/media-chunks'; Object.assign(ja, mediaChunks); // Media Lab 組み立てのかたまり分け画面
import { mediaTplseq } from './ja/media-tplseq'; Object.assign(ja, mediaTplseq); // Media Lab Exploded Assembly · Dynamic Assembly (이름 · 구간 · 장면 이름) · 장면 속성 조립 방식 · 분해 거리
import { studioPostPhotos } from './ja/studio-post-photos'; Object.assign(ja, studioPostPhotos); // 作品エディター 写真タブ: 記録・投稿に付いた写真
import { mediaPostStart } from './ja/media-post-start'; Object.assign(ja, mediaPostStart); // Media Lab 書き出しパネルの投稿作成 (Write a post with it)
import { mediaCameraEnds } from './ja/media-camera-ends'; Object.assign(ja, mediaCameraEnds); // Media Lab カメラの開始・終了地点 (シーン列の下)
import { mediaSave } from './ja/media-save'; Object.assign(ja, mediaSave); // Media Lab 저장 · 출력 안전 (v3.1)
import { notificationLines } from './ja/notification-lines'; Object.assign(ja, notificationLines); // 알림 문장
import { serverMessages } from './ja/server-messages'; Object.assign(ja, serverMessages); // 서버 액션 메시지
import { studioAuditRest } from './ja/studio-audit-rest'; Object.assign(ja, studioAuditRest); // Studio · Media 全数検査の残り
import { uiFixPublic } from './ja/ui-fix-public'; Object.assign(ja, uiFixPublic); // 公開・アカウント画面の全数検査の残り
import { rdPublic } from './ja/rd-public'; Object.assign(ja, rdPublic); // 재디자인 공개 화면 (만들어 보기 카드 · 보관함 · Founding 예시)
import { rdEditor } from './ja/rd-editor'; Object.assign(ja, rdEditor); // リデザイン エディター・Photo Mode
import { rdPages } from './ja/rd-pages'; Object.assign(ja, rdPages); // 재디자인 pages (미디어 랩 홈 · 결과물 · 편집 작업 상세 · 피드백 필터)
import { rdStudio } from './ja/rd-studio'; Object.assign(ja, rdStudio); // Studio 재디자인
import { securityGuards } from './ja/security-guards'; Object.assign(ja, securityGuards); // アップロード・読み込み・変換の保護
import { legalLinks } from './ja/legal-links'; Object.assign(ja, legalLinks); // 1100px 아래의 약관 링크 묶음
// 피드백 시스템
import { userFeedback } from './ja/user-feedback';
Object.assign(ja, userFeedback);
import { mediaV31EntryJa } from './ja/media-v31-entry'; Object.assign(ja, mediaV31EntryJa); // Media Lab v3.1 作る画面の提案 · Studio の提案
// 웹 투어 (Media Lab v3.1 R05)
import { mediaWebTour } from './ja/media-web-tour';
Object.assign(ja, mediaWebTour);
import { mediaPoints } from './ja/media-points'; Object.assign(ja, mediaPoints); // Media Lab 관람 포인트
// 창작자 공간 — QR 라벨 · 작가 카드
import { creatorLabels } from './ja/creator-labels';
Object.assign(ja, creatorLabels);
// 창작자 공간 · 시리즈 · 전시
import { creatorSeries } from './ja/creator-series';
Object.assign(ja, creatorSeries);
import { creatorStory } from './ja/creator-story'; Object.assign(ja, creatorStory); // 스토리 쇼케이스
import { creatorStory3d } from './ja/creator-story3d'; Object.assign(ja, creatorStory3d); // 스토리의 선택형 3D: 편집
import { creatorStory3dView } from './ja/creator-story3d-view'; Object.assign(ja, creatorStory3dView); // 스토리의 선택형 3D: 관람
import { creatorStory3dShow } from './ja/creator-story3d-show'; Object.assign(ja, creatorStory3dShow); // 작품 전용 랜딩 · 전시 모드
import { mediaStoryReuse } from './ja/media-story-reuse'; Object.assign(ja, mediaStoryReuse); // 저장한 3D 장면으로 만들기 · 담긴 시리즈
import { restGallery } from './ja/rest-gallery'; Object.assign(ja, restGallery); // 전시관 게시본 · 전시 구성 사본
import { uiStoryEdit } from './ja/ui-story-edit'; Object.assign(ja, uiStoryEdit); // 전시 구성 대표 이미지 · 시리즈 연결 · 표현 목적
import { creatorPortfolio } from './ja/creator-portfolio'; Object.assign(ja, creatorPortfolio); // 작가 전시관
import { creatorWork } from './ja/creator-work'; Object.assign(ja, creatorWork); // 작업실 · 작품 목록 · 자동 저장
import { creatorWorkList } from './ja/creator-work-list'; Object.assign(ja, creatorWorkList); // 작업실 작품 목록 (S01)
import { creatorJournal } from './ja/creator-journal'; Object.assign(ja, creatorJournal); // 제작 일지
import { creatorPublish } from './ja/creator-publish'; Object.assign(ja, creatorPublish); // 게시 확인 · 게시 해제
import { creatorExploreBase } from './ja/creator-explore-base'; Object.assign(ja, creatorExploreBase); // 탐색 · 검색 데이터 (제작 방식 · 주제)
import { creatorSedit } from './ja/creator-sedit'; Object.assign(ja, creatorSedit); // 작업실 · 작품 편집
import { creatorPurchase } from './ja/creator-c01'; Object.assign(ja, creatorPurchase); // 구매 정보
import { creatorExplore } from './ja/creator-explore'; Object.assign(ja, creatorExplore); // 탐색 첫 화면 · 만들기
import { creatorSearch } from './ja/creator-search'; Object.assign(ja, creatorSearch); // 검색 (E02)
import { restFeedback } from './ja/rest-feedback'; Object.assign(ja, restFeedback); // 피드백 (R16 · F01)
import { uiFeedback } from './ja/ui-feedback'; Object.assign(ja, uiFeedback); // 피드백 작성 창
import { restMedia } from './ja/rest-media'; Object.assign(ja, restMedia); // Media Lab · 출력 전 작가명 · 워터마크
import { uiVideo } from './ja/ui-video'; Object.assign(ja, uiVideo); // 영상 프리셋 3종
import { uiWizard } from './ja/ui-wizard'; Object.assign(ja, uiWizard); // 스토리 시작 흐름
import { uiStoryBlocks } from './ja/ui-story-blocks'; Object.assign(ja, uiStoryBlocks); // 투어 블록 · 설계와 실물
import { uiPoster } from './ja/ui-poster'; Object.assign(ja, uiPoster); // 전시 포스터
import { cbtAccess } from './ja/cbt-access'; Object.assign(ja, cbtAccess); // CBT アクセス (CBT · OBT)
import { launch } from './ja/launch'; Object.assign(ja, launch); // ランディング (CBT · OBT)
import { waitlist } from './ja/waitlist'; Object.assign(ja, waitlist); // 事前登録 (CBT · OBT)
import { cbtApply } from './ja/cbt-apply'; Object.assign(ja, cbtApply); // CBT参加の申し込み
import { publication } from './ja/publication'; Object.assign(ja, publication); // 公開の承認 (CBT · OBT)
import { creatorV11 } from './ja/creator-v11'; Object.assign(ja, creatorV11); // 홍보 목적 · 설계 참고용 안내
import { privacy } from './ja/privacy'; Object.assign(ja, privacy); // 개인정보 처리방침 · 만 14세 확인

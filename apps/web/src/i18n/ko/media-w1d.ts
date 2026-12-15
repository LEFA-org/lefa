// Media Lab v2 · 프로젝트 상태 · 진입 · 오류 화면 (ko) — components/media/{ProjectStatus,MyMedia,ProjectActions,MediaRouteError}, routes/studio-media*, 작품 화면 "Make a video"
import type { Catalog } from '..';

export const mediaW1d: Catalog = {
  // 상태 배지 · 거르기 (MLS01 · MLS04 · MLE01)
  'Preparing files': '파일 준비 중', Exported: '내보냄', Restore: '되돌리기',
  'All your projects are archived.': '편집 작업을 모두 보관했어요.', 'See archived projects': '보관한 편집 작업 보기',
  'Project archived': '편집 작업을 보관했어요', 'Project restored': '편집 작업을 보관에서 꺼냈어요',
  'This project is archived': '보관한 편집 작업',
  'It’s hidden from your Media list. You can still open, edit and export it.': '내 미디어 목록에서는 숨겨져 있어요. 그래도 열고, 고치고, 내보낼 수 있어요.',
  // Needs attention (MLST)
  'The 3D model couldn’t be read': '3D 모델을 읽지 못했어요',
  'Photos and text still work. Check the files to see why, or replace the model in the work.': '사진과 글자는 그대로 쓸 수 있어요. ‘파일 확인’에서 이유를 살펴보거나 작품에서 모델을 바꿔 보세요.',
  'The 3D model is no longer available': '3D 모델을 더 이상 쓸 수 없어요',
  'The model version this project used was removed. Photos and text still work.': '이 편집 작업이 쓰던 모델 버전이 지워졌어요. 사진과 글자는 그대로 쓸 수 있어요.',
  'The last export didn’t finish': '마지막 내보내기가 끝나지 않았어요',
  'Nothing was saved and it didn’t count toward your limit. See what happened, then try again.': '저장된 것은 없고 한도에도 포함되지 않았어요. 무슨 일이 있었는지 확인한 다음 다시 시도해 보세요.',
  'See what happened': '무슨 일이 있었는지 보기', 'Export it': '내보내기',
  // Linked work is private (MLST)
  'This work isn’t public yet': '이 작품은 아직 공개되지 않았어요',
  'You can make and download videos from it. A shareable link isn’t created until the work is public, or you add an external link.': '영상은 만들고 내려받을 수 있어요. 작품을 공개하거나 외부 링크를 더하기 전에는 공유 링크가 생기지 않아요.',
  // No access · 오프라인 (MLST)
  'You can’t open this project': '편집 작업을 열 수 없음',
  'It may have been deleted, or it belongs to another account. Private projects, models, exports and jobs can only be opened by their owner.': '삭제됐거나 다른 계정의 편집 작업일 수 있어요. 비공개 편집 작업, 모델, 내보낸 파일, 내보내기 작업은 주인만 열 수 있어요.',
  'Back to my Media': '내 미디어로 돌아가기', 'You’re offline': '오프라인 상태', 'This page didn’t load': '화면을 불러오지 못함',
  'Your projects are safe. Connect to the internet and try again.': '편집 작업은 안전하게 남아 있어요. 인터넷에 연결한 뒤 다시 시도해 주세요.',
  'Your projects are safe. Try again in a moment.': '편집 작업은 안전하게 남아 있어요. 잠시 뒤에 다시 시도해 주세요.',
  // Feature not on phones (MLST)
  'Copy a link to open on my computer': '컴퓨터에서 열 링크 복사',
  'Couldn’t copy the link. Open Media on your computer instead.': '링크를 복사하지 못했어요. 컴퓨터에서 미디어 랩을 열어 주세요',
  // 작품 화면 · Work editor · 옛 작업 화면에서 들어오기
  'Make a video': '영상 만들기', 'Open project': '편집 작업 열기', 'Make a video project from this work': '이 작품으로 영상 만들기',
  'You already have a video project for {title}': '“{title}” 작품의 편집 작업이 이미 있어요',
  'Open it to keep going, or make a new one below.': '열어서 이어 작업하거나 아래에서 새로 만들어 보세요.',
  '{title} has no 3D model or photos yet': '“{title}” 작품에는 아직 3D 모델이나 사진이 없어요',
  'Add a model or photos to the work first, or start from something else below.': '작품에 모델이나 사진을 먼저 더하거나, 아래에서 다른 것으로 시작해 보세요.',
};

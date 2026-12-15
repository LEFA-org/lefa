// Ops › Funnel · Media Lab (ko) — components/media/OpsMediaFunnel (W2-1 · E-18 · N-13). staff만 보는 화면
import type { Catalog } from '..';

export const mediaW2a: Catalog = {
  // 단계 (열기 → 프로젝트 → 파일 → 미리보기 → 내보내기 시작 → 내보내기 완료)
  'Media Lab steps': '미디어 랩 단계',
  'Opened Media Lab': '미디어 랩 열기', 'Accounts that opened any Media Lab screen, once a day.': '미디어 랩 화면을 하나라도 연 계정이에요. 계정마다 하루에 한 번만 집계해요.',
  'Made a project': '편집 작업 만들기', 'Accounts that made a new video project.': '새 영상 편집 작업을 만든 계정이에요.',
  'Brought in files': '파일 담기', 'Accounts whose project got a 3D model, photos, videos, music or a logo — from a work or uploaded.': '편집 작업에 3D 모델, 사진, 영상, 음악, 로고를 담은 계정이에요. 작품에서 가져온 것과 올린 것을 모두 집계해요.',
  'Played the preview': '미리보기 재생', 'Accounts that pressed play in the Quick or Advanced editor.': '템플릿 화면이나 세부 편집 화면에서 재생을 누른 계정이에요.',
  'Started an export': '내보내기 시작', 'Accounts that started making an image or video. Try again counts as a new start.': '이미지나 영상을 만들기 시작한 계정이에요. 다시 시도도 새로 시작한 것으로 집계해요.',
  'Export finished': '내보내기 완료', 'Accounts with at least one finished image or video, including the older turntable maker.': '이미지나 영상을 하나 이상 끝까지 만든 계정이에요. 예전 회전 영상 만들기도 포함해요.',
  'Every Media Lab step is done by a signed-in creator, so each step is compared with the one just before it: of the accounts at the step before, how many also did this one in the period.':
    '미디어 랩의 모든 단계는 로그인한 창작자가 하기 때문에, 단계마다 바로 앞 단계와 견줘요. 앞 단계의 계정 가운데 이 기간에 이 단계까지 한 계정의 비율이에요.',
  'No one used Media Lab in these two periods yet.': '두 기간 모두 아직 미디어 랩을 쓴 사람이 없어요.',
  '{pct} went on from the step before': '앞 단계에서 이어 간 비율: {pct}',
  'Accounts that stopped here: {n}': '여기서 멈춘 계정: {n}',
  // 날 · 주별 표
  'Accounts per day': '날짜별 계정', 'Accounts per week': '주별 계정', 'Group the table by': '표 묶는 단위', Days: '날짜', Weeks: '주',
  'Week starting': '주 시작일', 'Nothing in this period.': '이 기간에는 없어요.',
  'Weeks start on Monday (UTC). Each cell counts an account once.': '주는 월요일(UTC)에 시작해요. 칸마다 한 계정은 한 번만 집계해요.',
  'Each cell counts an account once a day.': '칸마다 한 계정은 하루에 한 번만 집계해요.',
  // 내보내기 (렌더)
  'Finished, of finished or failed': '완료 비율 (완료 + 실패 중)', 'Typical time to finish': '보통 걸린 시간',
  'Exports started': '시작한 내보내기', 'Exports finished': '완료한 내보내기', 'Exports failed': '실패한 내보내기',
  'Counts exports, not accounts. The typical time is the middle value from start to finish. A tab that was closed or a cancelled export is neither finished nor failed.':
    '계정이 아니라 내보내기 수를 집계해요. 보통 걸린 시간은 시작부터 끝까지 걸린 시간의 가운데 값이에요. 탭을 닫았거나 취소한 내보내기는 완료에도 실패에도 넣지 않아요.',
  'Why exports failed': '내보내기가 실패한 이유', 'Error code': '오류 코드', 'Other reason': '그 밖의 이유',
  'Codes with fewer than 5 · {n}': '5번 미만인 코드 · {n}', 'No failed exports in this period.': '이 기간에는 실패한 내보내기가 없어요.',
  // 그 밖의 수
  'Also counted': '그 밖에 센 것',
  'Make a video on a work page': '작품 페이지의 영상 만들기', 'Make a video in Work editor': '작품 편집기의 영상 만들기', 'New project in My Media': '내 미디어의 새 편집 작업',
  'Accounts that came back to a project': '편집 작업에 다시 온 계정', 'Projects archived': '보관한 편집 작업',
  'Clicks count every time. Coming back means opening a project on a later day than it was made.': '누를 때마다 집계해요. 다시 왔다는 것은 만든 날보다 뒤의 날에 편집 작업을 열었다는 뜻이에요.',
  // 기기 · 브라우저
  'By device and browser': '기기 · 브라우저별', 'Device and browser': '기기 · 브라우저', 'Most common error': '가장 잦은 오류',
  Computer: '컴퓨터', Mobile: '모바일', Tablet: '태블릿', 'Other browser': '그 밖의 브라우저',
  'Other devices and browsers · {n}': '그 밖의 기기 · 브라우저 · {n}',
  'Only the kind of device and the browser family are kept, never the version or the full browser details. Groups with fewer than 5 exports are put together.':
    '기기 종류와 브라우저 계열만 남기고, 버전이나 브라우저 정보 원문은 남기지 않아요. 내보내기가 5번 미만인 묶음은 한데 모아요.',
  'No exports in this period.': '이 기간에는 내보내기가 없어요.',
};

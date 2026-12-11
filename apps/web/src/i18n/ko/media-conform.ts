// Media Lab 문구 슬라이스 (ko) — 엔딩 문구(Closing line) 칸의 상태와 Quick 안전영역 표시 (설계 ED18 · ED20 · ED26 · ED27). 영어 문장이 키다
import type { Catalog } from '..';

export const mediaConform: Catalog = {
  // Words › Closing line
  'Nothing shown': '보이는 것 없음',
  'Left empty, the ending has no closing line.': '비워 두면 엔딩에 끝맺는 말이 없어요.',
  'This template has no ending card, so there is no closing line. Pick {template} or another template with an ending.': '이 템플릿에는 엔딩 카드가 없어서 끝맺는 말도 없어요. ‘{template}’처럼 엔딩이 있는 템플릿을 골라 보세요.',
  'Fits the safe zone in 1 line.': '안전 영역 안에 한 줄로 들어가요.',
  'Fits the safe zone in {n} lines.': '안전 영역 안에 {n}줄로 들어가요.',
  'Wraps to {n} lines and doesn’t fit the safe zone. Shorten it to keep it visible.': '{n}줄로 나뉘어서 안전 영역에 들어가지 않아요. 보이게 하려면 줄여 주세요.',
  'Runs into the bottom {pct}%, where Reels covers the video. Use Move up in the preview, or shorten it.': '아래 {pct}% 구간에 걸쳐 있어요. 릴스가 영상을 가리는 곳이에요. 미리보기의 ‘위로 올리기’를 누르거나 끝맺는 말을 줄여 주세요.',
  'Runs outside the safe zone. Use Move in in the preview, or shorten it.': '안전 영역 밖에 있어요. 미리보기의 ‘안으로 옮기기’를 누르거나 끝맺는 말을 줄여 주세요.',
  'Runs outside the safe zone. Shorten it, or move the text in Fine-tune.': '안전 영역 밖에 있어요. 끝맺는 말을 줄이거나 세부 편집에서 글자를 옮겨 주세요.',
  '1 character too many. Shorten it to {max} or fewer.': '1자 초과예요. {max}자 이하로 줄여 주세요.',
  '{n} characters too many. Shorten it to {max} or fewer.': '{n}자 초과예요. {max}자 이하로 줄여 주세요.',
  // Quick 안전영역 표시
  'Top {pct}%': '위 {pct}%',
  'Bottom {pct}%': '아래 {pct}%',
  'Title and closing line are in the bottom {pct}%.': '제목과 끝맺는 말이 아래 {pct}% 구간에 있어요.',
  'Title is in the bottom {pct}%.': '제목이 아래 {pct}% 구간에 있어요.',
  'Closing line is in the bottom {pct}%.': '끝맺는 말이 아래 {pct}% 구간에 있어요.',
  'Text is in the bottom {pct}%.': '글자가 아래 {pct}% 구간에 있어요.',
  'Text is outside the safe zone.': '글자가 안전 영역 밖에 있어요.',
  'Move up': '위로 올리기',
  'Move in': '안으로 옮기기',
  'The safe zone is for 9:16 videos.': '안전 영역은 9:16 영상에만 있어요.',
  // 내보내기 확인 · 서버
  'The closing line is too long': '끝맺는 말이 너무 길어요',
  'It has {chars} characters and the limit is {max}. Shorten it in Words, under Closing line.': '{chars}자인데 한도는 {max}자예요. 문구의 끝맺는 말에서 줄여 주세요.',
  'Shorten the closing line first.': '먼저 끝맺는 말을 줄여 주세요.',
  'The closing line is too long. Shorten it and try again.': '끝맺는 말이 너무 길어요. 줄인 뒤 다시 해 주세요.',
};

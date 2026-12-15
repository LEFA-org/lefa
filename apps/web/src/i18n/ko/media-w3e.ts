// Media Lab v2 · 음악 비트 표시 · 비트에 맞춰 자르기 (ML-109) · 부품 묶음 회전 (ML-117) (ko) — editor/{BeatMarkers,Timeline,ModelPanel}, lib/media-beats
import type { Catalog } from '..';

export const mediaW3e: Catalog = {
  // 비트
  Beats: '비트',
  'Find beats': '비트 찾기',
  'Find again': '다시 찾기',
  'Remove beats': '비트 삭제',
  'Finding the beat… {pct}%': '비트를 찾는 중… {pct}%',
  'Beat finding progress': '비트 찾기 진행',
  'Find the beat to see it on the timeline, snap edits to it and cut scenes on the beat. The music stays on this device while we listen.':
    '비트를 찾으면 타임라인에 보이고, 편집이 비트에 붙고, 장면을 비트에 맞춰 자를 수 있어요. 비트를 찾는 동안 음악은 이 기기 밖으로 나가지 않아요.',
  '{n} beats · about {bpm} BPM': '비트 {n}개 · 약 {bpm} BPM',
  'from the first {n} seconds of the file': '파일 앞부분 {n}초에서 찾았어요',
  'Beats show as marks on the music row of the timeline. Scene and clip edges snap to them while Snap is on.':
    '비트는 타임라인의 음악 줄에 표시돼요. 붙이기를 켜 두면 장면과 클립 끝이 비트에 붙어요.',
  'Cut scenes to the beat': '장면을 비트에 맞추기',
  'Found {n} beats.': '비트를 {n}개 찾았어요.',
  'Moved {n} to the beat. Undo puts them back.': '{n} 비트에 맞췄어요. 되돌리기를 누르면 원래대로 돌아가요.',
  'unit:scene end': '장면 끝 {n}곳을',
  'No scene ends close enough to a beat. Scene ends move at most {n} s.': '비트와 충분히 가까운 장면 끝이 없어요. 장면 끝은 최대 {n}초까지만 옮겨요.',
  'This browser couldn’t read the music file.': '이 브라우저에서 음악 파일을 읽지 못했어요.',
  'We couldn’t find a steady beat in this music.': '이 음악에서 일정한 비트를 찾지 못했어요.',
  'Finding the beat took too long on this device. Try again, or use a shorter file.': '이 기기에서 비트를 찾는 데 너무 오래 걸렸어요. 다시 시도하거나 더 짧은 파일을 써 주세요.',
  'Those beats couldn’t be saved. Try finding them again.': '비트를 저장하지 못했어요. 다시 찾아 주세요.',
  'Snap to beats': '비트에 붙이기',
  // 부품 묶음 회전
  Turn: '회전 방향',
  Angle: '각도',
  'Spin around (upright axis)': '제자리에서 돌기 (세로 축)',
  'Tip forward (side-to-side axis)': '앞으로 기울기 (좌우 축)',
  'Tilt sideways (front-to-back axis)': '옆으로 기울기 (앞뒤 축)',
  '360° is one full turn. A negative angle turns the other way.': '360°가 한 바퀴예요. 음수로 쓰면 반대로 돌아요.',
  'The chosen parts turn together around their centre, like one piece.': '고른 부품이 한 덩어리처럼 가운데를 중심으로 함께 돌아요.',
  'The whole model turns around its centre. Pick a sub-model or a part to turn just that.': '모델 전체가 가운데를 중심으로 돌아요. 서브모델이나 부품을 고르면 그 부분만 회전해요.',
};

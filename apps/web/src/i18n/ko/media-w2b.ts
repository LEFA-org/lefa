// Media Lab · 결과를 계정에 보관하기 (ko, W2B · ML-027) — components/media/SavedOutput, routes/studio-media-project-{job,exports}, JobGrid · MyMedia · ProjectActions, lib/media-outputs(-config)
import type { Catalog } from '..';

export const mediaW2b: Catalog = {
  // 어디 있는지 · 보관하기
  'Where it’s kept': '보관 위치', 'On this device': '이 기기',
  'Saved to your account · expires {date}': '내 계정에 보관했어요. {date}까지 남아요', 'Not saved to your account': '내 계정에는 보관하지 않았어요',
  'Save to my account': '내 계정에 보관', 'Saved to your account': '내 계정에 보관했어요',
  'Saving to your account… {pct}%': '내 계정에 보관하는 중… {pct}%', 'Saving to your account': '내 계정에 보관하는 중',
  'Delete from my account': '내 계정에서 지우기', 'Deleted from your account': '내 계정에서 지웠어요',
  'Delete the copy in your account?': '계정에 보관한 사본을 지울까요?',
  'The saved copy is removed now. A file on this device stays where it is.': '보관한 사본을 바로 지워요. 이 기기에 있는 파일은 그대로 남아요.',
  'Make it again on this device to save a copy to your account.': '계정에 사본을 보관하려면 이 기기에서 다시 만들어 주세요.',
  'Only you can download it, from any device. There’s no public link.': '어느 기기에서든 나만 내려받을 수 있어요. 공개 링크는 없어요.',
  'Saving is optional. Saved copies are kept for {n} days and only you can download them.': '보관은 선택이에요. 보관한 사본은 {n}일 동안 남고 나만 내려받을 수 있어요.',
  '{left} of {total} left in your account': '계정 공간 {left} 남음(전체 {total})',
  'A copy is saved to your account until {date}. Only you can download it.': '사본이 {date}까지 내 계정에 보관돼요. 나만 내려받을 수 있어요.',
  'Copies you save to your account are kept for {n} days.': '내 계정에 보관한 사본은 {n}일 동안 남아요.',
  'It’s removed from this list, from this device and from your account. It still counts toward this month’s limit.': '이 목록, 이 기기, 내 계정에서 모두 지워져요. 이번 달 한도 계산에는 그대로 들어가요.',
  'Copies saved to your account stay until they expire or you delete them in Media › Exports.': '내 계정에 보관한 사본은 보관 기간이 끝나거나 미디어 › 내보내기에서 지울 때까지 남아요.',
  // 거절 (lib/media-outputs-config · media-outputs)
  'This file is larger than {max}, so it can’t be saved to your account. Download it instead.': '이 파일은 {max}보다 커서 계정에 보관할 수 없어요. 대신 내려받아 주세요.',
  'You’ve saved {count} files, which is the most you can keep. Delete one from your account first.': '보관할 수 있는 파일 {count}개를 모두 채웠어요. 먼저 계정에서 하나를 지워 주세요.',
  'Your account storage is full. {left} left, and this file is {size}. Delete a saved file first.': '계정 공간이 부족해요 (남은 공간 {left}, 이 파일 {size}). 먼저 보관한 파일을 지워 주세요.',
  'Choose a file to save.': '보관할 파일을 골라 주세요.',
  'That file doesn’t match this export. Download it and make it again.': '이 내보내기와 맞지 않는 파일이에요. 내려받은 뒤 다시 만들어 주세요.',
  'You’re doing that too often — wait a little and try again.': '너무 자주 하고 있어요. 잠시 뒤에 다시 해 주세요.',
};

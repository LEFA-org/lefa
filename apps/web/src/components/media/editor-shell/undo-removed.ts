// 지운 글자 되돌리기 (토스트의 Undo — 미리보기 도구 줄 · 폰 Words 시트의 끝 글 지우기가 같이 쓴다): 지운 뒤 다른 편집이 없었으면 이력 한 단계, 있었으면 지운 글자만 다시 넣는다.
// 그것도 안 되면 onFail (껍데기가 "위의 Undo를 쓰라"고 알린다)
import { restoreRemovedText } from '@api/lib/media-quick';
import type { Shell } from './useShell';

export function undoRemovedText(ed: Shell['ed'], before: Shell['s'], after: Shell['s'], onFail: () => void): void {
  if (ed.present() === after) { ed.undo(); return; }
  if (!ed.apply((x) => restoreRemovedText(x, before, after)).ok) onFail();
}

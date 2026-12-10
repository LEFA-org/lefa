// Media Lab · 書き出し · サンプル点検で見つかった案内文の修正 (ja) — 作成時間の案内は範囲で伝える (lib/media-export/estimate.ts、実測は config.ts ESTIMATE_HEURISTIC)。
// 英語の文がキーなので英語の画面はそのまま
import type { Catalog } from '..';

export const mediaFraming: Catalog = {
  'Keep this tab open while it works. A {seconds} second video usually takes {from} to {to} seconds on a recent laptop, and longer on slower devices.': '作成中はこのタブを開いたままにしてください。{seconds}秒の動画は最近のノートパソコンで通常{from}〜{to}秒、端末によってはもっとかかります。',
  'usually {from} to {to} seconds on a recent laptop, longer on slower devices': '最近のノートパソコンで通常{from}〜{to}秒、端末によってはもっとかかります',
};

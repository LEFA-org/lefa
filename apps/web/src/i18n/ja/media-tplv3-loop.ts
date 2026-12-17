// Media Lab テンプレート刷新 S4 (ja) — Infinite Loop: テンプレートカード · Loop欄(Variant · ループ確認) · 品質チェック · 書き出しパネルのエンディング案内とつなぎ目の確認 (設計 F9 · F9b · F9c · F9d)
import type { Catalog } from '..';

export const mediaTplV3Loop: Catalog = {
  'Infinite Loop': '無限ループ',
  'A short clip that repeats forever.': '最後が最初につながって、ずっと繰り返される短い動画です。',
  'A six-second clip whose last frame leads straight into the first, so it repeats without a jump. Pick Orbit, Expand and collapse, or Build and break. No text, and no ending card by default.':
    '最後のフレームが最初のフレームにそのままつながる6秒の動画なので、途切れずに繰り返せます。回り込み、広げて戻す、組んで壊す、から選べます。文字とエンディングカードは初期設定ではありません。',
  'The camera circles the model once and meets itself. Other variants pull the parts apart or build them again.': 'カメラがモデルを一周して最初の位置に戻ります。ほかの方式では、パーツを広げたり、組み直したりします。',
  'Photos alone can’t make a loop.': '写真だけではループを作れません。',
  'Expand and collapse': '広げて戻す',
  'Build and break': '組んで壊す',
  Break: '壊す',
  Variant: '方式',
  'The camera circles once and meets itself.': 'カメラが一周して最初の位置に戻ります。',
  'Parts spread out and pull back in.': 'パーツが広がって、また集まります。',
  'The model breaks apart, then builds again.': 'モデルが壊れて、また組み上がります。',
  'Loop variant: {name}': 'ループの方式: {name}',
  'Loop check': 'ループ確認',
  Seamless: 'なめらかです',
  'Check the seam': 'つなぎ目を確認',
  'The last frame leads smoothly into the first.': '最後のフレームが最初のフレームになめらかにつながっています。',
  'The last frame jumps to the first, so the loop shows a hitch. Try Orbit, or make the move shorter.': '最後のフレームから最初のフレームに移るときに飛ぶので、繰り返すと途切れて見えます。回り込みに変えるか、動きを短くしてみてください。',
  'Change at the seam: {ratio}× a normal frame step (limit {max}×, TBD)': 'つなぎ目の変化: 通常の1フレームの変化の{ratio}倍 (上限{max}倍、TBD)',
  'The loop shows a hitch at the seam': 'ループのつなぎ目が途切れて見えます',
  'The loop closes smoothly': 'ループのつなぎ目は自然です',
  'The ending card comes after the last frame, so the end doesn’t lead into the start. Turn the ending off to keep the loop.': 'エンディングカードが最後のフレームのあとに付くので、最後が最初につながりません。ループを保つにはエンディングをオフにしてください。',
  'The last frame jumps to the first. Try Orbit, or make the move shorter.': '最後のフレームから最初のフレームに移るときに飛びます。回り込みに変えるか、動きを短くしてみてください。',
  'Loops start with the ending off. With an ending, the end no longer leads into the start.': 'ループ動画はエンディングがオフになっています。エンディングを付けると、最後が最初につながらなくなります。',
  'The ending breaks the loop. It will look like a jump when the video repeats.': 'エンディングを付けると、最後が最初につながりません。繰り返したときに途切れて見えます。',
};

// Media Lab テンプレート刷新 S14 (ja) — Build Story: 名前 · 一行 · 説明 · 区間 · 選択(ステップ表示 · 前のパーツを半透明 · 一時停止)
import type { Catalog } from '..';

export const mediaTplv3Story: Catalog = {
  'Build Story': 'ビルドストーリー',
  'Your real build, one step at a time.': '実際の組み立てを、一歩ずつ見せます。',
  'Shows the finished model, then rebuilds it step by step in the real order from your file. The camera follows the part being added, calmly. You can show the step number, fade the earlier parts, or pause when a submodel is done. Only for files with build steps.':
    '完成したモデルを見せたあと、ファイルにある実際の順番で一歩ずつ組み立て直します。カメラは、置かれるパーツを落ち着いて追いかけます。ステップ番号を出したり、先に置いたパーツを薄くしたり、サブモデルが完成したときに少し止めたりできます。組み立て手順があるファイルでのみ使えます。',
  'Finished again': '完成にもう一度',
  'Builds it again in the real step order, with the camera on the part being added.': '実際のステップ順に組み立て直し、カメラは置かれるパーツに向きます。',
  'Returns to the finished model with your name.': '完成したモデルに戻り、あなたの名前が出ます。',
  'Fade earlier parts': '前のパーツを薄く',
  'Build story': 'ビルドストーリー',
  'The parts are added in the real build order from your file.': 'パーツは、ファイルにある実際の組み立て順で置かれます。',
  'Your file has {n} steps. To fit the video, neighbouring steps are shown together ({g} groups, still in order).': 'このファイルにはステップが{n}個あります。動画に収めるため、隣り合うステップをまとめて見せます({g}グループ、順番はそのままです)。',
  'Show step numbers': 'ステップ番号を表示',
  'Shows “Step 3 / 12” while each step is added.': 'ステップが置かれる間、「Step 3 / 12」のように番号が出ます。',
  'Step {n} / {total}': 'ステップ {n} / {total}',
  'Parts already placed turn translucent when the next step starts, so the new one stands out.': '次のステップが始まると、置いたパーツが半透明になり、新しいパーツが目立ちます。',
  'Your file has {n} steps. Fading is off for builds this long.': 'このファイルにはステップが{n}個あります。これだけ長い組み立てでは、薄くする機能は使えません。',
  'Pause when a submodel is done': 'サブモデルが完成したら止める',
  'Holds for a moment after each submodel is finished.': 'サブモデルが一つ完成するたびに、少し止まります。',
  'Needs two or more submodels.': 'サブモデルが2つ以上必要です。',
  'Build story updated': 'ビルドストーリーを変更しました',
  'Step numbers on': 'ステップ番号オン',
  'Earlier parts faded': '前のパーツを薄く',
  'Pauses on': '一時停止オン',
};

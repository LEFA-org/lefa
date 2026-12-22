// Media Lab v2 · 映像の演出: ディレクターテンプレート · ディテールの選択 (ja) — media-scene/templates(ディレクターのレシピ) · components/media/quick/DetailSpots · routes/studio-media-project-quick
import type { Catalog } from '..';

export const mediaDirector: Catalog = {
  // テンプレート
  'Hero Reveal': '主役のお披露目',
  'The model first, two details, then the other side.': 'まずモデルを見せ、ディテールを2か所映してから反対側に回ります。',
  'Opens on the finished model at its best angle, shows its name on a low silhouette, cuts close to two details, then returns to the other side and ends on your name. Hard cuts, small camera moves.':
    '完成したモデルをいちばん良い角度から見せて始まり、低い位置からのシルエットに作品名を出したあと、ディテールを2か所近くで見せます。そのあと反対側に回り、あなたの名前で終わります。シーンはカットで切り替わり、カメラは少しだけ動きます。',
  'Detail Shorts': 'ディテール・ショート',
  'Three details, then the whole model.': 'ディテールを3か所見せてから、モデル全体を見せます。',
  'Three quick close-ups of the details that stand out, then the whole model with its part count, and an ending with your name. Made for short vertical videos.':
    '目立つディテールを3か所テンポよく近くで見せ、パーツ数と一緒にモデル全体を見せてから、あなたの名前で終わります。短い縦長の動画向けです。',
  'Gallery Walk': 'ギャラリー巡り',
  'Cinematic Assembly': 'シネマティック組み立て', // 削除したテンプレート — 古いプロジェクトの案内にだけ使う
  'Front, sides and details of a building.': '建物の正面、側面、ディテールを順に見せます。',
  'For buildings and dioramas: the whole silhouette, the front and its size, a main area, the far side, a close detail and a wide view, then the work name and your name.':
    '建物やジオラマ向けです。全体のシルエットから始めて、正面とサイズ、主な部分、反対側を順に見せ、ディテールに寄ってから引いて全景を映し、作品名とあなたの名前で終わります。',
  'Assembly Preview': '組み立てプレビュー',
  'The real build steps, start to finish.': '実際の組み立て手順を最初から最後まで見せます。',
  'The finished model, then its base, the middle steps and the last steps in the real build order from your file, and the finished model again. Only for files with build steps.':
    '完成したモデルを見せたあと、ファイルにある実際の組み立て順に土台、途中の手順、最後の手順を見せ、もう一度完成した姿に戻ります。組み立て手順があるファイルでのみ使えます。',
  // シーン
  Hero: 'オープニング', Silhouette: 'シルエット', 'Detail 1': 'ディテール1', 'Detail 2': 'ディテール2', 'Detail 3': 'ディテール3', 'Other side': '反対側', Ending: 'エンディング',
  'Front and size': '正面とサイズ', 'Far side': '裏側', 'Wide view': '全景', 'Finished model': '完成した姿', Base: '土台', 'Last steps': '最後の手順',
  // 必要なもの
  'Submodels or build steps': 'サブモデルまたは組み立て手順',
  'Details are picked from them. Without them, the video shows the whole model.': 'ディテールはここから選びます。ない場合、動画にはモデル全体だけが映ります。',
  'With photos only, the details are skipped and each photo gets a gentle zoom.': '写真だけの場合、ディテールは省かれ、写真ごとにゆっくりズームします。',
  'Photos alone can’t show build steps.': '写真だけでは組み立て手順を見せられません。',
  'Only offered when the file has real build steps. The order is never made up.': 'ファイルに実際の組み立て手順があるときだけ選べます。順番を勝手に作ることはありません。',
  // カメラプリセット (3Dビューアのパーツ「Focus」ボタンとはキーを分ける)
  'Focus shot': 'ディテールカット',
  // Quick Create · ディテールの選択
  'Detail {n}': 'ディテール{n}',
  'Needs build steps in the file': 'ファイルに組み立て手順が必要です',
};

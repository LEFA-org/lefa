// Media Lab v2 · 映像の演出: ディレクターテンプレート · ディテールの選択 (ja) — media-scene/templates(ディレクターのレシピ) · components/media/quick/DetailSpots · routes/studio-media-project-quick
import type { Catalog } from '..';

export const mediaDirector: Catalog = {
  // テンプレート
  'Hero Reveal': 'ヒーローリビール',
  'The model first, two details, then the other side.': 'まずモデルを見せ、ディテールを2か所映してから反対側に回ります。',
  'Opens on the finished model at its best angle, shows its name on a low silhouette, cuts close to two details, then returns to the other side and ends on your name. Hard cuts, small camera moves.':
    '完成したモデルをいちばん良い角度から見せて始まり、低い位置からのシルエットに作品名を出したあと、ディテールを2か所近くで見せます。そのあと反対側に回り、あなたの名前で終わります。シーンはカットで切り替わり、カメラは少しだけ動きます。',
  'Detail Shorts': 'ディテールショート',
  'Three details, then the whole model.': 'ディテールを3か所見せてから、モデル全体を見せます。',
  'Three quick close-ups of the details that stand out, then the whole model with its part count, and an ending with your name. Made for short vertical videos.':
    '目立つディテールを3か所テンポよく近くで見せ、パーツ数と一緒にモデル全体を見せてから、あなたの名前で終わります。短い縦長の動画向けです。',
  'Gallery Walk': 'ギャラリーウォーク',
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
  'the finished model at a three-quarter angle': '完成したモデルを斜めから見せます',
  'a low angle with the work name': '低い角度から作品名を出します',
  'close on the first detail': '1つ目のディテールに寄ります',
  'close on a second detail': '2つ目のディテールに寄ります',
  'the opposite three-quarter with the part count': '反対側の斜めからパーツ数を出します',
  'the whole model, the work name and your name': 'モデル全体を見せ、作品名とあなたの名前を出します',
  'the detail that stands out most': 'いちばん目立つディテールを見せます',
  'a second detail': '2つ目のディテールを見せます',
  'a third detail': '3つ目のディテールを見せます',
  'back to the whole model with the part count': 'モデル全体に戻ってパーツ数を出します',
  'the work name and your name': '作品名とあなたの名前を見せます',
  'the whole model from the front': 'モデル全体を正面から見せます',
  'a straight front view with the name and size': '真正面から作品名とサイズを出します',
  'a main area up close': '主な部分に寄ります',
  'the back of the model': 'モデルの裏側を見せます',
  'a second area up close': '別の部分に寄ります',
  'the whole model from higher up': '少し高い位置からモデル全体を見せます',
  'the finished model with the work name': '完成したモデルと作品名を見せます',
  'the first steps': '最初の手順を見せます',
  'the middle steps in order': '途中の手順を順番に見せます',
  'the last steps': '最後の手順を見せます',
  'the other side with the part count': '反対側に回ってパーツ数を出します',
  // 必要なもの
  'Submodels or build steps': 'サブモデルまたは組み立て手順',
  'Details are picked from them. Without them, the video shows the whole model.': 'ディテールはここから選びます。ない場合、動画にはモデル全体だけが映ります。',
  'With photos only, the details are skipped and each photo gets a gentle zoom.': '写真だけの場合、ディテールのシーンは省かれ、写真ごとにゆっくりズームします。',
  'Photos alone can’t show build steps.': '写真だけでは組み立て手順を見せられません。',
  'Only offered when the file has real build steps. The order is never made up.': 'ファイルに実際の組み立て手順があるときだけ選べます。順番を勝手に作ることはありません。',
  'That template isn’t available for this purpose.': 'この目的ではそのテンプレートを使えません。',
  // カメラ — 'Focus' は project.ts(3Dビューアのパーツ「Focus」ボタン)と同じキーで、この値が上書きする: どちらにも合う語にする
  Focus: 'フォーカス',
  // Quick Create · ディテールの選択
  'Detail spots': 'ディテールのシーン',
  'Detail {n}': 'ディテール{n}',
  'Group {n}': 'パーツのまとまり{n}',
  'No detail picked': 'ディテールが選ばれていません',
  Swap: '入れ替える',
  'Swap {name}': '{name}を入れ替える',
  'This model has no submodels or build steps to pick details from, so the video shows the whole model.': 'このモデルにはディテールを選べるサブモデルや組み立て手順がないため、動画にはモデル全体だけが映ります。',
  'Close-ups of parts of your model. Turn one off to skip its scene. Details never get text on top.': 'モデルの一部に寄って見せるシーンです。オフにするとそのシーンは省かれます。ディテールの上には文字を置きません。',
  'Choose a detail': 'ディテールを選ぶ',
  'Picked from the submodels or build steps in your file. The best scored come first.': 'ファイルのサブモデルや組み立て手順から選びました。スコアの高い順に並べています。',
  'Details to choose from': '選べるディテール',
  'Already in the video': 'すでに動画に入っています',
  'Needs build steps in the file': 'ファイルに組み立て手順が必要です',
};

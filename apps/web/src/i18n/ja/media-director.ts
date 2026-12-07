// Media Lab v2 · 映像の演出: ディレクターテンプレート · ディテールの選択 (ja) — media-scene/templates(ディレクターのレシピ) · components/media/quick/DetailSpots · routes/studio-media-project-quick
import type { Catalog } from '..';

export const mediaDirector: Catalog = {
  // テンプレート
  'Hero Reveal': 'ヒーローリビール',
  'The model first, two details, then the other side.': 'まず作品、次にディテールを2か所、最後に反対側を見せます。',
  'Opens on the finished model at its best angle, shows its name on a low silhouette, cuts close to two details, then returns to the other side and ends on your name. Hard cuts, small camera moves.':
    '完成した作品をいちばん良い角度から見せて始まり、低いシルエットに名前を出したあと、ディテールを2か所近くで見せます。そのあと反対側に戻り、作った人の名前で終わります。場面はすぐに切り替わり、カメラは少しだけ動きます。',
  'Detail Shorts': 'ディテールショート',
  'Three details, then the whole model.': 'ディテールを3か所見せてから作品全体を見せます。',
  'Three quick close-ups of the details that stand out, then the whole model with its part count, and an ending with your name. Made for short vertical videos.':
    '目立つディテールを3か所すばやく近くで見せ、パーツ数とともに作品全体を見せてから、作った人の名前で終わります。短い縦長の動画向けです。',
  'Gallery Walk': 'ギャラリーウォーク',
  'Front, sides and details of a building.': '建物の正面、側面、ディテールを順に見せます。',
  'For buildings and dioramas: the whole silhouette, the front and its size, a main area, the far side, a close detail and a wide view, then the work name and your name.':
    '建物やジオラマ向けです。全体のシルエット、正面とサイズ、主な部分、反対側、近くのディテール、広い全景を見せてから、作品名と作った人の名前で終わります。',
  'Assembly Preview': '組み立てプレビュー',
  'The real build steps, start to finish.': '実際の組み立て手順を最初から最後まで見せます。',
  'The finished model, then its base, the middle steps and the last steps in the real build order from your file, and the finished model again. Only for files with build steps.':
    '完成した作品を見せたあと、ファイルにある実際の組み立て順に土台、途中の手順、最後の手順を見せ、もう一度完成した姿に戻ります。組み立て手順があるファイルでのみ使えます。',
  // 場面
  Hero: '最初の場面', Silhouette: 'シルエット', 'Detail 1': 'ディテール1', 'Detail 2': 'ディテール2', 'Detail 3': 'ディテール3', 'Other side': '反対側', Ending: 'エンディング',
  'Front and size': '正面とサイズ', 'Far side': '裏側', 'Wide view': '全景', 'Finished model': '完成した姿', Base: '土台', 'Last steps': '最後の手順',
  'the finished model at a three-quarter angle': '完成した作品を斜めの角度から',
  'a low angle with the work name': '低い角度から作品名と一緒に',
  'close on the first detail': '1つ目のディテールを近くで',
  'close on a second detail': '2つ目のディテールを近くで',
  'the opposite three-quarter with the part count': '反対側の斜めの角度からパーツ数と一緒に',
  'the whole model, the work name and your name': '作品全体と作品名、作った人の名前',
  'the detail that stands out most': 'いちばん目立つディテール',
  'a second detail': '2つ目のディテール',
  'a third detail': '3つ目のディテール',
  'back to the whole model with the part count': 'パーツ数と一緒に作品全体に戻る',
  'the work name and your name': '作品名と作った人の名前',
  'the whole model from the front': '正面から見た作品全体',
  'a straight front view with the name and size': '真正面から名前とサイズと一緒に',
  'a main area up close': '主な部分を近くで',
  'the back of the model': '作品の裏側',
  'a second area up close': '別の部分を近くで',
  'the whole model from higher up': '少し高い位置から見た作品全体',
  'the finished model with the work name': '作品名と一緒に完成した姿',
  'the first steps': '最初の手順',
  'the middle steps in order': '途中の手順を順番に',
  'the last steps': '最後の手順',
  'the other side with the part count': 'パーツ数と一緒に反対側',
  // 必要なもの
  'Submodels or build steps': 'サブモデルか組み立て手順',
  'Details are picked from them. Without them, the video shows the whole model.': 'ここからディテールを選びます。ない場合、動画は作品全体だけを見せます。',
  'With photos only, the details are skipped and each photo gets a gentle zoom.': '写真だけの場合、ディテールの場面は省かれ、写真ごとにゆっくりズームします。',
  'Photos alone can’t show build steps.': '写真だけでは組み立て手順を見せられません。',
  'Only offered when the file has real build steps. The order is never made up.': 'ファイルに実際の組み立て手順があるときだけ選べます。順番を作ることはありません。',
  'That template isn’t available for this purpose.': 'この目的ではそのテンプレートを使えません。',
  // カメラ
  Focus: 'ディテールを見る',
  // Quick Create · ディテールの選択
  'Detail spots': 'ディテール',
  'Detail {n}': 'ディテール{n}',
  'Group {n}': 'まとまり{n}',
  'No detail picked': 'ディテールが選ばれていません',
  Swap: '入れ替える',
  'Swap {name}': '{name}を入れ替える',
  'This model has no submodels or build steps to pick details from, so the video shows the whole model.': 'このモデルにはディテールを選べるサブモデルや組み立て手順がないため、動画は作品全体だけを見せます。',
  'Close-ups of parts of your model. Turn one off to skip its scene. Details never get text on top.': '作品の一部を近くで見せる場面です。オフにするとその場面は省かれます。ディテールの上に文字は置きません。',
  'Choose a detail': 'ディテールを選ぶ',
  'Picked from the submodels or build steps in your file. The best scored come first.': 'ファイルのサブモデルや組み立て手順から選びました。点数の高いものから並べています。',
  'Details to choose from': '選べるディテール',
  'Already in the video': 'すでに動画にあります',
  'Needs build steps in the file': 'ファイルに組み立て手順が必要です',
};

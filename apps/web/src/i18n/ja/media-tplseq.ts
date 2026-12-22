// Media Lab Exploded Assembly · Dynamic Assembly (ja) — テンプレート名 · 一言 · 説明 · 区間の要約 · 必要なもの · シーン名 · シーンのプロパティ「Assembly sequence」 · Make it yours (分解の距離 · 最後にばらける)
import type { Catalog } from '..';

export const mediaTplseq: Catalog = {
  // テンプレートのカード · 詳細
  'Exploded Assembly': '広がって組み立て',
  'Parts spread out in space, then gather into place.': 'パーツが空中に広がり、ひとつずつ所定の位置に集まります。',
  'Parts spread out, then gather into place.': 'パーツが広がり、所定の位置に集まります。',
  'Opens on a close-up of the finished model, then the parts hover spread out in space and gather into place group by group while the camera moves around the model, and ends on the finished model with your name. You can end by letting it fall apart again.':
    '完成したモデルのディテールをアップで見せて始まります。続いてパーツが空中に広がったまま浮かび、グループごとに順番に所定の位置へ集まり、カメラがモデルの周りを回って追いかけます。最後は完成したモデルとあなたの名前を見せます。お好みで、最後にパーツがもう一度ばらけるように終わらせることもできます。',
  'Parts hover spread out, then gather into place group by group.': 'パーツが広がったまま浮かび、グループごとに順番に所定の位置へ集まります。',
  'The finished model appears with your name.': '完成したモデルとあなたの名前を見せます。',
  'With steps, parts gather in the real build order. Without them, parts gather from the bottom up, which is a guess and not the real order.': '組み立て手順があれば実際の順番で集まります。なければ下から上へ集まりますが、実際の順番ではなく見栄えを考えた推測です。',
  'Dynamic Assembly': 'ダイナミック組み立て',
  'Each scene builds a different way.': 'シーンごとに違う方法で組み立てます。',
  'Opens on a close-up of the finished model, then builds it in a few scenes, each with its own way of assembling that fits your model, then slows down for the last big part and ends on a reveal with your name. You can change how any scene builds.':
    '完成したモデルのディテールをアップで見せて始まります。続いて、いくつかのシーンに分けて、モデルに合った違う方法で組み立てます。最後の大きなパーツでは速度を落とし、完成したモデルとあなたの名前で締めくくります。シーンごとの組み立て方は変更できます。',
  'A few build scenes, each with its own assembly style.': '組み立てシーンがいくつか続き、シーンごとに組み立て方が違います。',
  // Hook · Reveal 区間の要約 · Dynamic Assembly に必要なもの · ハイライトの強さ · 広がる距離の選択肢 (削除した Cinematic Assembly のカタログから移した)
  'A close-up of one detail of the finished model.': '完成したモデルのディテールを一か所、アップで見せます。',
  'The camera pulls back to the finished model with your name.': 'カメラが引いて、完成したモデルとあなたの名前を見せます。',
  'With steps, parts follow the real build order. Without them, parts are shown from the bottom up, which is a guess and not the real order.': '組み立て手順があれば実際の順番に従います。なければ下から上へ積みますが、実際の順番ではなく見栄えを考えた推測です。',
  'Subtle': '控えめ', 'Normal': '標準', 'Strong': '強め',
  'Near': '近め',
  // シーン名 (Dynamic Assembly の組み立てシーン · まだ置かれていないパーツの行)
  'Opening build': '最初の組み立て', 'Middle build': '途中の組み立て', 'Final part': '最後のパーツ', 'Not placed yet': 'まだ置かれていません',
  // シーンのプロパティ: Assembly sequence
  'Assembly sequence': '組み立て方',
  'Assembly sequence updated': '組み立て方を変更しました',
  'Couldn’t change how this scene builds': 'このシーンの組み立て方を変更できませんでした',
  'Couldn’t read the 3D model, so the sequence can’t be changed here.': '3Dモデルを読み込めなかったため、ここでは組み立て方を変更できません。',
  'Reading the 3D model. You can change the sequence in a moment.': '3Dモデルを読み込み中です。しばらくすると組み立て方を変更できます。',
  'Reset all': 'すべて元に戻す',
  '{name}: reset': '{name}: 元に戻す',
  'Choose submodels': 'サブモデルを選ぶ',
  'Far': '遠め',
  'Sharp stop': 'くっきり止まる', 'Long slow stop': '長く減速',
  // Make it yours: Exploded Assembly
  'How far the parts spread out before they gather into place.': 'パーツが所定の位置に集まる前に、どれだけ遠くへ広がるかを決めます。',
  'End with it falling apart': '最後にばらけて終わる',
  'After the finished model, the parts spread out again.': '完成したモデルを見せたあと、パーツがもう一度広がります。',
  'Close spread': '近めに広げる', 'Wide spread': '遠めに広げる', 'Falls apart at the end': '最後にばらける',
  'Exploded Assembly updated': '広がって組み立てを更新しました',
};

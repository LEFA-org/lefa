// Media Lab Fine-tune 전환 고르기 (ja) — components/media/editor/TransitionPicker · TransitionLane · TransitionSheet · Rail Effects (슬라이스 D · 전환)
import type { Catalog } from '..';

export const mediaFtTransitions: Catalog = {
  'Applied to the other scenes': '他のシーンにも適用しました',
  'Apply to all transitions': 'すべてのトランジションに適用',
  'Flash': 'フラッシュ',
  'From the bottom': '下から',
  'How each scene comes in. Pick a scene on the timeline to set its length and direction.': 'シーンの入り方を選びます。長さと向きは、タイムラインでシーンを選んで変更します。',
  'Into {scene}': '{scene}へのトランジション',
  'Plays over the first {n} s of this scene. Longest: {max} s, half of the shorter neighbouring scene.': 'このシーンの最初の{n}秒間で再生されます。最長は{max}秒で、隣り合うシーンの短いほうの半分までです。',
  'Plays over the first {n} s of this scene. Longest: {max} s.': 'このシーンの最初の{n}秒間で再生されます。最長は{max}秒です。',
  'Push': 'プッシュ',
  'Something else changed after this, so Undo here would undo the wrong thing. Use Undo at the top to step back.': 'この後に別の編集があったため、ここで元に戻すと別の操作が戻ってしまいます。上部の「元に戻す」を使ってください。',
  'The first scene has nothing before it, so it has no transition in.': '最初のシーンは前に何もないため、入りのトランジションはありません。',
  'The new scene comes in from the bottom.': '新しいシーンが下から入ってきます。',
  'The new scene comes in from the left.': '新しいシーンが左から入ってきます。',
  'The new scene comes in from the right.': '新しいシーンが右から入ってきます。',
  'The new scene comes in from the top.': '新しいシーンが上から入ってきます。',
  'The other scenes already have this transition': '他のシーンにはすでに同じトランジションがあります',
  'This is longer than the {max} s that fits. Drag it shorter.': '収まる長さ({max}秒)を超えています。ドラッグして短くしてください。',
  'Transition into Scene {n}': 'シーン{n}へのトランジション',
  'Transition into Scene {n}: {name}, {len} seconds': 'シーン{n}へのトランジション · {name} · {len}秒',
  'Transition duration': 'トランジションの長さ',
  'Wipe': 'ワイプ',
  '{n} of them are shorter, so they got the longest length that fits.': 'そのうち{n}シーンは短いため、収まる最長の長さに短縮しました。',
  '{n} seconds': '{n}秒',
};

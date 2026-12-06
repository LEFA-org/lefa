// Media Lab v2 エディター · Camera · Model パネルとタイムラインの Camera · Model 行 (ja) — components/media/editor/{CameraPanel,ModelPanel,motion-ui,Timeline}
import type { Catalog } from '..';

export const mediaEditorCamera: Catalog = {
  // Camera (MLE02)
  Preset: 'プリセット', Dolly: '近づく', Pan: '横に動く', 'Fly-through': '通り抜け',
  'Starts from a safe frame around the whole model.': 'モデル全体が画面に収まる位置から始まります。',
  'Keyframes edited. Pick a preset to start over from a safe frame.': 'キーフレームを編集しました。プリセットを選ぶと安全な画面からやり直します。',
  'Pose at {time}': '{time} のカメラ', Target: '注視点', 'Field of view': '画角', Easing: '動きのカーブ',
  'Model centre': 'モデルの中心', 'Top of the model': 'モデルの上端', 'Base of the model': 'モデルの底', 'Custom point': '指定した点',
  'Studs from the model centre: across, up, towards you.': 'モデルの中心からのスタッド数：横、上、手前。',
  'How the camera moves from this keyframe to the next.': 'このキーフレームから次のキーフレームまでのカメラの動き方です。',
  'Changing the pose here adds a keyframe at the playhead.': 'ここでカメラを変えると、再生位置にキーフレームが追加されます。',
  'Part of the model is outside the frame here.': 'ここではモデルの一部が画面からはみ出します。',
  'Field of view is {min}° to {max}°.': '画角は {min}°から {max}°までです。',
  Linear: '一定', 'Ease in': 'ゆっくり始まる', 'Ease out': 'ゆっくり止まる', 'Ease in-out': 'ゆっくり始まって止まる',
  Keyframes: 'キーフレーム', End: '終わり', Middle: '中間', 'Keyframe {n}': 'キーフレーム {n}',
  'Previous keyframe': '前のキーフレーム', 'Next keyframe': '次のキーフレーム', 'Add keyframe at playhead': '再生位置にキーフレームを追加',
  'Delete keyframe at {time}': '{time} のキーフレームを削除', '{name} at {time}. Alt and arrow keys move it.': '{time} の{name}。Alt と矢印キーで移動します。',
  'A camera needs at least one keyframe.': 'カメラにはキーフレームが1つ以上必要です。',
  'Scene {n} · keyframe {i} of {count}': 'シーン {n} · キーフレーム {i}/{count}', 'Scene {n} · {count} keyframes': 'シーン {n} · キーフレーム {count}個',
  'Scene {n} is a photo scene. Photos get a gentle zoom instead of a camera move.': 'シーン {n} は写真のシーンです。写真はカメラが動く代わりにゆっくりズームします。',
  // Model animation (MLE03)
  'Model animation': 'モデルアニメーション', 'Animations in scene {n}': 'シーン {n} のアニメーション', 'No model animation in this scene yet.': 'このシーンにはまだモデルアニメーションがありません。',
  'Add animation': 'アニメーションを追加', 'Delete animation': 'アニメーションを削除', Assemble: '組み立て',
  'Uses your model’s build steps: {n} steps found.': 'モデルの組み立てステップを使います：{n} ステップが見つかりました。', 'Uses your model’s build steps.': 'モデルの組み立てステップを使います。',
  'This file has no build steps, so bricks land in a random order.': 'このファイルには組み立てステップがないため、ブロックはランダムな順番で置かれます。',
  'Bricks land from the bottom up.': 'ブロックが下から上へ置かれます。', 'Bricks land in a random order. Change the seed for another order.': 'ブロックがランダムな順番で置かれます。シードを変えると順番が変わります。',
  'Parts move apart and come back.': 'パーツが広がって、また戻ります。', 'The chosen parts stay bright while the rest dims.': '選んだパーツは明るいまま、ほかは暗くなります。',
  'Pick which parts to highlight.': '強調するパーツを選んでください。',
  Timing: 'タイミング', 'Starts at': '開始', 'Seconds from the start of the scene.': 'シーンの始まりからの秒数です。',
  'Whole model': 'モデル全体', 'Sub-model: {name}': 'サブモデル：{name}', 'Parts from step {n}': 'ステップ {n} のパーツ', 'Chosen parts': '選んだパーツ',
  Order: '順番', 'By build step': '組み立てステップ順', Random: 'ランダム', 'Bottom to top': '下から上へ',
  'From above': '上から', 'From below': '下から', 'From the left': '左から', 'From the right': '右から', 'From the front': '前から', 'From the back': '後ろから', Outward: '外側へ',
  Distance: '距離', studs: 'スタッド', 'Dim the rest': 'ほかを暗く', 'Random seed': 'ランダムシード',
  'At the end': '最後に', 'Every brick returns to its original place, so the model is never changed.': 'すべてのブロックが元の位置に戻るので、モデルは変わりません。',
  'Scene {n} is a photo scene. Model animation needs a 3D scene.': 'シーン {n} は写真のシーンです。モデルアニメーションは 3D シーンで使えます。',
  'That doesn’t fit inside this scene.': 'このシーンに収まりません。',
  // タイムラインの Camera · Model 行
  'Camera for scene {n}: {name}': 'シーン {n} のカメラ：{name}', 'Camera keyframe {i} of {count}, {time}': 'カメラのキーフレーム {i}/{count}、{time}',
  '{name}, {from} to {to}': '{name}、{from} から {to} まで',
};

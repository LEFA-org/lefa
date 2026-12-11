// Media Lab Quick "Camera path" (ja) — components/media/quick/CameraPath.tsx · QuickPreview 지도 (편집기 D9 · ED13~ED17)
// 쪽 이름(Front|side 등) · From · To · Height · Auto · Whole model은 이미 있는 것을 쓴다
import type { Catalog } from '..';

export const mediaCamera: Catalog = {
  'Camera path': 'カメラの経路',
  'Set by you': '自分で設定',
  'Needs a look|camera': '確認が必要です',
  'Cut to steer': 'カメラを動かすカット',
  'Cut {n} · {name}': 'カット{n} · {name}',
  'Camera path · Cut {n}': 'カメラの経路 · カット{n}',
  'Above|height': '上', 'Level|height': '目の高さ', 'Below|height': '下',
  'above|height': '上', 'level|height': '目の高さ', 'below|height': '下',
  '{side}, {height}': '{side}・{height}',
  'front|where': '正面', 'right|where': '右', 'back|where': '背面', 'left|where': '左',
  'a little above': '少し上', 'at eye level': '目の高さ', 'a little below': '少し下',
  'Starts from the {side}, {height}.': '{side}の{height}から始まります。',
  'Auto picks where it starts.': '始まりは自動で決まります。',
  'Ends close on {name}.': '{name}に寄って終わります。',
  'Ends on the whole model.': 'モデル全体を映して終わります。',
  'Auto picks where it ends.': '終わりは自動で決まります。',
  'The dotted path in the preview shows the move.': 'プレビューの点線が動きを示します。',
  'Auto picks where the camera starts and where it ends for this cut. Set From and To only if you want to steer it.':
    'このカットでカメラがどこから始まりどこで終わるかは自動で決まります。自分で動かしたいときだけ開始位置と終了位置を選んでください。',
  'Reset to auto': '自動に戻す',
  'Use auto': '自動にする',
  'Changes apply right away': 'すぐに反映されます',
  'Start from|camera': '開始位置',
  'Where the camera begins, looking at the model from above.': 'カメラが開始する位置です。モデルを上から見た配置です。',
  'End on': '終了位置',
  'Where the camera finishes. Details come from Detail spots.': 'カメラが終了する位置です。ディテールはディテールのシーンから選びます。',
  'Detail spot': 'ディテールのシーン',
  'Detail spot · off': 'ディテールのシーン · オフ',
  'Suggested: {name}': 'おすすめ: {name}',
  '{name}, off': '{name}・オフ',
  '{name} is turned off in Detail spots, so this cut uses Auto for now. Turn {name} on, or pick another end.':
    'ディテールのシーンで{name}がオフのため、このカットは今は自動で動きます。{name}をオンにするか、別の終了位置を選んでください。',
  'Turn {name} on': '{name}をオンにする',
  '{name} isn’t in Detail spots anymore, so this cut uses Auto for now. Pick another end.':
    '{name}はもうディテールのシーンにないため、このカットは今は自動で動きます。別の終了位置を選んでください。',
  'From here the camera would go inside the model, so this cut uses Auto for now. Pick another start or height.':
    'この位置ではカメラがモデルの中に入るため、このカットは今は自動で動きます。別の開始位置か高さを選んでください。',
  'With this path the model would leave the frame, so this cut uses Auto for now. Pick another start or end.':
    'この経路ではモデルが画面の外に出るため、このカットは今は自動で動きます。別の開始位置か終了位置を選んでください。',
  'This cut has camera keyframes from Fine-tune. They decide the camera here.': 'このカットには「細かく調整」で作ったカメラのキーフレームがあります。ここではキーフレームのとおりに動きます。',
  'Camera paths need a 3D model. This video uses photos, so there is nothing to aim. Add a model in Fine-tune to use it.':
    'カメラの経路には3Dモデルが必要です。この動画は写真で作っているため、映すモデルがありません。使うには「細かく調整」でモデルを追加してください。',
  'Reading your model… Camera paths unlock when it is ready. Until then every cut uses Auto.':
    'モデルを読み込んでいます… 準備ができるとカメラの経路を選べます。それまではすべてのカットが自動で動きます。',
  'Camera: Auto': 'カメラ: 自動',
  'Start · {where}': '開始 · {where}',
  'End · {name}': '終了 · {name}',
  'F|map': '前', 'B|map': '後', 'L|map': '左', 'R|map': '右',
  'your camera paths': '自分で設定したカメラの経路',
  'your camera paths (back to Auto)': '自分で設定したカメラの経路（自動に戻りました）',
  'unit:broken camera path': '使えなくなるカメラの経路{n}件',
  'Their end detail isn’t in the new version, so those cuts use Auto until you pick another end.': '終了位置に選んだディテールが新しいバージョンにないため、別の終了位置を選ぶまでそのカットは自動で動きます。',
  'Locked by keyframes': 'キーフレームで固定',
};

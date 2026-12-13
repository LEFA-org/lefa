// Media Lab Quick "Camera" (ja) — components/media/quick/CameraView.tsx (編集画面 D10 · CAM01~07 · CAMM01~04)
import type { Catalog } from '..';

export const mediaCameraView: Catalog = {
  'Custom|camera': '自分で設定',
  'Start view': '開始の視点', 'End view': '終わりの視点',
  'The camera needs a 3D model. This video uses photos, so there is nothing to aim. Add a model in Fine-tune to use it.':
    'カメラは3Dモデルがあるときに使えます。この動画は写真で作っているため、映すモデルがありません。使うには「細かく調整」でモデルを追加してください。',
  'Reading your model… Until it’s ready every cut uses Auto.': 'モデルを読み込んでいます… 準備ができるまで、すべてのカットは自動で動きます。',
  'You edited this cut’s camera in Fine-tune, so Quick leaves it as it is.': 'このカットのカメラは「細かく調整」で編集したため、ここでは変更しません。',
  'At this distance the camera is inside the model, so this cut uses Auto for now. Move farther, or press Fit model.':
    'この距離ではカメラがモデルの中に入るため、このカットは今は自動で動きます。もっと離すか、「モデル全体を表示」を押してください。',
  'From here the model would leave the frame, so this cut uses Auto for now. Press Fit model to bring it back.':
    'この位置ではモデルが画面の外に出るため、このカットは今は自動で動きます。「モデル全体を表示」を押すと戻ります。',
  '{name} is turned off in Detail spots, so this cut uses Auto for now. Turn it on, or pick another detail.':
    'ディテールのシーンで{name}がオフになっているため、このカットは今は自動で動きます。オンにするか、別のディテールを選んでください。',
  '{name} isn’t in Detail spots anymore, so this cut uses Auto for now. Pick another detail.':
    'ディテールのシーンに{name}がなくなったため、このカットは今は自動で動きます。別のディテールを選んでください。',
  'Edit the {view}': '{view}を編集',
  'Cut to place the camera for': 'カメラを決めるカット',
  'Cut {n} · {name} · {sec} s': 'カット{n} · {name} · {sec}秒',
  'Open in Fine-tune': '「細かく調整」で開く',
  'Use Quick camera': 'かんたんカメラを使う',
  'Cut {n} · {name} · {view}': 'カット{n} · {name} · {view}',
  'Back to Make it yours': '「自分仕様に」に戻る',
  'Cut {n} · {name} · {from} to {to} s': 'カット{n} · {name} · {from}〜{to}秒',
  'View to edit': '編集する視点',
  'Zoom to a detail': 'ディテールを拡大',
  'Camera: Needs a look': 'カメラ: 確認が必要です',
  'Edit camera': 'カメラを編集',
  'Between your start and end views the camera passes through the model, so this cut uses Auto for now. Change one of the views, or press Reset to auto.':
    '開始と終わりの視点のあいだでカメラがモデルの中を通るため、このカットは今は自動で動きます。どちらかの視点を変えるか、「自動に戻す」を押してください。',
  'Between your start and end views the model leaves the frame, so this cut uses Auto for now. Change one of the views, or press Reset to auto.':
    '開始と終わりの視点のあいだでモデルが画面の外に出るため、このカットは今は自動で動きます。どちらかの視点を変えるか、「自動に戻す」を押してください。',
  'unit:camera cut to check': '確認が必要なカメラのカット{n}件',
  'The detail these cuts zoom to isn’t in the new version, so they use Auto until you pick another detail.': 'これらのカットが拡大するディテールが新しいバージョンにないため、別のディテールを選ぶまで自動で動きます。',
};

// Media Lab v2 · 音楽のビート表示 · ビートに合わせたカット (ML-109) · パーツのまとまりの回転 (ML-117) (ja) — editor/{BeatMarkers,Timeline,ModelPanel}, lib/media-beats
import type { Catalog } from '..';

export const mediaW3e: Catalog = {
  // ビート
  Beats: 'ビート',
  'Find beats': 'ビートを探す',
  'Find again': 'もう一度探す',
  'Remove beats': 'ビートを消す',
  'Finding the beat… {pct}%': 'ビートを探しています… {pct}%',
  'Beat finding progress': 'ビート検出の進み具合',
  'Find the beat to see it on the timeline, snap edits to it and cut scenes on the beat. The music stays on this device while we listen.':
    'ビートを見つけると、タイムラインに表示され、編集がビートに吸着し、シーンをビートに合わせてカットできます。音楽はこのデバイスの中だけで解析します。',
  '{n} beats · about {bpm} BPM': 'ビート{n}個 · 約{bpm} BPM',
  'from the first {n} seconds of the file': 'ファイルの最初の{n}秒から',
  'Beats show as marks on the music row of the timeline. Scene and clip edges snap to them while Snap is on.':
    'ビートはタイムラインの音楽の行に印で表示されます。スナップがオンのとき、シーンやクリップの端がビートに吸着します。',
  'Cut scenes to the beat': 'シーンをビートに合わせる',
  'Found {n} beats.': 'ビートが{n}個見つかりました。',
  'Moved {n} to the beat. Undo puts them back.': '{n}をビートに合わせました。元に戻すと前の状態に戻ります。',
  'unit:scene end': 'シーンの終わり{n}か所',
  'No scene ends close enough to a beat. Scene ends move at most {n} s.': 'ビートに十分近いシーンの終わりがありません。シーンの終わりは最大{n}秒までしか動かしません。',
  'This browser couldn’t read the music file.': 'このブラウザーでは音楽ファイルを読み込めませんでした。',
  'We couldn’t find a steady beat in this music.': 'この音楽から一定のビートを見つけられませんでした。',
  'Finding the beat took too long on this device. Try again, or use a shorter file.': 'このデバイスではビートの検出に時間がかかりすぎました。もう一度試すか、短いファイルを使ってください。',
  'Those beats couldn’t be saved. Try finding them again.': 'ビートを保存できませんでした。もう一度探してください。',
  'Snap to beats': 'ビートにスナップ',
  // パーツの回転
  Turn: '回し方',
  Angle: '角度',
  'Spin around (upright axis)': 'その場で回る (縦の軸)',
  'Tip forward (side-to-side axis)': '前に傾ける (左右の軸)',
  'Tilt sideways (front-to-back axis)': '横に傾ける (前後の軸)',
  '360° is one full turn. A negative angle turns the other way.': '360°で1回転です。マイナスにすると逆向きに回ります。',
  'The chosen parts turn together around their centre, like one piece.': '選んだパーツが1つのかたまりのように、中心を軸にいっしょに回ります。',
  'The whole model turns around its centre. Pick a sub-model or a part to turn just that.': 'モデル全体が中心を軸に回ります。サブモデルやパーツを選ぶと、それだけが回ります。',
};

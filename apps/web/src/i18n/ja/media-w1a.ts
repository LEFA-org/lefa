// Media Lab v2 エディター · プレビューのビューポートツール · 照明 · パーツ1つの強調 (ja) — components/media/editor/{ViewportTools,LightingControls,ModelPanel}
import type { Catalog } from '..';

export const mediaW1a: Catalog = {
  // ビューポートツール (MLE01)
  'Orbit|tool': '回転', 'Select|tool': '選択', 'Move|tool': '移動', Fit: '全体を表示', 'Preview tools': 'プレビューツール',
  'Drag to turn the camera. Scroll to move closer. Letting go sets a camera keyframe at the playhead.': 'ドラッグでカメラを回します。スクロールで近づきます。離すと再生位置にカメラのキーフレームができます。',
  'Click a part to pick it for a highlight.': '強調するパーツをクリックして選びます。',
  'Drag to slide the camera. Scroll to move closer. Letting go sets a camera keyframe at the playhead.': 'ドラッグでカメラを動かします。スクロールで近づきます。離すと再生位置にカメラのキーフレームができます。',
  'Frame the whole model at the playhead. Sets a camera keyframe.': '再生位置でモデル全体が入るように合わせます。カメラのキーフレームができます。',
  // バッジ (MLE02 · MLE03)
  'Keyframe {i} of {n} · {time}': 'キーフレーム {i}/{n} · {time}', 'Assemble · {pct}% placed': '組み立て · {pct}% 配置',
  'Highlight · one part': '強調 · パーツ1個', 'Highlight · {n} parts': '強調 · パーツ{n}個',
  // 選んだパーツ
  'Picked: {name}': '選んだパーツ: {name}', 'Part picked': 'パーツを選びました', 'Highlight this part': 'このパーツを強調', 'Highlight this part instead': 'このパーツに変えて強調', 'Clear the pick': '選択を解除',
  // プレビューの解像度
  'Preview · half resolution': 'プレビュー · 半分の解像度', 'Preview · full resolution': 'プレビュー · フル解像度', 'Preview quality': 'プレビューの画質',
  Auto: '自動', 'Full resolution': 'フル解像度', 'Half resolution': '半分の解像度',
  // 照明 (ML-018)
  Lighting: '照明', 'Studio 3-point': 'スタジオ3灯', Soft: 'やわらか', 'Top light': '真上から', Dramatic: 'ドラマチック', Flat: 'フラット',
  Brightness: '明るさ', 'Light direction': '光の向き', '{n}° from the camera': 'カメラから{n}°',
  '0° lights the model from the camera. The light turns with the camera, so the model stays lit the same way.': '0°はカメラ側から照らします。光はカメラと一緒に回るので、モデルはいつも同じように照らされます。',
  'Reset lighting': '照明を元に戻す',
  // Model パネル · パーツ1つの強調 (ML-016)
  'The part you picked': '選んだパーツ', 'To highlight one part, choose Select above the preview and click the part.': 'パーツを1つだけ強調するには、プレビュー上の「選択」を押してそのパーツをクリックします。',
  'The chosen parts get an outline and stay bright while the rest dims.': '選んだパーツに輪郭線が付き、明るいまま残ります。ほかは暗くなります。',
};

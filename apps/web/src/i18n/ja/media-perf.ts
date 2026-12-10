// Media Lab エディター — モデル情報を待つテンプレート切り替え: ギャラリーのカードの待機表示 · モデルを読めなかったとき — components/media/editor-shell
import type { Catalog } from '..';

export const mediaPerf: Catalog = {
  'Your model is still loading. This template applies as soon as it’s ready.': 'モデルを読み込んでいます。準備ができしだい、このテンプレートを適用します。',
  'Couldn’t read your 3D model, so the template stayed the same.': '3Dモデルを読み込めなかったため、テンプレートは変更していません。',
  'We couldn’t find build steps in your 3D model, so the template stayed the same.': '3Dモデルに組み立てステップが見つからなかったため、テンプレートは変更していません。',
  'Your 3D model is taking too long to load, so the template stayed the same.': '3Dモデルの読み込みに時間がかかりすぎているため、テンプレートは変更していません。',
  'Pick the template again in a moment.': '少し待ってから、もう一度テンプレートを選んでください。',
};

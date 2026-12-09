// 3D 뷰어 테두리 (Edges · VE01–VE07 · VM01–VM03) (ja) — components/EdgesControl · ModelStage · Studio Showcase · 버전 비교
// 끔 · 또렷하게는 다른 화면의 Off · Bold와 뜻이 달라 '|edges' 문맥 키로 둔다
import type { Catalog } from '..';

export const viewerEdges: Catalog = {
  Edges: 'エッジ線',
  'Off|edges': 'オフ',
  'Thin|edges': '細め',
  'Bold|edges': 'くっきり',
  'Dark lines along each part’s hard edges.': '各パーツのはっきりした角に沿って、暗い線を引きます。',
  'Remembered on this device. The creator’s default is Off.': 'このデバイスに保存されます。作者が決めた最初の表示はオフです。',
  'Remembered on this device. The creator’s default is Thin.': 'このデバイスに保存されます。作者が決めた最初の表示は細めです。',
  'Remembered on this device. The creator’s default is Bold.': 'このデバイスに保存されます。作者が決めた最初の表示はくっきりです。',
  'Remembered on this device.': 'このデバイスに保存されます。',
  'Edges are off because this model is large.': 'モデルが大きいため、エッジ線をオフにしています。',
  'Turn on anyway': 'それでもオンにする',
  'Off automatically': '自動でオフ',
  'Edges for visitors': '訪問者向けのエッジ線',
  'The look visitors see first in the 3D view.': '訪問者が3D表示で最初に見る見た目です。',
  'Visitors can still change it for themselves.': '訪問者は自分のデバイスで変更できます。',
  'Default: Thin. Very large models turn edges off automatically.': '初期設定は細めです。とても大きなモデルでは、エッジ線が自動でオフになります。',
  'Applies to both versions, so you compare like with like.': '両方のバージョンに適用されるので、同じ条件で比べられます。',
  'Preview · Edges {level}': 'プレビュー · エッジ線 {level}',
  'Choose Off, Thin or Bold for edges.': 'エッジ線はオフ・細め・くっきりから選んでください。',
};

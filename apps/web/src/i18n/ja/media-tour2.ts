// Media Lab 템플릿 통합 B (ja) — 모델 투어(옛 Hero Reveal + Detail Shorts + Gallery Walk) · Make it yours의 Tour 묶음 · 클로즈업 고르기 (설계 D11 TPL01 · TPL03 · TPL03b · TPLM02)
// 이름이 비슷한 media-tour.ts는 처음 쓰는 사람의 편집기 둘러보기다 (다른 것)
import type { Catalog } from '..';

export const mediaTour2: Catalog = {
  // 템플릿
  'Model Tour': 'モデルツアー',
  'The whole model, close-ups you pick, then the other side.': 'モデル全体、選んだクローズアップ、そして反対側まで見せます。',
  'Opens on the whole model, cuts close to the parts you pick, then shows its other side and ends on your name. Small models get a compact tour. Buildings and big scenes get a walk around the front, the far side and a wide view.':
    'モデル全体から始まり、選んだ部分に寄ってから反対側を見せ、あなたの名前で終わります。小さなモデルはコンパクトに、建物や大きな情景は正面、反対側、引きの全体までぐるりと巡ります。',
  'Whole model, close-ups, other side.': 'モデル全体、クローズアップ、反対側',
  // Tour 묶음
  'Tour': 'ツアー',
  'Layout': '構成',
  'Auto|tour layout': '自動',
  'Compact|tour layout': 'コンパクト',
  'Walk|tour layout': 'ウォーク',
  'Auto chose Compact for a model this size. Walk suits buildings and big scenes.': 'このサイズのモデルなので、自動でコンパクトを選びました。ウォークは建物や大きな情景に向いています。',
  'Auto chose Walk for a wide, detailed model. Compact suits small models.': '幅が広くパーツの多いモデルなので、自動でウォークを選びました。コンパクトは小さなモデルに向いています。',
  'Compact: whole model, close-ups, other side. Good for small models.': 'コンパクト：モデル全体、クローズアップ、反対側を見せます。小さなモデルに向いています。',
  'Walk: front, size, far side and a wide shot. Good for buildings and big scenes.': 'ウォーク：正面とサイズ、反対側、引きの全体を見せます。建物や大きな情景に向いています。',
  'Where to look closely': '近くで見せる場所',
  'Close-ups': 'クローズアップ',
  'Fewer close-ups': 'クローズアップを減らす',
  'More close-ups': 'クローズアップを増やす',
  'Close-up {n}': 'クローズアップ {n}',
  'auto|close-up pick': '自動',
  'yours|close-up pick': '自分で選択',
  'Change close-up {n}: {name}': 'クローズアップ {n} を変更：{name}',
  'One scene each, about {n} s, in this order. Press Change to pick another submodel.': 'それぞれ約{n}秒のシーンが、この順に入ります。別のサブモデルを選ぶには「変更」を押してください。',
  'This model has just one close-up spot, so the tour shows one.': 'このモデルはクローズアップできる場所が一つだけなので、ツアーでは一つだけ見せます。',
  'Longer videos fit more close-ups.': '動画を長くすると、クローズアップを増やせます。',
  'Start with a close-up': 'クローズアップから始める',
  'Opens on the first close-up, then shows the whole model.': '最初のクローズアップから始め、そのあとモデル全体を見せます。',
  'Reading submodels from your 3D file…': '3Dファイルからサブモデルを読み込んでいます…',
  'This model has no submodels or build steps to pick, so the tour shows the whole model only.': 'このモデルには選べるサブモデルや組み立てステップがないため、ツアーではモデル全体だけを見せます。',
  'Add submodels or build steps in your 3D file to unlock close-ups.': '3Dファイルにサブモデルや組み立てステップを入れると、クローズアップを使えます。',
  'Close-ups need a 3D model. This video uses photos, so there is nothing to look at closely. Add a model in Fine-tune to use them.':
    'クローズアップには3Dモデルが必要です。この動画は写真を使っているため、近くで見せる場所がありません。使うには「細かく調整」でモデルを追加してください。',
  'Whole model only': 'モデル全体のみ',
  '1 close-up': 'クローズアップ 1件',
  '{n} close-ups': 'クローズアップ {n}件',
  // 고르기
  'Pick the part of your model to look at. Best candidates first.': '近くで見せる部分を選んでください。向いているものから並んでいます。',
  'In close-up {n}': 'クローズアップ {n} で使用中',
  'Use the auto pick': '自動で選んだものを使う',
  'Showing {n} of {total} submodels. Small or hidden groups are left out.': 'サブモデル{total}件のうち{n}件を表示しています。小さいまとまりや隠れているまとまりは除いています。',
  'Close-ups to choose from': '選べるクローズアップ',
  // 토스트
  'Tour layout: {name}': 'ツアーの構成：{name}',
  'Close-ups: {n}': 'クローズアップ：{n}件',
  'The tour starts with a close-up': 'ツアーをクローズアップから始めます',
  'The tour starts with the whole model': 'ツアーをモデル全体から始めます',
  'Tour reset to auto': 'ツアーを自動に戻しました',
  'Close-up {n}: {name}': 'クローズアップ {n}：{name}',
  'Made as {layout}. Auto now picks {auto}.': '作成時の構成：{layout}。今の自動では{auto}になります。',
  'Your camera views went back to Auto.': '自分で決めたカメラの視点は自動に戻りました。',
  // Details › Camera
  '{name} isn’t a close-up right now, so this cut uses Auto for now. Add a close-up in Tour, or pick another detail.':
    '今は{name}のクローズアップが外れているため、このカットはしばらく自動で動きます。ツアーでクローズアップを増やすか、別のディテールを選んでください。',
  '{name} isn’t in the tour anymore, so this cut uses Auto for now. Pick another detail.':
    'ツアーに{name}のクローズアップがなくなったため、このカットはしばらく自動で動きます。別のディテールを選んでください。',
};

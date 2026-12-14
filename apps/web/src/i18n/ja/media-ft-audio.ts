// Media Lab Fine-tune 음악 줄 (ja) — components/media/editor/MusicWave · VolumeShape · AudioPanel · Timeline 음악 줄 (슬라이스 D · 파형 · 볼륨 점 · 페이드)
import type { Catalog } from '..';

export const mediaFtAudio: Catalog = {
  'Delete point at {time}': '{time}のポイントを削除',
  'Drag the line on the music row. Double-click the line to add a point. Select a point and press Delete to remove it.': 'ミュージック行の線をドラッグして形を変えます。線をダブルクリックするとポイントが追加され、ポイントを選んで Delete を押すと削除されます。',
  'End of the line, set by Fade out': '線の終わり · フェードアウトで決まります',
  'Fade presets': 'フェードのプリセット',
  'Flatten': 'フラットにする',
  'Long · {n} s': '長い · {n}秒',
  'No waveform for this file. It still plays and exports.': 'このファイルは波形を表示できません。再生と書き出しはそのまま使えます。',
  'Put the playhead inside the music, away from its ends.': '再生ヘッドをミュージックの端ではなく内側に置いてください。',
  'Reading the music took too long.': 'ミュージックの読み込みに時間がかかりすぎました。',
  'Reading the music…': 'ミュージックを読み込み中…',
  'Reading {name}': '{name}を読み込み中',
  'Short · {n} s': '短い · {n}秒',
  'Start of the line, set by Fade in': '線の始まり · フェードインで決まります',
  'Stopped reading the music.': 'ミュージックの読み込みを止めました。',
  'The fades are the first and last points of the line. Dragging the round handles on the music row changes them too.': 'フェードは線の最初と最後のポイントです。ミュージック行の丸いハンドルをドラッグしても変わります。',
  'The waveform shows the first {n} seconds of the file.': '波形はファイルの最初の{n}秒だけを表示しています。',
  'There’s already a point here.': 'ここにはすでにポイントがあります。',
  'Volume point {n} of {count}': '音量ポイント {n}/{count}',
  'Volume points': '音量ポイント',
  'Volume shape': '音量カーブ',
  'You’ve reached the limit of {n} volume points. Delete one to add another.': '音量ポイントは最大{n}個です。1つ削除してから追加してください。',
  '{n} %': '{n} %',
  '{n} of {max} points': 'ポイント {n}/{max}個',
};

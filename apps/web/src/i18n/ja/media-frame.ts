// Media Lab 構図 (計画 3.1 · 3.2) (ja) — media-export checks(文字とモデルの重なり), media-scene templates(シーンの説明)
import type { Catalog } from '..';

export const mediaFrame: Catalog = {
  '{label} covers the model': '{label}がモデルに重なっています',
  'Text covers the model': '文字がモデルに重なっています',
  'Part of the model is behind this text. Move the text, or change the camera so the model sits beside it.': 'モデルの一部がこの文字の後ろにあります。文字を動かすか、モデルが文字の横に来るようにカメラを変えてください。',
  'a last turn with title and your name': 'タイトルとあなたの名前を出して、最後にもう一度回ります',
  'Every brick lands in build order, then the finished model turns to its other side with its part count.': 'ブロックが組み立て順に置かれていき、完成したモデルがパーツ数を出しながら反対側まで回ります。',
  'a quarter turn with the part count': 'パーツ数を出しながら4分の1回転します',
};

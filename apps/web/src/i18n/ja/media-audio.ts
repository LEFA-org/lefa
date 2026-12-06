// Media Lab v2 音楽のアップロード · 繰り返し · 音楽のエンコード確認 (ja) — components/media/{upload-files,NewProject,editor/AudioPanel}, routes/studio-media-project, lib/audio-file · media-projects · media-export/checks
import type { Catalog } from '..';

export const mediaAudio: Catalog = {
  // アップロード
  'MP3, M4A, WAV or OGG music files up to {mb} MB. Up to {n} in a project.': 'MP3、M4A、WAV、OGGの音楽ファイル、{mb} MBまで。1つのプロジェクトに{n}個まで入れられます。',
  'A project can have up to {n} music files. Remove one from the project first.': '1つのプロジェクトに入れられる音楽ファイルは{n}個までです。先に1つ外してください。',
  '{name} is larger than {mb} MB.': '{name}は{mb} MBを超えています。',
  '{name} couldn’t be played in this browser. Try an MP3, M4A or WAV file.': '{name}はこのブラウザーで再生できません。MP3、M4A、WAVのファイルを試してください。',
  'That file wasn’t added': 'ファイルを追加できませんでした', 'Added {n}': '{n}を追加しました', 'Add files': 'ファイルを追加', 'Choose a file to add.': '追加するファイルを選んでください。',
  'You can add music too. The first music file plays under the video.': '音楽も追加できます。最初の音楽ファイルが動画の間ずっと流れます。',
  // Audio パネル
  'Add a music file': '音楽ファイルを追加', 'Music you add starts at the playhead.': '追加した音楽は再生位置から始まります。',
  'Repeat to fill the clip': 'クリップの長さまで繰り返す',
  'It plays once from {from} for {n} seconds, then stays quiet.': '{from}から{n}秒間、1回だけ再生し、そのあとは無音です。',
  'The file ends before {from}, so nothing plays. Move “Start at” earlier or turn on repeat.': 'ファイルが{from}より前に終わるため、何も再生されません。「開始位置」を前に移すか、繰り返しをオンにしてください。',
  // 書き出し前の確認
  'This browser can’t add music to an MP4': 'このブラウザーではMP4に音楽を入れられません',
  'It can make a WebM video with the music instead.': '代わりに音楽入りのWebM動画なら作れます。',
  'Make a WebM video instead.': '代わりにWebM動画で作ってください。',
  'This browser can’t add music to videos': 'このブラウザーでは動画に音楽を入れられません',
  'This device can’t add music to videos': 'このデバイスでは動画に音楽を入れられません',
  'Take the music out in the editor, save a still image, or use Chrome or Edge on a computer.': 'エディターで音楽を外すか、静止画で保存するか、パソコンのChromeかEdgeを使ってください。',
  'Take the music out or save a still image first.': '先に音楽を外すか、静止画で保存してください。',
};

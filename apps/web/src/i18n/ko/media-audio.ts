// Media Lab v2 음원 올리기 · 되풀이 · 음악 인코딩 확인 (ko) — components/media/{upload-files,NewProject,editor/AudioPanel}, routes/studio-media-project, lib/audio-file · media-projects · media-export/checks
import type { Catalog } from '..';

export const mediaAudio: Catalog = {
  // 올리기
  'MP3, M4A, WAV or OGG music files up to {mb} MB. Up to {n} in a project.': 'MP3, M4A, WAV, OGG 음악 파일, {mb} MB까지. 한 프로젝트에 {n}개까지 넣을 수 있어요.',
  'A project can have up to {n} music files. Remove one from the project first.': '한 프로젝트에는 음악 파일을 {n}개까지 넣을 수 있어요. 먼저 하나를 빼 주세요.',
  '{name} is larger than {mb} MB.': '{name} 파일이 {mb} MB보다 커요.',
  '{name} couldn’t be played in this browser. Try an MP3, M4A or WAV file.': '{name} 파일을 이 브라우저에서 재생할 수 없어요. MP3, M4A, WAV 파일로 해 보세요.',
  'That file wasn’t added': '파일을 넣지 못했어요', 'Added {n}': '{n}을 넣었어요', 'Add files': '파일 추가', 'Choose a file to add.': '넣을 파일을 고르세요.',
  'You can add music too. The first music file plays under the video.': '음악도 넣을 수 있어요. 첫 음악 파일이 영상 내내 흘러요.',
  // Audio 패널
  'Add a music file': '음악 파일 추가', 'Music you add starts at the playhead.': '넣는 음악은 재생 위치에서 시작해요.',
  'Repeat to fill the clip': '클립 길이만큼 반복',
  'It plays once from {from} for {n} seconds, then stays quiet.': '{from}부터 {n}초 동안 한 번 재생하고, 그 뒤로는 조용해요.',
  'The file ends before {from}, so nothing plays. Move “Start at” earlier or turn on repeat.': '파일이 {from} 전에 끝나서 아무 소리도 나지 않아요. “시작 위치”를 앞으로 옮기거나 반복을 켜세요.',
  // 내보내기 전 확인
  'This browser can’t add music to an MP4': '이 브라우저는 MP4에 음악을 넣을 수 없어요',
  'It can make a WebM video with the music instead.': '대신 음악이 들어간 WebM 동영상은 만들 수 있어요.',
  'Make a WebM video instead.': '대신 WebM 동영상으로 만드세요.',
  'This browser can’t add music to videos': '이 브라우저는 동영상에 음악을 넣을 수 없어요',
  'This device can’t add music to videos': '이 기기는 동영상에 음악을 넣을 수 없어요',
  'Take the music out in the editor, save a still image, or use Chrome or Edge on a computer.': '편집기에서 음악을 빼거나, 이미지로 저장하거나, 컴퓨터의 Chrome이나 Edge를 쓰세요.',
  'Take the music out or save a still image first.': '먼저 음악을 빼거나 이미지로 저장하세요.',
};

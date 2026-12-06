// 올린 음원 확인 (lib/audio-file) — 확장자 · MIME · 파일 머리가 같은 형식을 말해야 받는다. 길이는 M4A · WAV 머리에서. DB 없음
import { describe, expect, it } from 'vitest';
import { AUDIO_FORMATS, checkAudio, sniffAudio, wavSeconds } from '../src/lib/audio-file';
import { readMp4 } from '../src/lib/media-files';
import { wav } from './audio-fixture';
import { AUDIO_ACCEPT, AUDIO_EXTENSIONS, AUDIO_MAX_BYTES, isAudioFile } from '../src/lib/media-project-config';

const box = (type: string, ...body: Uint8Array[]) => { const len = 8 + body.reduce((a, x) => a + x.length, 0); const b = Buffer.alloc(len); b.writeUInt32BE(len, 0); b.write(type, 4); let at = 8; for (const x of body) { b.set(x, at); at += x.length; } return new Uint8Array(b); };
const bytes = (n: number, f: (b: Buffer) => void = () => {}) => { const b = Buffer.alloc(n); f(b); return new Uint8Array(b); };
/** 아주 작은 M4A: ftyp + moov(mvhd 2 s + 소리 trak 하나: hdlr soun, stsd mp4a 2ch 44.1 kHz, stsz 10) */
function m4a(handler = 'soun'): Uint8Array {
  const mvhd = box('mvhd', bytes(100, (b) => { b.writeUInt32BE(1000, 12); b.writeUInt32BE(2000, 16); }));
  const hdlr = box('hdlr', bytes(24, (b) => b.write(handler, 8)));
  const mp4a = box('mp4a', bytes(28, (b) => { b.writeUInt16BE(2, 16); b.writeUInt16BE(16, 18); b.writeUInt32BE(44100 * 65536, 24); }));
  const stsd = box('stsd', bytes(8, (b) => b.writeUInt32BE(1, 4)), mp4a);
  const stsz = box('stsz', bytes(12, (b) => b.writeUInt32BE(10, 8)));
  const trak = box('trak', box('mdia', hdlr, box('minf', box('stbl', stsd, stsz))));
  return new Uint8Array(Buffer.concat([box('ftyp', new TextEncoder().encode('M4A '), bytes(4)), box('moov', mvhd, trak), box('mdat', bytes(16))]));
}
const mp3 = () => bytes(64, (b) => { b.write('ID3', 0); b[3] = 4; });
const mp3Frame = () => bytes(64, (b) => { b[0] = 0xff; b[1] = 0xfb; b[2] = 0x90; });
const adts = () => bytes(64, (b) => { b[0] = 0xff; b[1] = 0xf1; b[2] = 0x50; });
const ogg = () => bytes(64, (b) => { b.write('OggS', 0); b.write('OpusHead', 28); });

describe('sniffing the file head', () => {
  it('knows WAV, OGG, M4A, MP3 (ID3 or a bare frame) and ADTS AAC; anything else is null', () => {
    expect([sniffAudio(wav(0.1)), sniffAudio(ogg()), sniffAudio(m4a()), sniffAudio(mp3()), sniffAudio(mp3Frame()), sniffAudio(adts())]).toEqual(['wav', 'ogg', 'm4a', 'mp3', 'mp3', 'aac']);
    expect(sniffAudio(bytes(64, (b) => b.write('%PDF-1.7', 0)))).toBeNull();
    expect(sniffAudio(bytes(64, (b) => { b[0] = 0x89; b.write('PNG', 1); }))).toBeNull();
    expect(sniffAudio(bytes(4))).toBeNull();
  });

  it('reads the length of a WAV from its header, and of an M4A from mvhd (with its sound track)', () => {
    expect(wavSeconds(wav(2))).toBe(2);
    expect(wavSeconds(bytes(44, (b) => { b.write('RIFF', 0); b.write('WAVE', 8); }))).toBeNull();
    const info = readMp4(m4a())!;
    expect(info.durationSec).toBe(2);
    expect(info.audio).toEqual({ codec: 'mp4a', channels: 2, sampleRate: 44100, frames: 10 });
    expect(info.video).toBeNull();
  });
});

describe('checkAudio: extension, MIME and head must agree', () => {
  it('takes the whitelisted formats with the MIME browsers send (or none), and keeps a canonical extension · MIME', () => {
    const ok = (name: string, type: string, b: Uint8Array) => { const r = checkAudio(name, type, b); return r.ok ? [r.audio.format, r.audio.ext, r.audio.mime, r.audio.seconds] : r.error; };
    expect(ok('song.mp3', 'audio/mpeg', mp3())).toEqual(['mp3', 'mp3', 'audio/mpeg', null]);
    expect(ok('Song.MP3', '', mp3Frame())).toEqual(['mp3', 'mp3', 'audio/mpeg', null]);
    expect(ok('beat.wav', 'audio/wav', wav(2))).toEqual(['wav', 'wav', 'audio/wav', 2]);
    expect(ok('beat.wav', 'audio/x-wav', wav(1))).toEqual(['wav', 'wav', 'audio/wav', 1]);
    expect(ok('track.m4a', 'audio/x-m4a', m4a())).toEqual(['m4a', 'm4a', 'audio/mp4', 2]);
    expect(ok('track.m4a', 'audio/mp4', m4a())).toEqual(['m4a', 'm4a', 'audio/mp4', 2]);
    expect(ok('voice.opus', 'audio/ogg', ogg())).toEqual(['ogg', 'ogg', 'audio/ogg', null]);
    expect(ok('voice.ogg', 'application/octet-stream', ogg())).toEqual(['ogg', 'ogg', 'audio/ogg', null]);
    expect(ok('raw.aac', 'audio/aac', adts())).toEqual(['aac', 'aac', 'audio/aac', null]);
  });

  it('refuses a mismatch of any of the three, files without sound and files over the size cap — in plain words', () => {
    const err = (name: string, type: string, b: Uint8Array) => { const r = checkAudio(name, type, b); return r.ok ? 'ok' : r.error; };
    const notMusic = (n: string) => `${n} isn’t an MP3, M4A, WAV or OGG music file.`;
    expect(err('song.mp3', 'audio/mpeg', wav(0.1))).toBe(notMusic('song.mp3')); // the head says WAV
    expect(err('song.wav', 'audio/mpeg', wav(0.1))).toBe(notMusic('song.wav')); // the MIME says MP3
    expect(err('song.exe', '', wav(0.1))).toBe(notMusic('song.exe')); // the extension
    expect(err('song', 'audio/wav', wav(0.1))).toBe(notMusic('song'));
    expect(err('photo.mp3', 'image/jpeg', mp3())).toBe(notMusic('photo.mp3'));
    expect(err('doc.mp3', 'audio/mpeg', bytes(64, (b) => b.write('%PDF-1.7', 0)))).toBe(notMusic('doc.mp3'));
    expect(err('flac.flac', 'audio/flac', bytes(64, (b) => b.write('fLaC', 0)))).toBe(notMusic('flac.flac'));
    expect(err('film.m4a', 'audio/mp4', m4a('vide'))).toBe('film.m4a has no sound in it.');
    expect(err('big.wav', 'audio/wav', new Uint8Array(AUDIO_MAX_BYTES + 1))).toBe('big.wav is larger than 25 MB.');
  });

  it('the picker accepts the same extensions the server checks, and isAudioFile routes by extension or MIME', () => {
    const exts = new Set(Object.values(AUDIO_FORMATS).flatMap((f) => f.exts));
    expect([...exts].sort()).toEqual([...AUDIO_EXTENSIONS].sort());
    for (const e of AUDIO_EXTENSIONS) expect(AUDIO_ACCEPT).toContain(`.${e}`);
    expect(isAudioFile({ name: 'a.MP3', type: '' })).toBe(true);
    expect(isAudioFile({ name: 'clip', type: 'audio/ogg' })).toBe(true);
    expect(isAudioFile({ name: 'clip.mp4', type: 'video/mp4' })).toBe(false);
    expect(isAudioFile({ name: 'photo.jpg', type: 'image/jpeg' })).toBe(false);
  });
});

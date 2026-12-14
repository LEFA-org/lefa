// 저장만 하는 zip 쓰기 · 읽기 (Media Lab 실물 창작자 P3 — Photo carousel 내보내기). 새 라이브러리 없이 직접 쓴다 (작고, 가져올 이유가 없다).
// PNG · JPG는 이미 압축된 파일이라 압축이 필요 없다: 파일마다 [로컬 머리 + 이름 + 내용], 뒤에 [중앙 디렉터리 + 끝 기록]. CRC-32 · 방식 0(STORE) · 이름은 UTF-8(플래그 비트 11) · zip64는 쓰지 않는다
// (파일 65,535개 · 4 GiB 안 — 슬라이드 10장에 충분하고, 넘으면 던진다). 브라우저(Blob 만들기) · 노드(테스트)가 같이 쓴다 — DOM · node 모듈 없음
export type ZipEntry = { name: string; data: Uint8Array };

const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
/** CRC-32 (IEEE) — zip · PNG와 같은 것 */
export function crc32(data: Uint8Array, seed = 0): number {
  let c = (seed ^ 0xffffffff) >>> 0;
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const LIMIT = 0xffffffff;
/** MS-DOS 날짜 · 시간 (zip 머리): 1980년부터, 2초 단위 */
function dos(d: Date): { time: number; date: number } {
  const y = Math.max(1980, d.getFullYear());
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}
const enc = new TextEncoder();

/** 파일들을 zip 한 덩어리로 (순서 그대로). 이름이 비었거나 겹치면 · 한도를 넘으면 던진다 */
export function zipStore(entries: readonly ZipEntry[], now: Date = new Date()): Uint8Array {
  if (!entries.length) throw new Error('A .zip file needs at least one file.');
  if (entries.length > 0xffff) throw new Error('Too many files for a .zip file.');
  const names = new Set<string>(); const { time, date } = dos(now);
  const locals: Uint8Array[] = []; const centrals: Uint8Array[] = []; let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    if (!name.length || name.length > 0xffff || names.has(e.name)) throw new Error(`Bad or repeated file name in a .zip file: ${e.name}`);
    names.add(e.name);
    const size = e.data.length; if (size > LIMIT || offset > LIMIT) throw new Error('A .zip file is limited to 4 GiB.');
    const crc = crc32(e.data);
    const local = new Uint8Array(30 + name.length); const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true); lv.setUint16(10, time, true); lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, size, true); lv.setUint32(22, size, true); lv.setUint16(26, name.length, true); lv.setUint16(28, 0, true); local.set(name, 30);
    const central = new Uint8Array(46 + name.length); const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, time, true); cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, size, true); cv.setUint32(24, size, true); cv.setUint16(28, name.length, true); cv.setUint16(30, 0, true); cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true); cv.setUint16(36, 0, true); cv.setUint32(38, 0, true); cv.setUint32(42, offset, true); central.set(name, 46);
    locals.push(local, e.data); centrals.push(central); offset += local.length + size;
  }
  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  if (offset + cdSize > LIMIT) throw new Error('A .zip file is limited to 4 GiB.');
  const end = new Uint8Array(22); const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true); ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + 22); let at = 0;
  for (const part of [...locals, ...centrals, end]) { out.set(part, at); at += part.length; }
  return out;
}

/** zipStore의 결과(또는 STORE만 쓴 zip)를 다시 읽는다 — 중앙 디렉터리를 따라가고 CRC를 확인한다. 테스트 · 내려받은 파일 확인용 */
export function unzipStore(zip: Uint8Array): ZipEntry[] {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = -1; for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 0xffff); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('Not a .zip file.');
  const count = v.getUint16(end + 10, true); let at = v.getUint32(end + 16, true); const out: ZipEntry[] = []; const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    if (v.getUint32(at, true) !== 0x02014b50) throw new Error('Broken .zip directory.');
    if (v.getUint16(at + 10, true) !== 0) throw new Error('Only stored .zip files can be read here.');
    const crc = v.getUint32(at + 16, true); const size = v.getUint32(at + 24, true); const nameLen = v.getUint16(at + 28, true); const extraLen = v.getUint16(at + 30, true); const commentLen = v.getUint16(at + 32, true); const local = v.getUint32(at + 42, true);
    const name = dec.decode(zip.subarray(at + 46, at + 46 + nameLen));
    if (v.getUint32(local, true) !== 0x04034b50) throw new Error('Broken .zip entry.');
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true); const data = zip.subarray(start, start + size);
    if (crc32(data) !== crc) throw new Error(`Bad checksum for ${name}.`);
    out.push({ name, data: data.slice() }); at += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

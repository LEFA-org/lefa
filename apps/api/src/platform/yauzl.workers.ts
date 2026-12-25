// ZIP 읽기(yauzl)는 파일 경로로 여는 Node 모듈이다 — Workers 번들에 넣지 않는다. 가져오기 압축(Instagram 등)은 워커(Node · 컨테이너)가 읽고,
// API는 올린 파일을 두고 작업만 넣는다 (lib/import/archive.ts는 `#platform/yauzl`로 불러서 Workers에서는 이 자리가 들어온다)
import type yauzl from 'yauzl';

const unavailable = (): never => { throw new Error('ZIP archives are read by the worker, not the API Worker.'); };
export default {
  open: unavailable, fromFd: unavailable, fromBuffer: unavailable, fromRandomAccessReader: unavailable,
  dosDateTimeToDate: unavailable, getFileNameLowLevel: unavailable, validateFileName: unavailable, parseExtraFields: unavailable,
  ZipFile: class {}, Entry: class {}, RandomAccessReader: class {},
} as unknown as typeof yauzl;

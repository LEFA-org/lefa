// 가입 화면 옆 사진. 실제 작품이 충분히 모이기 전에는 Wikimedia Commons의 자유 이용 사진을 쓴다
// (apps/worker/seed/CREDITS.md와 같은 12장 — 사진마다 작가와 라이선스를 화면에 밝힌다). 사진 파일은 apps/web/public/showcase.
// 표지가 있는 인기 작품이 이만큼 모이면 실제 작품으로 바꾼다 (E2E는 SHOWCASE_MIN_REAL로 늘 자유 이용 사진을 쓴다)
import { creditLine } from './licenses';

export const STOCK_MIN_REAL = 12;

export type Shot = { title: string; photo: string; by: string; category: string; credit: string | null };

const S = (n: string, title: string, by: string, category: string, license: string): Shot =>
  ({ title, photo: `/showcase/${n}.jpg`, by, category, credit: `${creditLine('Photo', by, license)} · Wikimedia Commons` });

export const STOCK_SHOWCASE: Shot[] = [
  S('00', 'Steampunk Elephant', 'FOXduFutur', 'Creatures', 'CC BY 2.0'),
  S('01', 'Dieselpunk Wolf Spider', 'The Magic Tuba Pixie', 'Creatures', 'CC BY 2.0'),
  S('02', 'Egg Fighter', 'Mark Anderson', 'Space', 'CC BY 2.0'),
  S('03', 'Classic Space Dropship', 'Bill Ward', 'Space', 'CC BY 2.0'),
  S('04', 'Optimus Prime Truck', 'David Luders', 'Vehicles', 'CC BY 2.0'),
  S('05', 'Great Pyramid of Giza', 'Hasan Kabalak', 'Architecture', 'CC BY-SA 2.0'),
  S('06', 'Return of the King', 'Bill Ward', 'Castle', 'CC BY 2.0'),
  S('07', 'Neo Classic Hangar', 'Louis K.', 'Space', 'CC BY-SA 2.0'),
  S('08', 'Brick Dragon', 'Tim Green', 'Creatures', 'CC BY 2.0'),
  S('09', 'Himeji Castle', 'Nzquincyma', 'Castle', 'CC BY-SA 4.0'),
  S('10', 'Custom Chess Set', 'Noah Wulf', 'Games', 'CC BY-SA 4.0'),
  S('11', 'Nomad', 'legoalbert', 'Mecha', 'CC BY 2.0'),
];

/** 실제 작품 사진이 충분하면 그것, 아니면 자유 이용 사진 */
export const pickShowcase = (real: Shot[], min = Number(process.env.SHOWCASE_MIN_REAL) || STOCK_MIN_REAL): Shot[] => (real.length >= min ? real : STOCK_SHOWCASE);

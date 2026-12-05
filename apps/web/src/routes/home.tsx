import { apiLoader } from '@/lib/api.server';
import type { load } from '@api/loaders/home';

// /: loader가 모두 Explore로 보낸다. 창작자 랜딩은 /for-creators (routes/for-creators.tsx) — 어디에 보일지는 아직 정하지 않았다
export const loader = apiLoader<typeof load>('home');

export default function Home() {
  return null;
}

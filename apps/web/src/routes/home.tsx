import { useLoaderData } from 'react-router';
import { LaunchHome } from '@/components/launch/LaunchHome';
import { apiLoader } from '@/lib/api.server';
import type { load } from '@api/loaders/home';

// /: CBT · 닫힘의 main은 랜딩, 그 밖에는 loader가 Explore로 보낸다. 창작자 랜딩은 /for-creators (routes/for-creators.tsx) — 어디에 보일지는 아직 정하지 않았다
export const loader = apiLoader<typeof load>('home');

export default function Home() {
  return <LaunchHome launch={useLoaderData<typeof loader>().launch} />;
}

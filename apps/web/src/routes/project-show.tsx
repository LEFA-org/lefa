// 작품 전용 랜딩 · 전시 모드 (/projects/:id/show). 플래그가 꺼져 있거나 볼 수 없는 작품은 로더가 404
import { useLoaderData } from 'react-router';
import { Exhibit } from '@/components/show/Exhibit';
import { Landing } from '@/components/show/Landing';
import { apiLoader } from '@/lib/api.server';
import { cardVersion, originOf, share, title } from '@/lib/meta';
import { useSearchParams } from '@/lib/navigation';
import '@/styles/show.css';
import type { load } from '@api/loaders/project-show';

export const loader = apiLoader<typeof load>('project-show');

export const meta = ({ loaderData: d, matches }: { loaderData?: Awaited<ReturnType<typeof load>>; matches: Parameters<typeof originOf>[0] }) => {
  if (!d) return title('Project');
  const name = `${d.work.title} by ${d.author.displayName}`; const description = d.work.description.slice(0, 160);
  return [...title(name, { description }),
    ...share({ origin: originOf(matches), path: `/projects/${d.work.id}/show`, title: name, description, type: 'article', image: `/og/projects/${d.work.id}.png?v=${cardVersion(d.work.title, d.author.displayName, d.work.coverId)}` }),
    ...(d.work.listed ? [] : [{ name: 'robots', content: 'noindex' }])];
};

export default function ProjectShow() {
  const data = useLoaderData<typeof loader>();
  return useSearchParams().get('mode') === 'exhibit' ? <Exhibit key={data.work.id} data={data} /> : <Landing key={data.work.id} data={data} />;
}

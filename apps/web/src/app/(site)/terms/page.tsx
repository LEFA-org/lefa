import type { Metadata } from 'next';
import { DocPage } from '@/components/DocPage';

export const metadata: Metadata = { title: 'Terms' };
export default function Terms() {
  return (
    <DocPage title="Terms" note="Draft — a summary of the rules we’re working to. The full terms will be published after legal review.">
      <h2>Your work stays yours</h2>
      <p>You keep the rights to what you post. You let Lefa show it on the service as you choose (public, followers or only you), and you can delete it any time.</p>
      <h2>Post what you have the right to post</h2>
      <p>Share your own builds and photos, or work you have permission to share. Don’t post copies of official sets or other people’s designs as your own. We remove content that infringes rights when it’s reported and confirmed.</p>
      <h2>Be decent</h2>
      <p>No harassment, hate, spam or illegal content. Reported content may be hidden while we review it, and repeated violations can close an account.</p>
      <h2>Prices and stock</h2>
      <p>Part prices, stock and shipping shown on Lefa come from sellers and may change. Anything we estimate is marked as an estimate.</p>
    </DocPage>
  );
}

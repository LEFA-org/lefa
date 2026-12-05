import { redirect } from '@api/request';

// /: 모두 Explore로 (로그인 여부와 상관없이). 창작자 랜딩은 /for-creators로 옮겼다 — 어디에 보일지는 아직 정하지 않았다.
// /를 다시 랜딩으로 되돌리려면 이 redirect를 없애고 routes/for-creators의 화면을 index로 돌리면 된다
export async function load() {
  redirect('/explore');
}

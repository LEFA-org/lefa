// discover 화면 묶음 (ko): 둘러보기 · 검색 · 프로필 · 창작자 · 컬렉션 · 알림 · 부품 · 안내 문서 · 오류
import type { Catalog } from '..';

export const discover: Catalog = {
  // 둘러보기 (피드 · 갤러리)
  Feed: '피드', Gallery: '갤러리', View: '보기', 'For you': '추천', Trending: '인기',
  'Filter the feed': '피드 거르기', Filter: '필터', 'Filter, {n} on': '필터, {n}개 켜짐', 'Post type': '게시물 종류',
  'All posts': '모든 게시물', Progress: '진행 중', Showcase: '전시', General: '일반',
  'Only posts with a 3D model': '3D 모델이 있는 게시물만', Category: '분류', Categories: '분류', 'All categories': '모든 분류',
  'Clear filters': '필터 지우기', 'No works match these filters': '이 필터에 맞는 작품이 없어요', 'Remove a filter, or search with a different word.': '필터를 하나 빼거나 다른 말로 검색해 보세요.',
  'No posts match these filters': '이 필터에 맞는 게시물이 없어요', 'Remove a filter to see more builds.': '필터를 하나 빼면 더 많은 작품을 볼 수 있어요.',
  'Follow creators to fill this tab': '창작자를 팔로우하면 여기가 채워져요', 'Log in to see who you follow': '로그인하면 팔로우하는 사람의 글을 볼 수 있어요',
  'Posts from creators you follow show up here.': '팔로우하는 창작자의 게시물이 여기에 나와요.', 'Find creators': '창작자 찾기',
  'Nothing here yet': '아직 아무것도 없어요', 'Be the first to post a build.': '첫 작품을 올려 보세요.',
  'Suggested creators': '추천 창작자', 'See all': '모두 보기', Creator: '창작자', 'Trending tags': '인기 태그',
  About: '소개', Help: '도움말', Terms: '약관', Privacy: '개인정보',
  // 갤러리 도구 줄
  '3D available': '3D 있음', Buildable: '조립 가능', 'Comes with instructions and a parts list': '설명서와 부품 목록이 있어요',
  'Sort by': '정렬', Sort: '정렬', 'Recommended|sort': '추천순', 'Recent|sort': '최신순', 'Popular|sort': '인기순', 'New|sort': '새로 온', 'Remove {name}': '{name} 빼기',
  // 검색
  'Try a tag': '이런 태그는 어때요', 'Results for “{q}”': '“{q}” 검색 결과', 'Nothing matched “{typed}”, so these are results for “{q}”.': '“{typed}”에 맞는 결과가 없어서 “{q}” 결과를 보여 드려요.',
  'Search for “{typed}” instead': '“{typed}”(으)로 검색하기', 'Result types': '결과 종류', 'No results for “{q}”': '“{q}” 검색 결과가 없어요',
  'Check the spelling, or try a broader word.': '맞춤법을 확인하거나 더 넓은 말로 검색해 보세요.', 'Clear search': '검색 지우기', 'Browse explore': '둘러보기로 가기', Try: '추천 검색어',
  'Remove a filter to see more.': '필터를 하나 빼면 더 볼 수 있어요.', 'No creators match “{q}”': '“{q}”에 맞는 창작자가 없어요', 'Try the Works or Posts tab.': '작품나 게시물 탭을 확인해 보세요.',
  'No posts match “{q}”': '“{q}”에 맞는 게시물이 없어요', 'Try the Works or Creators tab.': '작품나 창작자 탭을 확인해 보세요.', 'Popular works': '인기 작품',
  Works: '작품', Posts: '게시물', Tags: '태그', 'Recent searches': '최근 검색', 'Popular tags': '인기 태그', 'Clear all': '모두 지우기',
  'Search for <0>“{q}”</0>': '<0>“{q}”</0> 검색', 'Search works, posts and creators': '작품, 게시물, 창작자 검색', Suggestions: '검색 제안',
  'Remove {q} from recent searches': '최근 검색에서 {q} 지우기', Navigate: '이동',
  // 프로필
  'Edit profile': '프로필 편집', Followers: '팔로워', Featured: '대표 작품', 'Profile sections': '프로필 구역',
  'Share your first build': '첫 작품을 공유해 보세요', 'No works yet': '아직 작품이 없어요', 'Works collect photos, a 3D model and build steps in one place.': '작품에는 사진, 3D 모델, 조립 단계가 한곳에 모여요.',
  'New work': '새 작품', 'No posts yet': '아직 게시물이 없어요', 'Unblocked {name}': '{name}님 차단을 풀었어요', 'You blocked {name}': '{name}님을 차단했어요',
  'You won’t see their works, posts or comments, and they can’t comment on, like or follow anything of yours.': '이 사람의 작품 · 게시물 · 댓글이 보이지 않고, 이 사람은 내 글에 댓글 · 좋아요 · 팔로우를 할 수 없어요.',
  'Link copied': '링크를 복사했어요', 'Share profile': '프로필 공유', 'Copy profile link': '프로필 링크 복사', 'Report profile': '프로필 신고',
  // 창작자
  'Find builders and follow their work': '창작자를 찾아 작품을 팔로우해 보세요', 'No creators yet': '아직 창작자가 없어요', 'Try a name, a handle, or a theme like “space”.': '이름, 핸들, 또는 “space” 같은 주제로 찾아보세요.',
  'Creators show up here once they publish a work.': '작품을 공개한 창작자가 여기에 나와요.', 'Browse popular': '인기 창작자 보기', 'Popular creators': '인기 창작자', 'Search creators': '창작자 검색',
  '{n} followers': '팔로워 {n}명', '{name}’s work': '{name}님의 작품',
  // 컬렉션
  'Delete this collection? The works stay in Saved.': '이 컬렉션을 삭제할까요? 작품은 저장함에 그대로 남아요.', Collections: '컬렉션', Public: '공개', Private: '비공개',
  'by you · shown on your profile': '내 컬렉션 · 프로필에 보임', 'by you': '내 컬렉션', 'by {name}': '{name}님의 컬렉션',
  'Use “Add to a collection” on a work to put it here.': '작품에서 “컬렉션에 담기”를 누르면 여기에 담겨요.', 'Public collections show on your profile': '공개 컬렉션은 프로필에 보여요',
  'Only works others can see appear there. Deleting this collection doesn’t unsave anything — the works stay in Saved.': '다른 사람이 볼 수 있는 작품만 거기에 나와요. 컬렉션을 삭제해도 저장은 풀리지 않아요. 작품은 저장함에 그대로 남아요.',
  'New collection': '새 컬렉션', 'Edit collection': '컬렉션 편집', Create: '만들기', Name: '이름', 'Castles to build': '만들고 싶은 성', Description: '설명', 'Who can see it': '공개 범위',
  Reorder: '순서 바꾸기', 'Reorder collections': '컬렉션 순서 바꾸기', 'Public collections show on your profile in this order.': '공개 컬렉션은 이 순서대로 프로필에 보여요.', 'Save order': '순서 저장', 'Collection order saved': '컬렉션 순서를 저장했어요',
  'Shown on your profile. Only works others can see appear in it.': '프로필에 보여요. 다른 사람이 볼 수 있는 작품만 나와요.', 'Only you.': '나만 볼 수 있어요.',
  'Add to a collection': '컬렉션에 담기', 'No collections yet.': '아직 컬렉션이 없어요.', 'New collection name': '새 컬렉션 이름', 'Adding saves it. Unsaving takes it out of every collection.': '담으면 저장도 돼요. 저장을 풀면 모든 컬렉션에서 빠져요.',
  // 작품 카드
  'draft|status': '초안', 'private|status': '비공개', 'archived|status': '보관됨',
  // 알림
  'Mark all as read': '모두 읽음으로 표시', 'Notification settings': '알림 설정', Show: '보기', All: '전체', '3D comments': '3D 댓글', Comments: '댓글', Follows: '팔로우',
  'You’re all caught up': '새 알림을 모두 확인했어요', 'Likes, comments, pinned 3D comments, new versions of works you saved and your parts quotes show up here.': '좋아요, 댓글, 핀 3D 댓글, 저장한 작품의 새 버전, 부품 견적이 여기에 나와요.',
  Today: '오늘', Earlier: '이전', 'Opening a 3D comment': '3D 댓글을 열면', 'Opens the post or work': '게시물이나 작품을 열어요', 'Loads the model version it was written on': '댓글을 쓴 때의 모델 버전을 불러와요',
  'Selects the pin and shows the thread': '핀을 고르고 대화를 보여 줘요', '3D comment alerts': '3D 댓글 알림', 'On for your published works': '공개한 작품에 켜짐', 'On for all your works': '모든 작품에 켜짐', Off: '꺼짐',
  'A 3D comment you were mentioned in is no longer available. The post was deleted or made private.': '나를 언급한 3D 댓글을 더 이상 볼 수 없어요. 게시물이 삭제됐거나 비공개로 바뀌었어요.',
  'A post you were notified about is no longer available. The post was deleted or made private.': '알림을 받은 게시물을 더 이상 볼 수 없어요. 게시물이 삭제됐거나 비공개로 바뀌었어요.',
  'A comment you were notified about is no longer available. The post was deleted or made private.': '알림을 받은 댓글을 더 이상 볼 수 없어요. 게시물이 삭제됐거나 비공개로 바뀌었어요.',
  ', a work you saved, was updated to v{version}': ' · 저장한 작품이 업데이트됐어요 (v{version})', ', a work you saved, was updated': ' · 저장한 작품이 업데이트됐어요',
  'and|others': '외', 'Pin {n}': '핀 {n}', 'New version': '새 버전', Dismiss: '지우기', 'Follow back': '맞팔로우',
  // 부품
  Parts: '부품', 'BrickLink number not in LDraw (probably {id})': 'LDraw에 BrickLink 번호가 없어요 (아마 {id})', 'Add to My parts': '내 부품에 추가', 'Log in to add it': '로그인하고 추가하기',
  'In My parts': '내 부품에 있는 것', Used: '중고', 'New|condition': '새것', 'You don’t have this part yet.': '아직 이 부품이 없어요.', 'Open My parts': '내 부품 열기',
  'This number is now LDraw {to}.': '이 번호는 이제 LDraw {to}예요.', 'Open {to}': '{to} 열기',
  'Search {n} parts from the LDraw library by number (LDraw or BrickLink) or name.': 'LDraw 라이브러리의 부품 {n}개를 번호(LDraw 또는 BrickLink)나 이름으로 찾아보세요.',
  'First 60 matches': '처음 60개', '{n} in My parts': '내 부품에 {n}개', 'No parts match “{q}”': '“{q}”에 맞는 부품이 없어요',
  'Try the number printed on the part, a shorter name, or a BrickLink number.': '부품에 찍힌 번호, 더 짧은 이름, 또는 BrickLink 번호로 찾아보세요.',
  // 로그인 안내
  'Log in to continue': '계속하려면 로그인해 주세요', 'Log in to like this': '좋아요를 누르려면 로그인해 주세요', 'Log in to save this': '저장하려면 로그인해 주세요',
  'Log in to follow creators': '창작자를 팔로우하려면 로그인해 주세요', 'Log in to like this comment': '댓글에 좋아요를 누르려면 로그인해 주세요', 'Log in to comment': '댓글을 달려면 로그인해 주세요',
  'Log in to pin a comment': '핀 댓글을 달려면 로그인해 주세요', 'Log in to reply': '답글을 달려면 로그인해 주세요', 'Log in to report this': '신고하려면 로그인해 주세요',
  'Log in to save this to a collection': '컬렉션에 담으려면 로그인해 주세요', 'Join Lefa to like, save and comment on builds. We’ll bring you back here.': 'Lefa에 가입하면 작품에 좋아요 · 저장 · 댓글을 남길 수 있어요. 로그인하면 이 페이지로 돌아와요.',
  // 오류 · 로딩
  'It may have been removed, made private, or the link is wrong.': '삭제됐거나 비공개로 바뀌었거나, 링크가 잘못됐을 수 있어요.', 'Go to Explore': '둘러보기로 가기',
  'Something went wrong': '문제가 생겼어요', 'Try again in a moment. If it keeps happening, contact {email}.': '잠시 뒤 다시 시도해 주세요. 계속 그러면 {email}로 알려 주세요.', Loading: '불러오는 중',
  // 탈퇴 뒤
  'Your account is deleted': '계정을 삭제했어요', 'Everything you shared is gone from Lefa. Order records stay for 5 years with your details hidden. Thanks for building with us.': '공유한 모든 것이 Lefa에서 사라졌어요. 주문 기록은 개인 정보를 가린 채 5년 동안 보관돼요. 함께 만들어 주셔서 고마워요.',
  'Back to Lefa': 'Lefa로 돌아가기',
  // 소개
  'About Lefa': 'Lefa 소개', 'Lefa is where people share LEGO® builds in 3D. Rotate a model, click any part to see what it is, change its pose, and pin a comment to the exact part you mean.': 'Lefa는 LEGO® 작품을 3D로 공유하는 곳이에요. 모델을 돌려 보고, 부품을 눌러 무엇인지 확인하고, 자세를 바꾸고, 말하고 싶은 부품에 정확히 댓글을 고정할 수 있어요.',
  'What you can do': '할 수 있는 것', 'Post progress and finished builds, with photos or a 3D model from BrickLink Studio, LDraw or Litor.': '만드는 과정과 완성작을 사진이나 BrickLink Studio · LDraw · Litor의 3D 모델과 함께 올려요.',
  'Leave comments pinned to parts. They follow the part through poses and new versions.': '부품에 핀 댓글을 남겨요. 자세가 바뀌거나 새 버전이 나와도 댓글은 그 부품을 따라가요.',
  'Keep the parts you own in <0>My parts</0>, see what you’re missing for any build, and export a Wanted List for BrickLink or Rebrickable.': '가진 부품을 <0>내 부품</0>에 모아 두고, 어떤 작품이든 모자란 부품을 확인하고, BrickLink나 Rebrickable용 Wanted List로 내보내요.',
  'Lefa isn’t affiliated with the LEGO Group. LEGO® is a trademark of the LEGO Group. Part data comes from the <0>LDraw parts library</0> (CC BY 4.0).': 'Lefa는 LEGO Group과 관계가 없어요. LEGO®는 LEGO Group의 상표예요. 부품 데이터는 <0>LDraw 부품 라이브러리</0>(CC BY 4.0)에서 가져와요.',
  // 도움말
  'Which files can I upload?': '어떤 파일을 올릴 수 있나요?', 'Studio (.io), LDraw (.ldr, .mpd) and Litor (.litor), up to 64 MB. Open your work in <0>Studio</0> and upload the model; it’s converted in a few seconds.': 'Studio(.io), LDraw(.ldr, .mpd), Litor(.litor) 파일을 64MB까지 올릴 수 있어요. <0>스튜디오</0>에서 작품을 열고 모델을 올리면 몇 초 안에 변환돼요.',
  'How do pinned comments work?': '핀 댓글은 어떻게 작동하나요?', 'On the 3D model, click a part and choose “Comment here”. The pin stays on that part when the pose changes. When the creator posts a new version, pins on parts that changed are marked “Needs a check”.': '3D 모델에서 부품을 누르고 “여기에 댓글”을 고르세요. 자세가 바뀌어도 핀은 그 부품에 남아요. 창작자가 새 버전을 올리면 바뀐 부품의 핀에는 “확인 필요” 표시가 붙어요.',
  'How does “Build this” know what I have?': '“이 작품 만들기”는 내가 가진 부품을 어떻게 알까요?', 'It compares a work’s parts list with <0>My parts</0>. Import a BrickLink or Rebrickable list, add parts by hand, or use “I built this”. Lines we can’t match to one part for sure aren’t counted until you confirm them.': '작품의 부품 목록을 <0>내 부품</0>과 비교해요. BrickLink나 Rebrickable 목록을 가져오거나, 직접 부품을 추가하거나, “만들었어요”를 쓰세요. 한 부품으로 확실히 맞출 수 없는 줄은 확인하기 전까지 세지 않아요.',
  'Publishing from Litor': 'Litor에서 공개하기', 'Create a token in <0>Settings › Connections</0>, then publish new versions and read pinned feedback from Litor or the lefa command.': '<0>설정 › 연결</0>에서 토큰을 만든 뒤, Litor나 lefa 명령으로 새 버전을 공개하고 핀 피드백을 읽어요.',
  // 개인정보 (참고 번역)
  'Draft — a summary of how Lefa handles your data. The full policy will be published after legal review.': '초안 — Lefa가 데이터를 다루는 방식을 요약했어요. 전체 방침은 법률 검토 뒤 공개해요. 이 한국어 번역은 참고용이며, 영어 원문이 우선해요.',
  'What we keep': '보관하는 정보', 'Your email and a hashed password (we never store the password itself), to sign you in.': '로그인을 위한 이메일과 해시된 비밀번호 (비밀번호 자체는 절대 저장하지 않아요).',
  'Your name, handle and bio — shown on your public profile.': '이름, 핸들, 소개 — 공개 프로필에 보여요.', 'Sign-in sessions, to keep your account secure. Session tokens are stored only as hashes.': '계정을 안전하게 지키기 위한 로그인 세션. 세션 토큰은 해시로만 저장해요.',
  'What you upload — photos, models and comments — to run the service.': '서비스 운영을 위해 올린 것 — 사진, 모델, 댓글.', 'The parts you add to My parts and your Wanted Lists, visible only to you.': '내 부품에 추가한 부품과 Wanted List — 나만 볼 수 있어요.',
  'Who sees what': '누가 무엇을 보나요', 'Your email is never shown to other people. Private works and files are visible only to you; that limit is enforced on our servers, not just in the page.': '이메일은 다른 사람에게 절대 보이지 않아요. 비공개 작품과 파일은 나만 볼 수 있고, 이 제한은 화면뿐 아니라 서버에서도 지켜져요.',
  'AI suggestions when you import': '가져오기의 AI 제안',
  'When you import posts, you can ask AI to sort out posts that aren’t LEGO or to group them into works. Only when you press the button and agree, we send Google Gemini the captions of the posts you selected and one photo from each — without your account name, @mentions, location or camera details. Google uses them only to make those suggestions. You can change every suggestion, and nothing is created until you review it.': '게시물을 가져올 때 AI에게 LEGO가 아닌 게시물을 골라내거나 작품으로 묶어 달라고 할 수 있어요. 버튼을 누르고 동의했을 때만, 고른 게시물의 캡션과 게시물마다 사진 한 장을 Google Gemini에 보내요 — 계정 이름, @멘션, 위치, 카메라 정보는 빼고요. Google은 이것을 제안을 만드는 데만 써요. 모든 제안은 바꿀 수 있고, 검토하기 전에는 아무것도 만들어지지 않아요.',
  'Your copy, and leaving': '내 데이터 사본과 탈퇴', 'Settings › Account & privacy makes a .zip of your data — profile, works with their versions and original files, posts, comments, parts lists and orders — that you can download for 7 days.': '설정 › 계정 및 개인정보에서 내 데이터를 .zip으로 만들 수 있어요 — 프로필, 버전과 원본 파일을 포함한 작품, 게시물, 댓글, 부품 목록, 주문. 7일 동안 내려받을 수 있어요.',
  'Deleting your account removes your login, profile, works, posts, photos, follows, saves and parts lists right away. Your comments on other people’s work lose their text and show “Deleted account”, so replies still make sense. Order and payment records are kept for 5 years, as e-commerce law requires, with your name, phone and address removed. You can’t delete your account while a paid order is still on its way.': '계정을 삭제하면 로그인, 프로필, 작품, 게시물, 사진, 팔로우, 저장, 부품 목록이 바로 지워져요. 다른 사람의 작품에 단 댓글은 내용이 지워지고 “삭제된 계정”으로 보여서 답글의 흐름은 유지돼요. 주문 · 결제 기록은 전자상거래법에 따라 이름, 전화번호, 주소를 지운 채 5년 동안 보관해요. 결제한 주문이 배송 중이면 계정을 삭제할 수 없어요.',
  'Still to decide': '아직 정하지 않은 것', 'Where data is stored and how backups age out depend on choices we haven’t made yet. We’ll publish them here before launch.': '데이터를 어디에 저장하고 백업을 언제 지울지는 아직 정하지 않았어요. 출시 전에 여기에 알려 드릴게요.',
  // 약관 (참고 번역)
  'Draft — a summary of the rules we’re working to. The full terms will be published after legal review.': '초안 — 지금 따르는 규칙을 요약했어요. 전체 약관은 법률 검토 뒤 공개해요. 이 한국어 번역은 참고용이며, 영어 원문이 우선해요.',
  'Your work stays yours': '내 작품은 내 것이에요', 'You keep the rights to what you post. You let Lefa show it on the service as you choose (public, followers or only you), and you can delete it any time.': '올린 것의 권리는 그대로 내게 있어요. Lefa는 내가 고른 범위(전체 공개, 팔로워, 나만)대로 서비스에 보여 줄 수 있고, 언제든 삭제할 수 있어요.',
  'Post what you have the right to post': '올릴 권리가 있는 것만 올려 주세요', 'Share your own builds and photos, or work you have permission to share. Don’t post copies of official sets or other people’s designs as your own. We remove content that infringes rights when it’s reported and confirmed.': '내 작품과 사진, 또는 공유해도 된다고 허락받은 작품을 올려 주세요. 공식 세트나 다른 사람의 디자인을 베껴 내 것처럼 올리지 마세요. 권리를 침해한 콘텐츠는 신고가 들어와 확인되면 삭제해요.',
  'Be decent': '서로 존중해 주세요', 'No harassment, hate, spam or illegal content. Reported content may be hidden while we review it, and repeated violations can close an account.': '괴롭힘, 혐오, 스팸, 불법 콘텐츠는 안 돼요. 신고된 콘텐츠는 검토하는 동안 숨겨질 수 있고, 위반이 반복되면 계정이 정지될 수 있어요.',
  'Prices and stock': '가격과 재고', 'Part prices, stock and shipping shown on Lefa come from sellers and may change. Anything we estimate is marked as an estimate.': 'Lefa에 보이는 부품 가격, 재고, 배송비는 판매자에게서 온 정보라 바뀔 수 있어요. 추정한 값은 추정치라고 표시해요.',
  // 단위
  'unit:match': '결과 {n}개', 'unit:other': '{n}명',
  'Tags to try': '써 볼 태그',
};

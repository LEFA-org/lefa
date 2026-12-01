# Discovery: what the feed and gallery show (03-09)

Code: `apps/api/src/lib/queries/posts.ts` (`feedPostsFiltered`, `FEED_RULES`), `apps/api/src/lib/queries/projects.ts` (`galleryProjects`).

## Never shown to anyone but the owner
- Drafts, private posts, followers-only posts to non-followers.
- Anything hidden by Lefa (`hidden_at`), and everything from a suspended account (`users.suspended_until > now()`). This is enforced in `postVisible` / `projectVisible` / `commentLive` and in `media-access` (files), so search, feeds, profiles, direct URLs and photos all follow it.
- Anything between two people when one blocked the other.

## Feed tabs
| Tab | Shows | Order |
|---|---|---|
| Following | posts by people you follow | newest first |
| Trending | everyone's public posts | engagement ÷ (age in hours + 2)^1.2 |
| For you | everyone's public posts | Trending's score, ×2 for people you follow, ×2 for posts on a project in one of **your interests**; at most **2 posts per creator** in a page |

**Engagement** = likes + 2 × comments (not deleted, not hidden) + 3 × saves.

**Cold start** (no follows and no likes yet): For you starts with posts from the last **7 days**, by engagement (×2 for your interests); if that is fewer than a page, older posts fill the rest.

## Interests
Right after signing up (and the first time a Google account comes in) Lefa asks which project categories you like (`/welcome`, the categories from Studio without Other). Skipping is fine and it doesn't ask again; Settings › Profile › Interests changes them. They are private (`profiles.interests`). For you and the gallery's **recommended** sort multiply a project's — or a post's project's — score by 2 when its category is one of them (`FEED_RULES.interestBoost`); nothing is hidden.

## Left out of recommendations (For you, Trending, the gallery's recommended and popular sorts)
- Posts and projects with **3 or more reports still waiting** for review (`open` or `reviewing`). They come back once the reports are dismissed.
- Anything **you reported** yourself.

Following, search and profiles are not recommendations: they still show reported (but not hidden) content.

## Not counted anywhere
External accounts' numbers (Instagram likes and the like) are never added to Lefa's engagement.

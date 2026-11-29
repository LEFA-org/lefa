# Litor API v1

Litor talks to LEFA over this API. Every route is under `/api/litor/v1` and takes `Authorization: Bearer lefa_…`, except the browser sign-in exchange. JSON in and out, unless a route says multipart or file. Errors are `{ "error": "<sentence a person can read>" }` with a fitting status. Only the project's owner can see or change it: anyone else gets 404, never 403, so a project's existence doesn't leak.

Three acts stay separate (Litor's core decision 7):
- **Save** never leaves the Mac.
- **Sync** uploads a revision without changing what others see (`current=false`).
- **Publish** is the only act that changes what others see. It sets `currentRevisionId` and `status`.

Numbers are revision numbers (1, 2, 3 …) as people see them, not ids, except where the route says id.

URLs in responses (`url`, `coverUrl`, `avatarUrl`, `status_url`, `page`) are paths on the LEFA origin (`/projects/…`, `/files/…`); Litor prefixes the server address it already knows. Times are ISO 8601 strings.

## Account

| Route | Does |
|---|---|
| `GET /me` | `{ user: { id, handle, displayName, avatarUrl }, token: { name, prefix, createdAt, lastUsedAt } }` |
| `DELETE /token` | Revokes the token that made the request. 204 (401 if the token is already gone). Litor's "Disconnect account" |

### Browser sign-in (loopback)
1. Litor listens on `http://127.0.0.1:<port>/callback`.
2. Litor opens `<LEFA>/connect/litor?redirect_uri=http://127.0.0.1:<port>/callback&state=<random>&device=<name>` in the browser.
3. The page asks the signed-in person "Connect Litor on <device>?", with Connect and Cancel. A visitor who isn't signed in signs in first and comes back.
4. Connect makes a one-time code, valid 5 minutes and usable once, tied to a new token named `Litor on <device>`. The browser goes to `redirect_uri?code=<code>&state=<state>`. Cancel goes to `redirect_uri?error=cancelled&state=<state>`.
5. Litor calls `POST /connect/exchange` with `{ code }`, and no Bearer → `{ token }`. A wrong, used or expired code → 400.

The code is stored only as a hash (`connect_codes`) and deleted when it is exchanged; the token itself is created at exchange time, so its raw value is never stored or put in a URL.

`redirect_uri` must be `http://127.0.0.1:<port>/…` or `http://localhost:<port>/…`. Anything else is refused on the page, and nothing is redirected.

## Projects

`Project` in responses:
```
{ id, title, slug, url, status: "draft"|"published"|"private"|"archived", kind: "showcase"|"buildable",
  coverUrl: string|null, hasModel: boolean, photoCount: number, unpublishedMedia: boolean,
  currentRevision: number|null,      // the public one when status = published
  latestRevision: { number, status, partCount, createdAt, label } | null,
  updatedAt, createdAt }
```

| Route | Does |
|---|---|
| `GET /projects` | `{ projects: Project[] }`, most recently updated first. `hasModel` is true once any revision has been uploaded; projects imported from Instagram with no model have `hasModel: false` |
| `POST /projects` `{ title }` | Creates a private draft (`status: draft`, default permissions, unique slug). 201 `{ project }` |
| `GET /projects/:id` | `{ project }` |
| `PATCH /projects/:id` `{ title?, publish?: { revision: number, visibility: "public"|"private" , note?: string } }` | `title` renames. `publish` makes that revision the current one. It must be `ready`, otherwise 409. Public sets `status: published` (and `publishedAt` the first time); private sets `status: private` if it was ever published, `draft` if not. `note` becomes the revision's label if it has none. A revision number the project doesn't have → 404; a malformed body → 400. Publishing makes the revision current exactly as the Studio's "Make current" does: open pins move to it (or go `needs_review`) and people who saved the project are notified. Returns `{ project }` |

## Revisions

`Revision`: `{ id, number, label, status: "uploaded"|"converting"|"ready"|"failed", failure, progress, partCount, modelHash, isCurrent, createdAt }`

| Route | Does |
|---|---|
| `GET /projects/:id/revisions` | `{ revisions: Revision[] }`, newest first |
| `GET /projects/:id/revisions?id=<id>` | one `Revision` (for polling conversion); 404 if the project has no such revision |
| `POST /projects/:id/revisions` multipart | `file` (.litor/.io/.ldr/.mpd, up to 64 MB), `label?`, `current?` (`"true"` = make it current once converted; missing or `"false"` = Sync; anything else → 400), `base?` (the revision number Litor last synced from), `force?` (`"true"` skips the base check). If `base` is given, the project's latest revision number is greater than `base`, and `force` isn't set, then: 409 `{ error, conflict: { latest: Revision } }` and nothing is stored. Otherwise 202 `{ revision: { id, number, status }, status_url, page }`. A project with no current revision makes its first converted revision current, except that a Sync to a `published` project never does: Sync must not change what others see. A conversion that finishes after a newer revision became current doesn't replace it. Two uploads at once get different numbers (or a 409 if `base` is stale). Others only ever see revisions that have been current or attached to a public post: a Sync stays private to the owner even on a published project |
| `GET /projects/:id/revisions/:number/source` | The uploaded original file as stored (`application/octet-stream`), with `Content-Disposition: attachment; filename="<sourceFileName>"`. This is what "Download & open" uses; the converted viewer package can't rebuild a Litor project |

## Feedback

| Route | Does |
|---|---|
| `GET /projects/:id/feedback[?revision=N]` | As before. Each row also has `comment_id` and `status`, and each reply has `id` |
| `POST /projects/:id/feedback/:commentId/replies` `{ body }` | Reply as the token's user. Same rules and notification as a reply on the web: the body is trimmed, 1–4,000 characters (400 otherwise); the pin's author gets a `reply` notification (and the target's owner, if that isn't the token's user). 201 `{ reply: { id, author, body, created_at } }` |
| `PATCH /projects/:id/feedback/:commentId` `{ status?: "open"|"resolved", partId?: string, localPoint?: [x,y,z], localNormal?: [x,y,z]|null }` | `status` resolves or reopens: sets `resolvedBy`/`resolvedAt` (reopen clears them) and, like the web, sends the pin's author a `resolved` notification. `partId` (a Litor PartInstanceId as a decimal string) re-attaches a `needs_review` pin to that part on the pin's revision: `status → open`, the anchor becomes a `part` anchor (a connection's other part is dropped) and the rebase note is kept. `localPoint`/`localNormal` (in that part's coordinates, mm) replace the stored point; without them the point is kept, and a pin that had no part must send `localPoint`. A pin that isn't `needs_review`, or a revision that isn't converted → 409; a part that isn't in that revision → 400. Both fields together re-attach first, then set the status. Returns the updated row itself, in the shape GET uses |

`:commentId` must be a root comment (not a reply, not deleted) with a pin on a revision of this project; anything else → 404.
A comment is never deleted or auto-resolved through this API.
The web's reply and resolve paths have no block or rate-limit checks today, so neither does this API; both call the same functions (`apps/api/src/lib/feedback.ts`), so a rule added there applies to both.

## Media

| Route | Does |
|---|---|
| `POST /projects/:id/media` multipart | `files` (1–12 images, up to 20 MB each), `to: "gallery"|"cover"|"post_draft"`. Images are checked by their bytes as in the Studio: PNG, JPEG, WebP or GIF; width and height are read from the file. Every file is checked first, and if one fails nothing is stored (400, or 413 when too large). `gallery` appends them to the project's photos in the order sent; like the Studio, the first becomes the cover if the project has none. `cover` takes the first file as the cover and also adds them all to the gallery. `post_draft` makes a draft post (`visibility: draft`, `kind: progress`, empty body) on the project with these photos in order; they don't go into the gallery. 201 `{ media: [{ id, url }], post?: { id, url } }`, where `post.url` is the Studio page that edits the draft |
| `PUT /projects/:id/instructions` multipart | `file` (PDF, checked by its `%PDF-` header, up to 50 MB — the Studio's limit). Sets the project's instructions PDF, replacing any earlier one, the same way the Studio does: one PDF per project (`projects.instructions_media_id`), and the project's `kind` is left as it is. A non-PDF → 400, too large → 413. 200 `{ instructions: { id, url, bytes } }` |

## Parts

| Route | Does |
|---|---|
| `POST /projects/:id/wanted` `{ name?, revision?, lines: [{ part, color, qty }] }` | Makes a Wanted list from Litor's parts list. `part` is the LDraw part number without `.dat` (a trailing `.dat` is dropped, case is folded to lower); `color` is the LDraw colour code, a whole number from 0; `qty` is a whole number from 1 to 100,000. 1–5,000 lines; the first bad line → 400 `Line N: …` and nothing is made. Lines with the same part and colour are summed. `revision` (a number) links the list to that revision, 404 if the project has none. `name` defaults to `<title> — parts` (plus ` (vN)`). Parts aren't checked against the catalogue, as with the web's "missing parts" list. 201 `{ wanted: { id, url } }`, `url` = `/library/wanted/<id>`. Litor opens `url` in the browser; inventory, quote and checkout stay on the web |

## Limits and safety
- **Photos and PDFs on a published project wait for Publish.** `POST /projects/:id/media` (gallery, cover) and `PUT /projects/:id/instructions` change the owner's working copy — `coverUrl`, `photoCount` and the Studio show it — but visitors keep seeing the published photos, cover and PDF until the project is published again: `PATCH /projects/:id` with `publish.visibility: "public"`, or **Publish changes** in the Studio. `unpublishedMedia: true` means there is something waiting. On a draft or private project nothing is shown to others anyway, so it's always `false` there.
- **Idempotency-Key** (optional, any write): send `Idempotency-Key: <8–200 of A-Z a-z 0-9 . _ ->` and a retry with the same key gets the first response back (`Idempotent-Replayed: true`) instead of doing it again — e.g. a project created once. Keys are per token and kept 24 h. The same key on a different request (method, path, body size or type) → 422; while the first request is still running → 409. Failures (5xx, 401, 429) aren't kept, so they can be retried.
- **PKCE** for browser sign-in (recommended): add `code_challenge=<base64url(sha256(verifier))>&code_challenge_method=S256` to `/connect/litor`, then send `{ code, code_verifier }` to `POST /connect/exchange`. A code made with a challenge only exchanges with the matching verifier. `plain` isn't accepted. Codes made without a challenge still exchange without one (today's Litor); that will be required later.
- **Tokens** stop working after 180 days without use (each use restarts the count) → 401; connect again.
- **Rate and size:** 120 writes a minute per token (429), bodies over the route's limit get 413 before they're read (revisions 70 MB, media 250 MB, instructions 55 MB, others 1 MB), at most 5 revisions waiting to convert and 30 uploads an hour per person (429).
- Tokens are hashed at rest (as now). `DELETE /token` removes the row.
- Uploads keep the existing size limits. File names are cleaned as in the revisions route.
- Every write checks ownership, as reads do.

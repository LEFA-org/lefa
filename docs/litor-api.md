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
  coverUrl: string|null, hasModel: boolean, photoCount: number,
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
| `POST /projects/:id/revisions` multipart | `file` (.litor/.io/.ldr/.mpd, up to 64 MB), `label?`, `current?` (`"false"` = Sync, don't make current), `base?` (the revision number Litor last synced from), `force?` (`"true"` skips the base check). If `base` is given, the project's latest revision number is greater than `base`, and `force` isn't set, then: 409 `{ error, conflict: { latest: Revision } }` and nothing is stored. Otherwise 202 `{ revision: { id, number, status }, status_url, page }`. A project with no current revision makes its first converted revision current, except that a Sync to a `published` project never does: Sync must not change what others see |
| `GET /projects/:id/revisions/:number/source` | The uploaded original file as stored (`application/octet-stream`), with `Content-Disposition: attachment; filename="<sourceFileName>"`. This is what "Download & open" uses; the converted viewer package can't rebuild a Litor project |

## Feedback

| Route | Does |
|---|---|
| `GET /projects/:id/feedback[?revision=N]` | As before. Each row also has `comment_id` and `status` |
| `POST /projects/:id/feedback/:commentId/replies` `{ body }` | Reply as the token's user. Same rules and notification as a reply on the web. 201 `{ reply: { id, author, body, created_at } }` |
| `PATCH /projects/:id/feedback/:commentId` `{ status?: "open"|"resolved", partId?: string }` | `status` resolves or reopens: sets `resolvedBy`/`resolvedAt` and notifies like the web does. `partId` (a Litor PartInstanceId as a decimal string) re-attaches a `needs_review` pin to that part on the pin's revision: `status → open` and the rebase note is kept. Returns the updated row in the shape GET uses |

A comment is never deleted or auto-resolved through this API.

## Media

| Route | Does |
|---|---|
| `POST /projects/:id/media` multipart | `files` (1–12 images: png/jpeg/webp, up to 20 MB each), `to: "gallery"|"cover"|"post_draft"`. `gallery` appends them to the project's photos. `cover` takes the first file as the cover and also adds it to the gallery. `post_draft` makes a draft post on the project with these photos. 201 `{ media: [{ id, url }], post?: { id, url } }` |
| `PUT /projects/:id/instructions` multipart | `file` (PDF, up to 64 MB), `revision?`. Sets the project's instructions PDF, replacing any earlier one, the same way the Studio does. 200 `{ instructions: { id, url, bytes } }` |

## Parts

| Route | Does |
|---|---|
| `POST /projects/:id/wanted` `{ name?, revision?, lines: [{ part, color, qty }] }` | Makes a Wanted list from Litor's parts list. `part` is the LDraw part number without `.dat`; `color` is the LDraw colour code. Lines with the same part and colour are summed. 201 `{ wanted: { id, url } }`. Litor opens `url` in the browser; inventory, quote and checkout stay on the web |

## Limits and safety
- Tokens are hashed at rest (as now). `DELETE /token` removes the row.
- Uploads keep the existing size limits. File names are cleaned as in the revisions route.
- Every write checks ownership, as reads do.

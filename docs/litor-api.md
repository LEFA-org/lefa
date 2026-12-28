# Litor API v1

Litor talks to LEFA over this API. Every route is under `/api/litor/v1` and takes `Authorization: Bearer lefa_…`, except the browser sign-in exchange. JSON in and out, unless a route says multipart or file. Errors are `{ "error": "<sentence a person can read>", "code": "<fixed code>" }` with a fitting status (see **Errors** below). Only the project's owner can see or change it: anyone else gets 404, never 403, so a project's existence doesn't leak.

Three acts stay separate (Litor's core decision 7):
- **Save** never leaves the Mac.
- **Sync** uploads a revision without changing what others see (`current=false`).
- **Publish** is the only act that changes what others see. It sets `currentRevisionId` and `status`.

Numbers are revision numbers (1, 2, 3 …) as people see them, not ids, except where the route says id.

URLs in responses (`url`, `coverUrl`, `avatarUrl`, `status_url`, `page`) are paths on the LEFA origin (`/projects/…`, `/files/…`); Litor prefixes the server address it already knows. Times are ISO 8601 strings.

## Account

| Route | Does |
|---|---|
| `GET /me` | `{ user: { id, handle, displayName, avatarUrl }, token: { name, prefix, createdAt, lastUsedAt }, api: { version: 1, features: [...] } }`. `handle` is `null` for a member who hasn't picked one. `features` lists what was added to v1 after it shipped (`error_codes`, `conversion_retry`, `conversion_cancel`, `pin_impact`, `feedback_etag`, `wanted_unlinked`) |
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
| `POST /projects/:id/revisions/:number/retry` | Converts a `failed` revision again, cancelled ones included, from the file as uploaded, with the intent it was uploaded with (`current` or Sync; Sync when that is no longer known). 202 `{ revision: Revision }` with `status: "uploaded"`; poll it as after an upload. Already `uploaded`/`converting` → 200 `{ revision }` and nothing new is queued, so a second press does nothing. `ready` → 409; a cancelled conversion the worker is still stopping → 409 (`Try again in a moment`); the uploaded file gone → 409; a retry counts against the same limits as an upload (see Rate and size) → 429. 409 bodies carry `revision` too |
| `POST /projects/:id/revisions/:number/cancel` | Stops an `uploaded` or `converting` revision's conversion. The revision is kept as `failed` with `failure: { step: "cancelled", message }`, so its number stays taken and it can be retried. 200 `{ revision }`; one already cancelled → 200 as well. `ready`, or `failed` on its own → 409 `{ error, revision }`. The worker checks the revision before it starts and every 1.5 s while the converter runs: a cancelled conversion stops the converter, stores no package and never becomes current |
| `GET /projects/:id/revisions/:number/source` | The uploaded original file as stored (`application/octet-stream`), with `Content-Disposition: attachment; filename="<sourceFileName>"`. This is what "Download & open" uses; the converted viewer package can't rebuild a Litor project |

## Feedback

| Route | Does |
|---|---|
| `GET /projects/:id/feedback[?revision=N]` | As before. Each row also has `comment_id` and `status`, and each reply has `id`. The answer has an `ETag` (and `Cache-Control: private, no-cache`); sent back as `If-None-Match`, an unchanged list is 304 with no body. A client that sends no `If-None-Match` gets 200 as always |
| `POST /projects/:id/feedback/:commentId/replies` `{ body }` | Reply as the token's user. Same rules and notification as a reply on the web: the body is trimmed, 1–4,000 characters (400 otherwise); the pin's author gets a `reply` notification (and the target's owner, if that isn't the token's user). 201 `{ reply: { id, author, body, created_at } }` |
| `PATCH /projects/:id/feedback/:commentId` `{ status?: "open"|"resolved", partId?: string, localPoint?: [x,y,z], localNormal?: [x,y,z]|null }` | `status` resolves or reopens: sets `resolvedBy`/`resolvedAt` (reopen clears them) and, like the web, sends the pin's author a `resolved` notification. `partId` (a Litor PartInstanceId as a decimal string) re-attaches a `needs_review` pin to that part on the pin's revision: `status → open`, the anchor becomes a `part` anchor (a connection's other part is dropped) and the rebase note is kept. `localPoint`/`localNormal` (in that part's coordinates, mm) replace the stored point; without them the point is kept, and a pin that had no part must send `localPoint`. A pin that isn't `needs_review`, or a revision that isn't converted → 409; a part that isn't in that revision → 400. Both fields together re-attach first, then set the status. Returns the updated row itself, in the shape GET uses |

### Pin impact before Publish

`POST /projects/:id/pin-impact` with `{ revision: N }` or `{ parts: [{ id, part, color, transform }] }` (one of the two). Nothing changes; it says what Publish would do to the open pins (`open` and `needs_review`, comments not deleted) on the project's current revision:

- `{ revision }`: making revision N current, as `PATCH /projects/:id` with `publish` (and the Studio's Make current) does it, from N's `revision.json` and `parts.json`.
- `{ parts }`: Litor's model as it is on this machine, not uploaded yet — what Sync then Publish would do. `id` is the PartInstanceId as a decimal string, `part` the LDraw part number (`.dat` and case don't matter), `color` the LDraw colour code, `transform` 16 numbers: column-major 4x4, model space, mm, as in `parts.json`. It is compared with the latest converted revision, as litor-pack will when it converts the upload (same tolerances: 0.01 mm, 1e-4 rotation). Up to 50,000 parts, body up to 16 MB; the first bad part → 400 `Part N: …`.

200 `{ impact: { from, to, ready, total, stay, move, orphaned, pins: [{ comment_id, number, part, reason, outcome, body, author }] } }`. `from` is the current revision (`null` when there is none: no pin moves, `pins` is empty); `to` is N, or `null` for `parts`. `outcome`: `stay` (the part is unchanged: the pin goes along as it is), `move` (the part moved, changed colour or became another part: the pin goes along and becomes `needs_review`), `orphaned` (the part is not in the new model: the pin becomes `needs_review` with nothing to sit on until it is re-attached). `reason` is the `rebase.reason` the pin would get (`carried`, `moved`, `recolored`, `replaced`, `removed`). `body` is the comment's first 140 characters. `ready: false` when N has not finished converting: then `pins` is empty and only `total` is known. N not in the project → 404. Pins on older revisions and on posts stay where they are and are not listed.

`:commentId` must be a root comment (not a reply, not deleted) with a pin on a revision of this project; anything else → 404.
A comment is never deleted or auto-resolved through this API.
The web's reply and resolve paths have no block or rate-limit checks today, so neither does this API; both call the same functions (`apps/api/src/lib/feedback.ts`), so a rule added there applies to both.

## Media

| Route | Does |
|---|---|
| `POST /projects/:id/media` multipart | `files` (1–12 images, up to 20 MB each), `to: "gallery"|"cover"|"post_draft"`. Images are checked by their bytes as in the Studio: PNG, JPEG, WebP or GIF; width and height are read from the file. Every file is checked first, and if one fails nothing is stored (400, or 413 when too large). `gallery` appends them to the project's photos in the order sent; like the Studio, the first becomes the cover if the project has none. `cover` takes the first file as the cover and also adds them all to the gallery. `post_draft` makes a draft post (`visibility: draft`, `kind: progress`, empty body) on the project with these photos in order; they don't go into the gallery. 201 `{ media: [{ id, url }], post?: { id, url } }`, where `post.url` is the Studio page that edits the draft |
| `PUT /projects/:id/instructions` multipart | `file` (PDF, checked by its `%PDF-` header, up to 50 MB — the Studio's limit), optional `revision` (a version number; default the current version, or none for a project without a model). Sets that version's instructions PDF, replacing the version's earlier one, the same way the Studio does: one PDF per model version (`instruction_pdfs`, see `docs/instructions-versions.md`), and the project's `kind` is left as it is. An unknown `revision` → 404. A non-PDF → 400, too large → 413. 200 `{ instructions: { id, url, bytes } }` |

## Parts

| Route | Does |
|---|---|
| `POST /projects/:id/wanted` `{ name?, revision?, lines: [{ part, color, qty }] }` | Makes a Wanted list from Litor's parts list. `part` is the LDraw part number without `.dat` (a trailing `.dat` is dropped, case is folded to lower); `color` is the LDraw colour code, a whole number from 0; `qty` is a whole number from 1 to 100,000. 1–5,000 lines; the first bad line → 400 `Line N: …` and nothing is made. Lines with the same part and colour are summed. `revision` (a number) links the list to that revision, 404 if the project has none. `name` defaults to `<title> — parts` (plus ` (vN)`). Parts aren't checked against the catalogue, as with the web's "missing parts" list. 201 `{ wanted: { id, url } }`, `url` = `/library/wanted/<id>`. Litor opens `url` in the browser; inventory, quote and checkout stay on the web |
| `POST /wanted` `{ name?, lines: [{ part, color, qty }] }` | The same list with no project, for a model that is not on LEFA: same lines, same rules and limits, same answer (201 `{ wanted: { id, url } }`). The list is the token's user's and belongs to no project; `name` defaults to `Parts from Litor`. `revision` is refused (400): a revision needs a project |

## Limits and safety
- **Photos and PDFs on a published project wait for Publish.** `POST /projects/:id/media` (gallery, cover) and `PUT /projects/:id/instructions` change the owner's working copy — `coverUrl`, `photoCount` and the Studio show it — but visitors keep seeing the published photos, cover and PDF until the project is published again: `PATCH /projects/:id` with `publish.visibility: "public"`, or **Publish changes** in the Studio. `unpublishedMedia: true` means there is something waiting. On a draft or private project nothing is shown to others anyway, so it's always `false` there.
- **Idempotency-Key** (optional, any write): send `Idempotency-Key: <8–200 of A-Z a-z 0-9 . _ ->` and a retry with the same key gets the first response back (`Idempotent-Replayed: true`) instead of doing it again — e.g. a project created once. Keys are per token and kept 24 h. The same key on a different request (method, path, body size or type) → 422; while the first request is still running → 409. Failures (5xx, 401, 429) aren't kept, so they can be retried.
- **PKCE** for browser sign-in (required): add `code_challenge=<base64url(sha256(verifier))>&code_challenge_method=S256` to `/connect/litor`, then send `{ code, code_verifier }` to `POST /connect/exchange`; the code only exchanges with the matching verifier. Without a challenge, or with `plain`, the page asks the person to update Litor and makes no code. Litor sends it since LEFA-org/litor#1.
- **Rights:** publishing through `PATCH /projects/:id` (`publish.visibility: "public"`) also records that the maker confirmed they made the work or may share it (`projects.rights`, `via: litor`) — the same confirmation the web's Publish dialog asks for. Litor's Publish dialog should say so.
- **Tokens** stop working after 180 days without use (each use restarts the count) → 401; connect again.
- **Rate and size:** 120 writes a minute per token (429; `POST …/pin-impact` counts as one), bodies over the route's limit get 413 before they're read (revisions 70 MB, media 250 MB, instructions 55 MB, pin impact 16 MB, others 1 MB), at most 5 revisions waiting to convert and 30 uploads or retries an hour per person, and new ones wait while LEFA’s conversion queue is full (429).
- Tokens are hashed at rest (as now). `DELETE /token` removes the row.
- Uploads keep the existing size limits. File names are cleaned as in the revisions route.
- Every write checks ownership, as reads do.
- **Older servers:** the retry, cancel, pin-impact and project-less Wanted routes are newer than the rest. A LEFA without them answers 404 with no `error` sentence (or 405); Litor then hides the action (cancel), falls back to what it did before (retry uploads again, Publish shows no pin summary, Get parts asks for a linked project), and asks for feedback in full without `If-None-Match`.

## Errors
Every error answer has a `code` that never changes meaning, next to the sentence (which may be reworded or translated). Litor decides what to do from the code and shows the sentence.

| code | status | meaning |
|---|---|---|
| `invalid_request` | 400 | The request body or a field is wrong; the sentence says which |
| `unauthorized` | 401 | No token, or a revoked or expired one: connect again |
| `forbidden` | 403 | Not allowed (resolving a pin you may not resolve, or any write with a read-only token) |
| `not_found` | 404 | No such project, revision or comment, or not yours. A 404 **without** a JSON body means the route doesn't exist on this server (an older LEFA) |
| `base_conflict` | 409 | Upload with a stale `base`: `conflict.latest` is the newer revision. Nothing was stored |
| `not_ready` | 409 | The revision isn't converted yet (publish, re-attach) |
| `already_converted` | 409 | Retry or cancel of a converted revision; `revision` is attached |
| `not_converting` | 409 | Cancel of a revision that failed on its own |
| `still_stopping` | 409 | Retry while a cancelled conversion is still stopping: try again in a moment |
| `source_missing` | 409 | Retry, but the uploaded file is gone: upload again |
| `gallery_full` | 409 | The project's gallery has no room for these photos |
| `pin_not_in_review` | 409 | Re-attach of a pin that isn't `needs_review` |
| `idempotency_in_progress` | 409 | The first request with this `Idempotency-Key` is still running |
| `idempotency_mismatch` | 422 | This `Idempotency-Key` was used for a different request |
| `too_large` | 413 | Over the route's size limit |
| `rate_limited` | 429 | Too many writes, uploads or waiting conversions |
| `internal` | 500 | Something went wrong on LEFA's side; safe to retry later |

New codes may be added; a client treats one it doesn't know by its status.

## Refused Syncs (web only)
When `POST /projects/:id/revisions` is refused, LEFA keeps the last refusal so the web can show it afterwards (D3 PT05). Litor needs nothing new: the answers above are byte-for-byte what they were, and nothing here is served under `/api/litor/v1`.

- **What is kept:** `{ at, base, latest, reason, device }` in `refused_syncs`. `device` is the name of the API token that sent the request, as already stored in Settings › Connections ("Litor on <device>" from the browser sign-in, or the name the creator typed for a personal token). Nothing new is asked of Litor, and no IP address or user agent is stored.
- **`base_conflict` (409), per work.** It is only possible on a work that belongs to the token's account, so the record is attached to that work: `base` is what Litor sent, `latest` is the newest version number at that moment. There is one per work; a later refusal replaces it. The editor's Parts tab shows it as "Someone was ahead", to the owner only, and only if the owner's account sent it.
- **`not_found` (404), per account, never per work.** The id Litor sent isn't the caller's. It may be another account's work, or no work at all, and the 404 is the same either way. If the refusal were attached to that work, its real owner would learn that someone tried to sync to it (and from which device), and storing its id would give the caller something that only exists when the work does. So a `not_found` is kept on the sender's own account, without the work id, `base` or `latest`: just `{ at, reason, device }`, one per account, replaced by the next. Settings › Connections shows it as "Not your project", next to the tokens, so it says which device is out of step. It doesn't name the work or its owner. The PT05 frame's "It's linked to @brickdan on Lefa" is deliberately not built, because that would tell the caller who owns the id. The record is written in the same way and at the same point whether the work exists or not.
- **Cleared:** a `base_conflict` disappears when a later upload to that work is accepted (202, Sync or Publish), or when the creator dismisses it. A `not_found` disappears when the creator dismisses it or the next one replaces it. Records older than **30 days** are hidden and the worker sweep deletes them. Deleting the work or the account deletes its records.
- **Never in the way of the answer.** The record is written after the answer is decided and isn't awaited. If writing it fails, the failure is logged and the answer is unchanged. A refusal that arrives after a newer version has already been accepted isn't written, because the record would already be out of date. A retry with the same `Idempotency-Key` gets the stored first answer and never reaches the route, so it can't add a record or move its time.
- **Who can read it:** owner-only loaders (Studio work editor, Settings › Connections) and two owner-only dismiss actions. No public page, export or Litor route reads it.

## Versions and the contract
- **v1 only grows.** New routes, fields and error codes are added; nothing is removed or changes meaning. That would be `/api/litor/v2`, served next to v1. `GET /me` → `api.features` lists what was added since v1 shipped.
- **OpenAPI:** `docs/litor-openapi.json` (written from `apps/api/src/routes/litor/openapi.ts`) describes every route, status and response shape. Response objects are closed: a field the document doesn't list is a contract change.
- **Contract test:** `apps/api/test/litor-contract.int.test.ts` calls every route on the real server, checks each answer against the OpenAPI document, and keeps it in `contracts/litor/*.json` (ids and times made stable). A changed answer fails CI until the snapshots are rewritten (`UPDATE_CONTRACT=1`). The `litor-contract` CI job then has Litor's real client read every snapshot (`crates/litor_lefa/tests/contract.rs` in LEFA-org/litor), so a server change Litor can't read can't be merged.
- **Part ids** are u64 decimal strings end to end; LEFA stores them as two's-complement `bigint` and reads them back whole (`u64_text`).

## Wishlist (not built — needs Litor)

Things the web already has a place for but can't do until Litor does its part. Nothing here is served yet; v1 is unchanged.

- **Open a Lefa work in Litor ("Fix in Litor" · "Open in Litor").** The Studio's Parts tab (D3 PT01 · PT02 · PT05) shows these buttons disabled with the tooltip "Coming with Litor". The contract they need:
  - Litor registers a URL scheme and the web links to `litor://lefa/open?project=<Lefa project uuid>&revision=<number>` with optional `&part=<LDraw part number, lower case, no .dat>&color=<LDraw colour code>`.
  - Litor finds its local project linked to that Lefa project id (it stores the id after `POST /projects` or a Sync). If none is linked on that computer, it offers to download the version's source with `GET /projects/:id/revisions/:number/source` and link it.
  - With `part` and `color`, Litor selects every instance of that part in that colour, so the creator can fix the model line that the Parts tab flagged (an unknown colour, a renamed part).
  - A wrong account (the project belongs to another Lefa user than the signed-in token) → Litor says so and doesn't open it; the web learns nothing back.
  - The web needs to know the scheme is there before it enables the buttons: `GET /me` → `api.features` can't tell (that describes the server), so `POST /connect/exchange` would take a new optional field, e.g. `client: { features: ["open_from_web"] }`, kept on the token, and the web shows the buttons to creators whose connected Litor says so.
- ~~**"Someone was ahead" and "Not your project" on the web (PT05).**~~ Built without a Litor change. See "Refused Syncs (web only)" above. `not_found` is kept per account rather than per work.
- **Part checks in Litor.** The creator's BrickLink choices per part line (`part_overrides`, keyed by LDraw part number + LDraw colour, kept across versions) could be read by Litor so its own parts list and Wanted export match the web: `GET /projects/:id/part-checks` → `{ checks: [{ part, color, item, bl_color, decided_at }] }`. Not exposed yet.

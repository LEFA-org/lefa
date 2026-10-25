# Backend on NestJS — structure and conventions

The backend runs on **NestJS with the Fastify adapter** (`@nestjs/platform-fastify`). Data access is unchanged: raw SQL through `pg` with PostgreSQL RLS. `Db.asActor` runs as `lefa_app` with the caller's identity, and `Db.asService` is the owner path. No ORM, because an ORM would bypass the RLS/trigger model the domain rules rely on.

## Layout
```
src/
  main.ts                 server entry (listen + hourly sweep)
  app.ts                  buildApp(config, overrides) → NestFastifyApplication (used by main, seed, tests)
  app.module.ts           AppModule.forContext(ctx): CoreModule + domain modules + /healthz
  core/                   cross-cutting: providers, guards, pipe, filter, throttler
    context.ts            AppContext, injection tokens (CONFIG, OBJECT_STORE, LDRAW, APP_CONTEXT), assertUser/assertRole/isStaff
    auth.ts               AuthContextGuard (global), @Authenticated(), @Roles(), @CurrentActor(), @Integration(), @AllowIntegration()
    throttle.ts           @RateLimit(limit, ttlMs) + per-user throttler guard (global)
    zod.pipe.ts           ZodPipe, parse()
    exception.filter.ts   every error → { error: { code, message, details } }
  modules/<domain>/       <domain>.module.ts, <domain>.controller.ts, <domain>.service.ts, <domain>.schemas.ts
  builds/ parts/ commerce/ files/ ldraw/ auth/ shared/   framework-free domain libraries (functions taking Tx / AppContext)
```

## Request pipeline
1. Fastify parses the body. JSON everywhere; raw `Buffer` only for upload content types (`app.ts`).
2. Global guards, in order:
   - **AuthContextGuard** sets `req.actor`. It accepts a Litor bearer token, which only works on handlers marked `@AllowIntegration()`, or the session cookie. Otherwise the caller is a guest. Cookie mutations from a foreign Origin are rejected (403).
   - **UserThrottlerGuard** applies `@RateLimit(n)` per signed-in user (otherwise per IP). Routes without the decorator are not limited.
3. Route guards: `@Authenticated()` returns 401 for guests. `@Roles('creator')` returns 401 for guests and 403 without the role.
4. Pipes: `@Body(new ZodPipe(Schema))`, `@Param(new ZodPipe(IdParam))`, `@Query(new ZodPipe(Q))`.
5. Handler: controller → service.
6. `ApiExceptionFilter` maps errors: `HttpError`, Postgres errors (`fromPgError`), and Nest `HttpException` (404). Fastify-level errors reach it too: invalid JSON (400), oversized bodies (413) and form bodies (415). Form bodies are rejected because of `bodyParser: false`. Throttling throws our own `HttpError(429)`.

## Conventions
- **Controller = HTTP, service = domain.** Controllers declare the route, guards, pipes, status, headers and cookies, then call one service method. Services take `(actor, input…)` and own the SQL and transactions. Response shapes stay byte-for-byte as before; the HTTP tests are the contract.
- **Scripts run as `node --import tsx/esm …`, not `tsx …`.** `@nestjs/core` 12 is ESM-only while `@nestjs/throttler` is CommonJS. tsx's CommonJS hook loads a second copy of `@nestjs/core`, and DI then fails with "can't resolve Reflector". With only the ESM loader, Node's native `require(esm)` shares the one copy, as vitest does.
- **DI uses explicit `@Inject(...)` on every constructor parameter.** `tsx`, vitest and esbuild do not emit `design:paramtypes`, so type-based injection would silently get `undefined`. Use class tokens for `Db`, `UrlSigner` and services, and symbol tokens for `CONFIG`, `OBJECT_STORE`, `LDRAW` and `APP_CONTEXT`.
- **Status codes are explicit.** Nest defaults POST to 201 and Fastify used 200. Every `@Post`, `@Put`, `@Patch` and `@Delete` gets `@HttpCode(...)` matching the old behaviour: `reply.status(201)` became `@HttpCode(201)`, and no status became `@HttpCode(200)`. For a status decided at runtime, use `@Res({ passthrough: true }) reply` and call `reply.status(…)`.
- **Check order is preserved.** Guards run before pipes, and pipes run before the handler body. If a handler used to call `requireUser` before parsing input, use `@Authenticated()` with a ZodPipe. If it parsed or did other work first, call `parse()` and `assertUser()` inline in that order.
- **Headers, cookies and status** go through `@Res({ passthrough: true })`. Raw streams and files use `@Res() reply` and `reply.send(...)`. Nest then does not send the return value.
- Shared logic between domains lives in the framework-free libraries (`builds/access.ts`, `shared/*.ts`, `parts/catalog.ts`) or an exported service. Controllers never import each other.
- **Every `/admin/*` route carries its own `@Roles('moderator', 'admin')`.** No global hook guards that prefix. `platform.test.ts` enumerates every registered `/admin` route and requires a guest to get 401 and a non-staff user 403.
- Throw `HttpError` and its helpers (`notFound()`, `forbidden()`, …) from services. Never return error objects.

## Tests
`test/*.test.ts` drive the real app through `app.inject()`; `buildApp` returns the Nest app. `test/platform.test.ts` covers the cross-cutting behaviour above: headers, exact error shapes, CSRF, throttling, health and admin-route guards.

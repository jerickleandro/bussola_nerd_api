# AGENTS.md — Bússola Nerd API

Backend for a Brazilian pop-culture portal: news/articles, podcast episodes, reviews, movie releases and an events schedule. News is also scraped from RSS feeds, translated to pt-BR by an LLM, and published automatically.

Stack: **NestJS 11 · MongoDB (Mongoose 9) · TypeScript 5 · Jest 30**. User-facing text and code comments are in Portuguese (pt-BR); identifiers are in English.

## Commands

```bash
npm install
docker compose up -d                             # MongoDB on :27017 (root / password)
docker compose --profile app up -d --build       # MongoDB + API from the production image
cp .env.example .env                             # then fill in the values

npm run start:dev    # dev server with watch (http://localhost:3000/api/v1)
npm run build        # nest build -> dist/
npm run lint         # ESLint with --fix (it rewrites files)
npm run format       # Prettier (singleQuote, trailingComma: all)
npm run test         # unit + integration specs (jest rootDir: src)
npx jest src/modules/contents/contents.integration.spec.ts   # one file
npx tsc --noEmit -p tsconfig.json                            # type-check only
npm run llm:test     # one real LLM call with a sample article (uses .env; no DB, publishes nothing)
npm run seed         # idempotent: default categories + first ADMIN (asks name/email/password in the terminal)
npm run news:claude -- --dry-run   # manual: process pending scraped news with the local Claude Code CLI (see below)
```

## Before you finish a change

1. `npx tsc --noEmit -p tsconfig.json` passes.
2. `npm run test` passes. Add or update a spec when you change behavior.
3. `npm run lint` leaves no errors. Warnings for `no-floating-promises` and `no-unsafe-argument` are tolerated but don't add new ones.
4. If you added an env var, update `src/config/validation.schema.ts`, the matching `src/config/*.config.ts`, `.env.example`, `deploy/.env.production.example` and the deploy wiring (`ci-cd.yml` + `deploy/render-env.sh`) together.
5. If you added or changed an endpoint, update the Postman collection in `postman/`.

## Architecture

- **Entrypoint** `src/main.ts`: global prefix `api/v1` (`API_PREFIX`), CORS open (`origin: true`, credentials), global `ValidationPipe` with `whitelist`, `transform` and **`forbidNonWhitelisted`**. Unknown body/query fields return 400, so every accepted field needs a decorator in its DTO.
- **Config**: `@nestjs/config` with `registerAs` namespaces `app`, `database`, `jwt`, `spotify`, `releasesApi`, `scrap`, `llm`, `swagger`. Read values with `configService.get('namespace.key')`; never read `process.env` outside `src/config/`.
- **Env validation**: Joi schema in `src/config/validation.schema.ts`. Required: `MONGODB_URI`, `MONGODB_DB`, `JWT_SECRET` (min 32 chars), `RELEASES_API_BASE_URL`, `RELEASES_API_KEY`, `SCRAP_API_KEY`, `LLM_API_KEY`. Everything else has a default. The app does not boot if any required one is missing.
- **Swagger**: `setupSwagger()` in `src/common/swagger/` mounts the UI at `/api/docs` (JSON at `/api/docs-json`, outside the `api/v1` prefix). The `@nestjs/swagger` CLI plugin in `nest-cli.json` (`classValidatorShim`, `introspectComments`) builds DTO schemas from class-validator decorators and TS types, so DTOs need no `@ApiProperty`. Each controller has `@ApiTags`; bearer auth is the global security requirement, and the integration controller adds `@ApiSecurity('x-api-key')`. In production it is mounted only when `SWAGGER_USER` and `SWAGGER_PASSWORD` are set, behind HTTP Basic (`basic-auth.middleware.ts`). Add `@ApiTags('<module>')` to new controllers. `@nestjs/swagger` stays on 11.x while the project is on Nest 11; `SCARF_ANALYTICS=false` disables its telemetry dependency in Docker and CI.
- **TypeScript**: `module: "nodenext"`. `nest build` and `ts-jest` handle it; raw `tsc`/`ts-node` invocations may hit ESM interop issues. Use `import type` for interfaces injected via tokens (required by `isolatedModules` + decorators).

### Modules (`src/modules/`)

| Module | Routes (`/api/v1/...`) | Notes |
|---|---|---|
| `auth` | `POST /auth/login`, `GET /auth/me` | JWT (passport-jwt). Payload: `sub`, `email`, `role` |
| `users` | `/users` CRUD | ADMIN only. Soft delete (`active: false`). bcrypt, 10 rounds |
| `categories` | `/categories` CRUD | Soft delete (`isActive: false`). Slugs starting with `podcast-` are excluded from scraping |
| `contents` | `/contents` CRUD | `NEWS` \| `ARTICLE`, `DRAFT` \| `PUBLISHED`. GET/PATCH by **slug**, DELETE by **id**. `?categories=<slug>` filters by category slug. `?order=mixed` (default) interleaves sources within each day, `?order=recent` is plain newest first (see below) |
| `podcasts` | `/podcasts/episodes`, `/podcasts/:id`, `POST /podcasts/create`, `POST /podcasts/trigger` | `trigger` imports episodes from the Anchor RSS feed (`PODCAST_FEED_URL`); dedup by `spotifyId` (= RSS guid) |
| `reviews` | `/reviews`, `/reviews/reviewer?reviewer=<id>` | Types `FILME`, `SERIE`, `GAME`, `LIVRO`. Validates that every user in `scores`/`reviewer` exists. Optional `coverImageUrl`: image of the reviewed work. GETs add `userName` to each score, resolved from `users` at read time (`null` if the user no longer exists); it is accepted on writes but never stored. PATCH accepts the full document from GET; `_id`, `createdAt`, `updatedAt` and `__v` are ignored |
| `releases` | `GET /releases?year=&month=`, `POST /releases/sync` | Whole controller is `@Public()`. Live calls to TheMovieDB `/movie/upcoming` (pt-BR, region BR); nothing is stored |
| `schedule` | `/schedule` CRUD | Events `ANIME`, `LIVE`, `EPISODE`, `VIDEO`. GET/PATCH by **slug**, DELETE by **id**. Sorted by `eventDate` asc |
| `scrap` | `POST /scrap/trigger` (ADMIN) | News scraping pipeline, see below |
| `integration` | `POST /internal/import/news` | For an external scraper. `@Public()` + `ApiKeyGuard` (`x-api-key` = `SCRAP_API_KEY`) |
| `health` | `GET /health/status` | Not `@Public()`: currently requires a JWT |

### Per-module layout

```
module/
├── domain/
│   ├── interfaces/*.repository.interface.ts   # interface + injection token (string constant)
│   └── *.service.ts                           # injects the repository via @Inject(TOKEN)
├── infra/
│   ├── schemas/*.schema.ts                    # @Schema classes, always { timestamps: true }
│   └── *.repository.ts                        # implements the interface with @InjectModel()
├── dto/                                       # class-validator DTOs
├── *.controller.ts
└── *.module.ts                                # { provide: TOKEN, useClass: XMongooseRepository }
```

Deviations that already exist (don't copy them into new code): `podcasts` keeps DTOs and an RSS parser under `domain/`; `releases` has no repository; `scrap` and `integration` keep their service at the module root.

### Shared providers (`src/shared/providers/`)

- **LLM** (`llm/`): token `LLM_PROVIDER` resolves to `AiGateway`, which routes to the provider named by `LLM_PROVIDER` env (default `openrouter`). `OpenRouterProvider` calls `/chat/completions` with plain `fetch` (no SDK, no LangChain), works with any OpenAI-compatible endpoint (production uses Gemini via `LLM_API_BASE_URL`), sends `reasoning_effort` when `LLM_REASONING_EFFORT` is set, throws `LlmRateLimitError` on 429, and expects a JSON reply with `translatedTitle`, `translatedText`, `summary`, `categorySlug`, `tags`. To add a provider: implement `LlmProvider` and register it in the `AiGateway` list inside `llm.module.ts`.
- **Releases API** (`releases-api/`): token `RELEASES_API_PROVIDER`, `HttpReleasesApiProvider` (TheMovieDB, bearer token in `RELEASES_API_KEY`).
- **Spotify** (`spotify/`): stub, `fetchEpisodes()` returns `[]` and is not wired into any module. Podcasts come from the RSS feed instead (`PODCAST_FEED_URL`), so `SPOTIFY_*` env vars are optional.

External HTTP calls use the global `fetch`. Wrap upstream failures in `HttpException(..., HttpStatus.BAD_GATEWAY)`.

## Auth & guards

Two global `APP_GUARD`s in `app.module.ts`, in this order:
1. `JwtAuthGuard`: every route requires a valid `Authorization: Bearer <jwt>` by default.
2. `RolesGuard`: enforces `@Roles(...)`. With no `@Roles`, any authenticated user passes.

- `@Public()` (handler or class) skips **both** guards.
- Roles: `ADMIN`, `EDITOR` (`src/common/enums/role.enum.ts`). Read endpoints for content are usually `@Public()`; writes use `@Roles(Role.EDITOR, Role.ADMIN)`; users and scraping use `@Roles(Role.ADMIN)`.
- `req.user` has the shape `{ userId, email, role }` (from `JwtStrategy.validate`).
- Machine-to-machine endpoints: `@Public()` + `@UseGuards(ApiKeyGuard)`.

## Scrap pipeline (`src/modules/scrap/`)

1. **Trigger**: `ScrapScheduler` with `@Cron('0 */12 * * *')` (hardcoded; `SCRAP_CRON` is validated but not used yet), or `POST /scrap/trigger`. The cron only runs when `SCRAP_CRON_ENABLED=true` (default `false`; keep it off locally, on in production).
2. **Portals**: the `portals` list in `src/config/scrap.config.ts` (Den of Geek, IGN Brasil, Slashdot, TechCrunch, ComicBook.com Marvel and DC, SuperHeroHype). The two ComicBook.com feeds share the name `comicbook` so they count as one source in the mixed listing. Only `type: 'rss'` exists (`ParserFactory` → `RssParser`, Cheerio in XML mode, RSS and Atom).
3. **Collect**: every new feed item is saved as a pending `ScrapedArticle`; items whose `guid` or `url` already exist are skipped.
4. **Select**: each run takes up to `SCRAP_MAX_ARTICLES_PER_RUN` (default 9) pending articles, newest first, created in the last 48 h and with fewer than 3 failed `attempts` (constants in `scrap.service.ts`). Calls are spaced by `SCRAP_LLM_DELAY_MS` (default 13000). Defaults fit the Gemini free tier (5 RPM, 20 RPD).
5. **LLM**: translates title and text to pt-BR (text ≤ 1200 chars), summary ≤ 600 chars, picks one category slug from the active categories and 3–5 tags from `tagTopics` in `scrap.config.ts`. A 429 makes the provider throw `LlmRateLimitError`: the run stops and the remaining articles stay pending (no `attempts` increment).
6. **Save**: creates a `Content` with `type: NEWS`, `status: PUBLISHED`, `isCurated: false` (published with no human review), with the body limited to `MAX_TEXT_CHARS` (1200) at the end of a complete sentence (`domain/truncate-at-sentence.ts`), then marks the `ScrapedArticle` as `processed`. Other failures store `error` and increment `attempts`; the article is retried on later runs until the limit.

**Manual run with Claude Code** (`src/scripts/claude-news/`): `npm run news:claude -- [--dry-run] [--limit 5] [--model sonnet] [--yes]` processes the same pending articles with `claude -p` (the CLI logged in on the machine, no API key, no tools, run from the OS temp dir so the repo's CLAUDE.md is not loaded) instead of the configured LLM. It reuses `ScrapService.processPending()` with `ClaudeCliProvider` as `LLM_PROVIDER`, so the prompt (`translation-prompt.ts`, shared with `OpenRouterProvider`) and the saved `Content` are identical to the cron's. It writes to the database in `MONGODB_URI`/`MONGODB_DB` (shell vars override `.env`), prints that target and asks for confirmation unless `--yes`. Claude Code failures (not logged in, plan usage limit) stop the run without spending `attempts`. Check which database `.env` points to before running it: it publishes for real.

To add a portal, append to `portals` in `scrap.config.ts`. To add a new source type, implement `ContentParser` and add a case to `ParserFactory`.

## Environments & deploy

- **Local**: `.env` (from `.env.example`) + `docker-compose.yml` (Mongo; `--profile app` also runs the API image).
- **Production**: Oracle Cloud VM running `deploy/docker-compose.prod.yml` (API + Caddy for HTTPS), MongoDB Atlas. Config lives in the GitHub environment `production` (sensitive values as Secrets, the rest as Variables); on each deploy `deploy/render-env.sh` renders `.env.production` + `.env` (`DOMAIN`) and the workflow copies them to `~/bussola-nerd/`. Reference list: `deploy/.env.production.example`.
- **Image**: multi-stage `Dockerfile` (Node 24 alpine, non-root, `HEALTHCHECK` that accepts any status < 500 since routes need a JWT). Built for `linux/arm64` and `linux/amd64`.
- **CI/CD**: `.github/workflows/ci-cd.yml`. PRs: type-check + tests (lint is informational until the existing errors are fixed). Push to `main`: push image to `ghcr.io/jerickleandro/bussola_nerd_api:sha-<7>` and `:latest`, then SSH into the VM and run `deploy/deploy.sh <tag>`, which waits for the healthcheck and rolls back to `.last-deployed-tag` on failure. SSH secrets: `OCI_HOST`, `OCI_USER`, `OCI_SSH_KEY`, `OCI_KNOWN_HOSTS`. Changing a secret/variable only reaches the VM on the next deploy run.
- **First data**: production starts empty. Run `docker exec -it bussola_api node dist/scripts/seed` on the VM to create the default categories (`src/scripts/seed-categories.ts`) and the first ADMIN; it never changes existing records.
- New env vars must also go into `deploy/.env.production.example`, the `env:` block of the deploy job and the `REQUIRED`/`OPTIONAL` lists in `deploy/render-env.sh`. Setup guide: `deploy/README.md`.

## Code conventions

- Services inject repositories with `@Inject(TOKEN)`, never by class. Tokens are exported string constants (`USERS_REPOSITORY`, `CONTENTS_REPOSITORY`, `SCHEDULE_REPOSITORY`, `LLM_PROVIDER`, ...).
- To use another module's data, import that module and inject its exported service or token. Don't register another module's schema with `MongooseModule.forFeature` again.
- Repository queries: `.lean().exec()`. `create()`: `new this.model(data).save()`. Updates: `findByIdAndUpdate` / `findOneAndUpdate(filter, data, { new: true }).lean().exec()`.
- Pagination: `page` starts at 1, `limit` defaults to 20 and is clamped to 1–50 in the repository. Sort newest first (`createdAt: -1`), except schedule and the default `contents` listing.
- `GET /contents` defaults to `order=mixed` (`infra/mixed-sources.pipeline.ts`): an aggregation that groups by day (`publishedAt` or `createdAt`, America/Sao_Paulo) and source (`originalSourceName`, or `bussola` for own content), numbers items inside each group with `$setWindowFields` (MongoDB 5+) and sorts by day desc, that number, then date. Each page alternates sources without pulling older days up, and `skip`/`limit` stay stable. `aggregate` does not cast types, so filters must already use the stored types (`categoryId` is a string).
- Slugs: normalize NFD, strip accents, lowercase, non-alphanumerics → `-`. On collision append `-${Date.now()}`. (`ContentsService.create` still uses a simpler replace; prefer the normalized version in new code.)
- DTOs: `class-validator` decorators on every field; `@Transform` + `@IsInt` for numeric query params; `PartialType` from `@nestjs/mapped-types` for update DTOs.
- Not found: some handlers return `null` or `{ message }` with status 200. New code should throw `NotFoundException`.
- Logging: `new Logger(ClassName.name)`; no `console.log`.
- Commits follow Conventional Commits (`feat:`, `fix:`, `refactor:`, `style:`), in English.

## Tests

- Specs live next to the source in `src/` as `*.spec.ts`. `contents.integration.spec.ts` is the reference: `@nestjs/testing` + supertest, mocked repository via its token, a `MockAuthGuard` as `APP_GUARD` that honors `@Public()`, and the same `ValidationPipe` options as `main.ts`. Replicate that setup for new controller tests.
- Unit tests mock collaborators through their tokens (`{ provide: TOKEN, useValue: mock }`); they must not touch MongoDB or the network.
- E2E: `test/` + `test/jest-e2e.json` (`*.e2e-spec.ts`). The only e2e test is the Nest boilerplate: it boots the full `AppModule` (needs Mongo and a complete `.env`) and expects `GET /` to return 200 without a token, which the global JWT guard rejects. Don't rely on it.
- Coverage is low: only `contents` (including the mixed-sources pipeline), `reviews` (controller), `ScrapService`, `ScrapScheduler`, `OpenRouterProvider`, the Swagger basic-auth middleware, the env `validationSchema`, the seed categories and `AppController` have specs.

## Gotchas

- `LLM_PROVIDER` must be a name registered in `AiGateway` (only `openrouter`). Gemini runs through that same provider by pointing `LLM_API_BASE_URL` at its OpenAI-compatible endpoint; `LLM_PROVIDER=gemini` makes the app fail to boot.
- There are two identical `User` schemas: `users/infra/schemas/user.schema.ts` is the one in use, `users/schemas/user.schema.ts` is dead code.
- `GET /users` returns `passwordHash`; `validateUser` does not check `active`. Be careful when touching auth.
- Public content endpoints do not filter by `status`, so drafts are visible.
- `PATCH /users/:id` accepts `password` (via `PartialType`) but never hashes or saves it.
- `npm run lint` runs with `--fix` and modifies files. Review the diff afterwards.

## Boundaries

- **Never** commit `.env` or real keys (OpenRouter, TheMovieDB, Spotify, `SCRAP_API_KEY`, `JWT_SECRET`).
- **Ask first** before: changing a Mongoose schema in a way that affects existing documents (renaming/removing fields, new `unique` indexes), changing guard or role behavior, adding a dependency, or editing the LLM prompt in `openrouter.provider.ts` (it controls what gets published automatically).
- **Don't** run `POST /scrap/trigger` or the scrap pipeline against real APIs just to test: it spends LLM credits and publishes content. Mock `LLM_PROVIDER` instead.
- Keep this file current: when you change a command, module, env var or convention described here, update it in the same change.

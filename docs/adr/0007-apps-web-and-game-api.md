---
status: proposed
---

# `apps/web` and the game API: layout, contract, auth, schema and tests

ADR-0001 chose store B100 and its loop (processed → load → advance → apply → commit → retry), and
ADR-0006 put a rules version on every log row and snapshot. Both left the app around them open:
ADR-0005 deferred `apps/web`'s layout to M3, and the spike (`prototype/persistence`, not merged) was
a plain Node server with its own SQL. M3 ("Actions persist end to end") builds the first game API,
so this ADR records how `apps/web` is laid out and which boundaries are enforced, the HTTP contract,
how a request becomes a player and a farm, the database schema and migrations, and how each level is
tested.

## How this was decided

The
[Wayfinder: M3 game API and persistence architecture](https://github.com/sssoto17/sunny-pastures/issues/324)
map, charted with the admin on 16 Nov 2026, split the question into three research tickets and six
decision tickets. Each decision was grilled with the admin, one question per turn, between 16 and 19
Nov, and each resolution comment was written to become one section here:

<!-- prettier-ignore -->
| Section | Ticket | Settled |
| --- | --- | --- |
| [1. Scope](#1-scope-what-m3-delivers) | [M3 scope: which spec criteria the first game API delivers](https://github.com/sssoto17/sunny-pastures/issues/325) | 16 Nov |
| [2. Layout](#2-layout-and-boundaries) | [apps/web module layout and boundaries](https://github.com/sssoto17/sunny-pastures/issues/329) | 17 Nov (Q1–Q6) |
| [3. Contract](#3-the-http-contract) | [Game API contract: routes, shapes, errors and idempotency](https://github.com/sssoto17/sunny-pastures/issues/330) | 17 Nov |
| [4. Auth](#4-auth-from-a-request-to-a-player) | [Auth seam: from a request to a player and a farm](https://github.com/sssoto17/sunny-pastures/issues/332) | 17–18 Nov (Q1–Q4) |
| [5. Schema](#5-schema-and-migrations) | [Schema and migrations for the B100 store](https://github.com/sssoto17/sunny-pastures/issues/331) | 17–18 Nov (Q1–Q11) |
| [6. Tests](#6-test-architecture) | [Test architecture for the game API](https://github.com/sssoto17/sunny-pastures/issues/333) | 18–19 Nov |
| [5. The per-farm rate limit](#the-per-farm-rate-limit-t7-871) (amendment) | [Decide the T7 action rate limit: number and counter](https://github.com/sssoto17/sunny-pastures/issues/340), built in [#871](https://github.com/sssoto17/sunny-pastures/issues/871) | 4 Dec 2026 |
| [4. Account linking](#account-linking-must-20-1229) (amendment) | [Account linking: how a player keeps their farm across browsers (MUST-20)](https://github.com/sssoto17/sunny-pastures/issues/1229) | 18 Dec 2026 |

The research the grills started from:
[Research: Supabase anonymous sign-in verified in Next.js route handlers](https://github.com/sssoto17/sunny-pastures/issues/328)
(`getClaims` verifies locally, `getUser` makes a round trip; the admin role belongs in server-only
data; linking an email keeps the same id, so the player keeps their farm),
[Research: Postgres from Next.js on Vercel, driver, pooling and transactions](https://github.com/sssoto17/sunny-pastures/issues/326)
(Vercel reaches Supabase through Supavisor; a module-scope pool is reused under Fluid compute) and
[Research: what raises postgres.js UNSAFE_TRANSACTION inside sql.begin](https://github.com/sssoto17/sunny-pastures/issues/327)
(an upstream race in postgres.js 3.4.9, fixed by 4.x).

Q numbers restart in each grill, so a section's Q numbers are that ticket's. The contract and the
test architecture were settled as numbered decisions without Q numbers, and their sections follow
the resolution's own order. "Player", "farm", "action", "sequence number", "snapshot" and "rules
version" are used as `GLOSSARY.md` defines them; **Player** was added there for this ADR.

## 1. Scope: what M3 delivers

M3 is **API-only**. It is done when the acceptance and attack tests pass over HTTP against the local
stack; the first page is M4's.

- **In M3:** the B100 core (MUST-11.1–11.3, MUST-11.5, MUST-13.1–13.3, MUST-13.7); real Supabase
  anonymous sign-in, one farm per player keyed on the token's `sub` (MUST-09.4, attack-tested as
  T5); the attack tests T1–T5 and T8 in `tests/acceptance/`; a `rules_version` on every log row and
  snapshot, stamped `1`; `Server-Timing` on every game route (MUST-19.1); a reserved `429` in the
  error shapes.
- **The threat model** is the spec's T1–T10 table in MUST-16 (MUST-16.1). There is no separate
  document.
- **Later:** the display name (MUST-09.5), the unlock-curve metrics table (MUST-19.3) and
  reconciliation telemetry (MUST-19.2) (M4); the
  [Rules-version registry and the rules-version check](https://github.com/sssoto17/sunny-pastures/issues/154)
  (M4, before the first persistent deploy); gifts, the inbox and friends (SHOULD-09, which took
  MUST-08, MUST-11.4, MUST-13.4 and MUST-13.5 to the Shoulds in #1218), the audit route and the
  admin role (MUST-16.2–16.5), the T7 rate limit and the attack tests T6, T7, T9 and T10 (M6); the
  OWASP 2025 mapping check (M8).

**Rejected:** a stub identity for M3 (throwaway work that leaves T5 unproven until M4); a minimal
page that sends an action (the prediction UI is M4's, and a page now would be rebuilt); a separate
threat-model document (the spec's table already is one).

## 2. Layout and boundaries

**Q1. Next.js and the top level.** `next@16.4.6`, pinned exactly, App Router under `src/`:

- `apps/web/src/app/` holds Next's files only (`page.tsx`, `layout.tsx`, `api/**/route.ts`). A
  `route.ts` is a thin adapter (Humble Object): it hands the request to one call into `server/api`
  and returns what comes back. It holds no logic. For the game routes, the mapping lives in
  `apps/web/src/server/api/farmRoutes.ts` (#397, #470): `getFarm` and `postAction` each take the
  `Request` and return the whole `Response`, so each `route.ts` is one call
  (`getApi().getFarm(request)`), and the checks, the call into `game/` and every status and header
  are tested in `server/api` without Next.
- `apps/web/src/server/` holds server-only modules, each an ADR-0005 module (a folder, an
  `index.ts`, a `tests/` folder).
- `apps/web/src/client/` doesn't exist until M4 needs it.

**Q2, Q3. Seven server modules and a composition root.**

<!-- prettier-ignore -->
| Module | Interface (gist) |
| --- | --- |
| `config/` | `readConfig(env)`: typed config; a missing variable is a config error |
| `db/` | `createDb(config)`: the Drizzle client over postgres.js (section 5) |
| `rules/` | `createRules(registry)` → `{ sim, newFarm, replay, rulesVersion }` over ADR-0006's registry, read from the sim's server-only subpath `@sunny-pastures/sim/versions`. `rulesVersion` is the registry's current version, and `sim` and `newFarm` are its. `replay(farmId, snapshot, rows)` reads the snapshot's and each row's version, delegates to the registry's versioned replay (which throws on a refusal, ADR-0001, and on an unknown or decreasing version) and ends with the version upgrade to the current version, unadvanced. M3 had one version and folded `apply` itself; the M4 registry replaced the implementation behind the same interface the routes see (#535) |
| `store/` | the `GameStore` type and `createStore({ db, newFarm, replay, rulesVersion })`: B100. The layout grill wrote `sql`; section 5, Q9 hands the store the Drizzle client instead. `rulesVersion` is `Rules.rulesVersion`, wired in `api/`, so the version stamped on each row is the rules' own (#443) |
| `auth/` | `createAuth(config)` → `{ readPlayer(request), isAdmin(request) }` (section 4) |
| `timing/` | `createTiming(clock?)` → `{ withTiming(phase, fn), renderServerTiming() }`: one recorder per request; phases `load`, `sim`, `commit`, `total`, summed across retries; the header value, or `null` when no phase ran (#394) |
| `http/` | the HTTP contract (section 3), added by #395: `readActionRequest` and `readFarmRequest` (the 415 → 413 → 400 checks and the action guards), `buildErrorResponse` and `buildJsonResponse` (the one error builder and the headers on every response). Builds `Response`s, so it isn't `game/` |
| `game/` | `submitAction(deps, playerId, body)` and `loadFarm(deps, playerId)`: ADR-0001's loop and the 422 re-check. Returns results, never `Response`s |
| `api/` | the composition root: `getApi()` wires rules and the routes, and its memoised `connect` builds config → db → store → auth on the first request that needs them (#470); it exposes what the routes call; `farmRoutes.ts` maps each game route from its `Request` to its `Response` (#397) |

Only `api/` wires modules together, and only a `route.ts` imports `api/`. `game/` sees `GameStore`
and `PlayerId` as types only, so it is tested against a fake store. There is no `inbox/` in M3
(gifts are M6).

**Q4. Enforcement.**

- `import "server-only"` is the first line of every `src/server/*/index.ts`. Next resolves it
  internally, so it is no new dependency, and a client import fails the build.
- Fallow boundary zones in `.fallowrc.jsonc`, run by `ci / boundaries`:

  <!-- prettier-ignore -->
  | From | May import | Type-only |
  | --- | --- | --- |
  | `routes` (`src/app/**/route.ts`) | `api` |  |
  | `pages` (the rest of `src/app/**`) | `sim` |  |
  | `api` | every server module, `sim` |  |
  | `game` | `rules`, `timing`, `sim` | `store`, `auth` |
  | `store` | nothing | `db`, `sim` |
  | `rules` | `sim` |  |
  | `auth` | `config` |  |
  | `db` | nothing | `config` |
  | `config`, `timing` | nothing |  |
  | `http` (#395) | nothing | `sim` |

  `game` → type-only `auth` (for `PlayerId`) was added by the auth grill (section 4, Q4).
  `coverage.requireAllFiles` puts every file under `apps/web/src` in a zone. Section 6 adds a
  test-files-only allowance (`game/**/tests/**` → `store/tests/**`), a second one for the API route
  files' tests (`routeTests` → `routes` and `api`, #397), a third for `api`'s own tests (`apiTests`
  → also `store/tests/**`, #470) and an `acceptance` zone with no allowances. The store gate's one
  file (`store/tests/storeGate.db.test.ts`) is a zone of its own that may also run `rules` and
  `sim`, since it plays the script with the real rules (#383).

- Client code imports only the sim's package entry, which is the current content (ADR-0006, "The
  client"). The registry lives in `server/rules/`, out of the client's reach.
- `CONSTRAINTS.md`'s "Boundaries: server-only" row widens to these zones in the build ticket that
  adds them; there is no new row. The scaffold wrote the layout's zones into it; the auth module's
  ticket adds `game` → type-only `auth`, and the test tickets add their allowances.

**Q5. ADR-0005 in `apps/web`.** Cross-module imports go through `@/server/<module>` (the entry
only); inside a module they are relative and without `.js` (bundler resolution). Import sort groups
are packages, `@sunny-pastures/*`, `@/`, relative. `handleX` stays reserved for component handlers,
so server functions are verb-first (`submitAction`). Route files export Next's `GET` and `POST` (C6
already exempts `src/app/**`). `apps/web/tsconfig.json` extends `tsconfig.base.json` and is in the
root `references`. ADR-0005 is amended to point here.

**Q6. Runtime and lifetime.** Game routes set `export const runtime = "nodejs"` (postgres.js needs
TCP). `getApi()` builds the graph lazily and memoises it per process (Fluid compute reuses it), so
`next build` needs no `DATABASE_URL`. Tests build `deps` themselves and never call `getApi()`.

**Config errors keep the contract (#470's criteria).** `getApi()` itself reads no environment: it
wires the rules and the routes, which need none. The part that reads it (config → db → store → auth)
is `connect`, memoised the same way, and each game handler calls it inside the same `try` as its
response mapping (`respond` in `farmRoutes.ts`). So a deploy with a missing or bad variable answers
each game request with the contract's 500 (`internal`, the fixed message, `Rules-Version`,
`Cache-Control: no-store` and `Server-Timing`), logs the config error to the server's log only, and
connects on the first request after the variable is set, since a build that throws isn't kept.
`health()` calls `connect` too and throws, so a deployment with a missing variable still fails its
health check. Each `route.ts` stays one line, and `next build` still needs no database variables.
Rejected: a second `try` around `getApi()` in each route (logic in the Humble Object, and a second
place that builds an error response), and reading the config eagerly in `getApi()` (its throw
escapes every route as Next's bare 500, with none of the contract's headers, which #387's attack
tests assume on every 500).

**Rejected:**

- **Pages Router:** legacy for new apps; Next 16 documents the App Router's route handlers.
- **A separate API server** (Hono or Fastify, like the spike's plain Node server): a second deploy
  target and toolchain, where Next route handlers keep one app on Vercel.
- **Server actions or tRPC for the game API:** the acceptance tests and Locust need plain HTTP with
  a stable contract.
- **A DI container (tsyringe, inversify) or a service locator:** classes are out of `apps/web`
  (ADR-0005), and a hand-written root is a dozen lines.
- **Module-scope (eager) construction:** `next build` imports route modules and would need a
  database URL.
- **`replay` in the sim:** the client never replays, and M4's version-aware replay spans several
  contents, which the sim can't own. **`replay` inside `game/`:** it mixes the loop with rules
  bookkeeping, and M4 would move it out again.
- **ESLint `no-restricted-imports` or dependency-cruiser for the zones:** Fallow already runs, is
  named in `CONSTRAINTS.md` for these rows, and supports type-only allowances.
- **Installing the `server-only` package:** Next resolves it internally.
- **Creating `client/` and `inbox/` now:** folders appear at the milestone that needs them.

## 3. The HTTP contract

### Routes

<!-- prettier-ignore -->
| Route | Does |
| --- | --- |
| `GET /api/farm` | Reads the caller's own farm. Never writes (MUST-11.5). |
| `POST /api/farm/actions` | Runs one action on the caller's own farm (ADR-0001's loop). |
| `GET /api/audit` | The admin's only (MUST-16.5; #877): 403 for every other caller (section 4, "The admin role"). `?farm=<id>&t=<ms>` rebuilds that farm at server time `t` from its log, checks MUST-14's bounds on it and answers 200 `{ audit: { farm, t, seq, rulesVersion, hash, faults, mismatches } }` ("The audit", below). Never writes. |
| `PUT /api/player` | Sets the caller's own display name, `{ name }` → 200 `{ player: { name } }` (MUST-09.5; #872). The 415 → 413 → 400 checks, then exactly `{ name }`: 1 to 24 characters once trimmed, no control or bidi override character, else 400. No `Idempotency-Key`: setting a name twice is the same as once. |

On the players' routes, no farm id travels in the path, the query or the body: the farm is the
verified token's `sub`. A player has one farm, and the farm's id is the player's id. Another
player's farm can't be named, so T5 holds by construction, and a request that tries (`?farm=`, a
body `farmId`) is refused with 400 and reads or changes nothing. The spec's T5 row is updated to say
so. M6's visit adds its own read-only `GET /api/farms/:id` with a friend check.

**The audit** (MUST-16.2; #878, admin, 22 Dec 2026). It is the one route that names a farm, so the
role is checked before the query is read. The query holds exactly `farm`, a UUID, and `t`, whole ms,
once each; anything else is 400, and so is a `t` after server time (ADR-0001). `faults` lists each
invariant the farm breaks, and is empty for an honest one. The answer holds the farm's hash, never
the farm: no more of a player's data than the check needs. An id no player has reads as a new farm
at `seq` 0. Rejected: the whole farm in the answer, and a POST with a body, which would keep the
farm's id out of request logs but make a read a POST.

`mismatches` lists where the farm's log contradicts its stored answers and snapshots (MUST-16.3,
T10; #879; ADR-0006, section 9). It covers the whole log, whatever `t` is, so no edit hides behind
an early `t`. A farm is flagged when `faults` or `mismatches` holds anything, still with a 200. When
the edit also keeps the farm from being rebuilt at `t`, `seq`, `rulesVersion` and `hash` are null.
Otherwise a farm that can't be rebuilt answers 503, with the reason in the server's log only.
Rejected: the mismatches among the `faults`, which would mix a farm over its limits with an edited
row; and a route of their own, which would take two calls to audit one farm.

There is no create-farm route: a farm with no accepted action loads as `newFarm` at `seq` 0, and its
first action writes its first row.

### Request

- **`Idempotency-Key` header**, a UUID the client makes with `crypto.randomUUID()`, following
  `draft-ietf-httpapi-idempotency-key-header`. A missing or non-UUID key gets 400. A reused key
  returns the first answer unchanged (MUST-13.2, ADR-0001). Unlike the draft, the body isn't
  compared: keys are scoped to one farm, and comparing would need a stored body hash for no gain a
  player sees.
- **Body** `{ action, expectedSeq }`. `expectedSeq` is a non-negative safe integer and only sets
  `answer.rebased`.
- **Hand-written guards**, one per sim action variant, each returning the sim's `Action`. A
  `Record<Action["type"], Parser>` fails the build when the sim adds a variant without a guard. The
  guards check shape only: a known `type`, the right fields and primitive types, safe non-negative
  integers, strings of at most 64 characters, and **no extra keys**. A request that sends a time, a
  result or a quantity is rejected with 400 (MUST-11.1, T1, T2). Meaning (does the crop exist, is
  the plot free) is the sim's, as a 422.
- **Checks before any database call,** in this order: a `Content-Type` other than `application/json`
  → 415; a body over **4 KiB** → 413 (from `Content-Length`, then by capping the bytes read, so a
  chunked body can't get past it); invalid JSON, a bad shape or a bad key → 400. `GET /api/farm`
  refuses any query parameter with 400. Authentication runs before all of them (section 4, Q4).
- **Where they live** (a note the contract grill left on
  [Build tickets for game API persistence from ADR-0007](https://github.com/sssoto17/sunny-pastures/issues/335)):
  `route.ts` stays a thin adapter (section 2, Q1), so the request guards, the error builder and the
  headers live in a server module the routes reach through `server/api`, where they are unit-tested.
  Which module holds them is the build ticket's call. #395 settled it (admin, 21 Nov 2026): a module
  of its own, `http/`, with its own zone that only `api` imports, so `api/` stays the composition
  root and the contract's imports are held by the boundary check.

### Response

Both routes return the same **farm envelope**, so the client has one reconcile path (MUST-12.2,
MUST-12.6):

```ts
type FarmEnvelope = { seq: number; at: number; state: FarmState; rulesVersion: number }; // not advanced past `at`

// GET /api/farm → 200
{
	farm: FarmEnvelope;
	player: PlayerProfile; // { name: string | null }: null until picked on first play (#872)
}

// POST /api/farm/actions → 200
{
	answer: Answer; // ADR-0001: { seq, hash, rebased, retries }, stored with the key, unchanged on a resend
	farm: FarmEnvelope;
} // first commit: the committed state; resend: a fresh load
```

- The stored `Answer` stays exactly as ADR-0001 defines it. The farm sits beside it, never inside
  it, so the idempotency record doesn't grow.
- **Neither route advances the farm to now.** The client runs the same sim and advances it locally,
  reads stay pure, and both routes return the same shape. This replaces the spike's GET, which
  advanced the farm.

### Errors

The body is `{ error: ErrorCode; message: string }`. `ErrorCode` is a closed union, exported for the
M4 client to switch on exhaustively. One builder makes every error, so no stack trace or SQL leaks.

<!-- prettier-ignore -->
| Status | `error` | When | Client |
| --- | --- | --- | --- |
| 400 | `bad_request` | bad JSON, bad shape, extra keys, a bad or missing key, a query on GET, another farm named | don't retry |
| 401 | `unauthorized` | a missing, expired or invalid token | refresh the session, then retry |
| 403 | `forbidden` | anyone but the admin on `GET /api/audit`, a missing or invalid token included (#877) | don't retry |
| 413 | `too_large` | a body over 4 KiB | don't retry |
| 415 | `unsupported_media_type` | not `application/json` | don't retry |
| 422 | `refused` | the sim (or, from M6, the inbox) refused; `message` is the sim's reason word for word, a sentence a player reads (ADR-0003 section 4, MUST-12.3) | undo the prediction, show `message` |
| 429 | `rate_limited` | the farm already has 10 actions in the second up to this one (T7; section 5, "The per-farm rate limit"); nothing is committed | retry with the same key after `Retry-After: 1` |
| 503 | `busy` | still conflicting after 3 retries (MUST-13.3), and, per ADR-0006 (sections 5 and 8), a store error such as an unknown rules version | retry with the same key after `Retry-After: 1` |
| 500 | `internal` | a bug, or a config error on a deploy with a missing variable (#470); a generic message | retry with the same key |

There are no 403 or 404 responses in M3: with no ids in the path, there is nothing to forbid and
nothing to not find. M6's audit route adds the one 403 (#877).

### Headers on every game API response, errors included

- **`Server-Timing`** (MUST-19.1): POST sends `load`, `sim`, `commit` and `total`; GET sends `load`
  and `total`. Across retries each phase is summed (the count is in `answer.retries`). A phase that
  never ran is left out, not sent as 0. The timing Decorator builds it. The timings are public,
  which reveals nothing secret here.
- **`Rules-Version: <n>`** (ADR-0006, "The client"), so a client on old rules that gets a 422
  reloads instead of showing the refusal. The client sends no version: the server checks every
  action under its own rules.
- **`Cache-Control: no-store`.**

Requiring `application/json` means a cross-site form can't post without a CORS preflight, and the
API sends no CORS headers (same origin only). With a bearer token and no cookie (section 4, Q1),
there is no CSRF exposure.

The contract sets the attack-test cases for T1, T2, T3, T5 and T8; section 6 lists them with T4.

**Rejected:**

- **The key in the body**, as in the spike: non-standard, and the key is about delivery, not what
  the request means.
- **A schema library such as Zod or Valibot:** a new dependency and a second definition of `Action`
  to keep in step with the sim. Worth revisiting if M6's gift actions grow the guards a lot.
- **Returning only `Answer` plus `at`:** the client would recompute and compare hashes, and each
  stale `expectedSeq`, action in another tab or bonus-roll difference would cost a second round
  trip.

## 4. Auth: from a request to a player

Carried in: the player id is the farm id is the token's `sub`, with no mapping table, and
`newFarm(farmId)` seeds from that string (MUST-10.3); a farm's first row is written by its first
accepted action, so reads never write (MUST-11.5); M3 has no admin role.

**Q1. Bearer only.** The token travels as `Authorization: Bearer <access token>`. M4's browser
client takes it from its `supabase-js` session, which persists in that browser (MUST-09.2). There is
no cookie and no `@supabase/ssr`. A missing or malformed header → `401 unauthorized`. A cookie path
can be added inside `readPlayer` later, if M4 wants server-rendered pages, with no route change.

**Q2. `getClaims` plus our own claim checks.** `@supabase/supabase-js` (admin-approved, pinned
exactly, no install scripts) verifies the signature locally against the JWKS, which it caches per
process for 10 minutes. The local stack (CLI 2.122.0) signs with ES256, so verification is local
there too. `getClaims` checks only `exp` and the signature, so `readPlayer` also requires:

- `role === "authenticated"` and `aud === "authenticated"`;
- `iss === ${SUPABASE_URL}/auth/v1`;
- `sub` to be a UUID.

Anonymous and Google-linked players are both accepted; `is_anonymous` isn't read. Every failure
gives the same 401, which never says which check failed. **Accepted trade-off:** a token stays valid
until it expires (`jwt_expiry`, 1 h), even after sign-out. M3 has no admin role and no server
sign-out route, and a stale token reaches only its own farm.

**Q3. Test identity: real anonymous sign-ups.** Acceptance tests and Locust sign up against the
local stack (`POST /auth/v1/signup` with the publishable key) and get a fresh player, token and farm
each. Local `supabase/config.toml` turns on `enable_anonymous_sign_ins` and raises
`[auth.rate_limit] anonymous_users` (30 per hour per IP) for the local and CI stacks only. **There
is no test bypass in `readPlayer`.** Below HTTP, `game/` takes a `playerId` argument and needs no
token. T5's token cases are forged tokens: another key, `alg: none`, a wrong `iss`, a wrong `aud`,
an expired token.

**Q4. Interface and order.** `auth/` exports `createAuth(config)` → `{ readPlayer(request) }`, built
once by `getApi()`. `readPlayer` returns `{ ok: true, playerId: PlayerId } | { ok: false }` and
never throws on a bad token. `PlayerId` is a branded string, so only a verified id reaches `game/`
and the store. In each route, auth runs **first**, then the contract's 415 → 413 → 400 checks, then
`game/`. An unauthenticated caller learns nothing about validation, and since `getClaims` makes no
database call, "checks before any query" still holds. Fallow gains `game` → type-only `auth`.

**Rejected:**

- **The `@supabase/ssr` cookie, alone or beside bearer:** the CSRF question, middleware for cookie
  refresh and a second code path, which only server-rendered pages would need.
- **`getUser` on every request:** it sees sign-outs at once, but adds an Auth round trip to every
  request inside the response-time budget that
  [Spec: response-time criteria for M3 from the load matrix](https://github.com/sssoto17/sunny-pastures/issues/33)
  measures.
- **`jose` `jwtVerify` against the JWKS:** explicit `iss`, `aud` and algorithm checks, but a second
  auth dependency beside the supabase-js that M4's client needs anyway. The four claim checks cover
  the gap.
- **Minted test tokens (`supabase gen bearer-jwt`):** those identities don't exist in `auth.users`,
  which the schema references, and the tests would depend on key material.
- **A test-only bypass** (a header or a `NODE_ENV` switch): a backdoor that would have to be proven
  absent in production. Rejected outright.
- **Next middleware for auth:** it runs on every route, can't reach `getApi()`'s graph, and hides
  the check from the route. **A `withPlayer(handler)` wrapper:** an extra layer over a thin adapter,
  for two routes.

### Account linking (MUST-20; #1229)

Amendment, from #1229's decisions (admin, 18 Dec 2026, grilling session), for MUST-20. The facts
come from Supabase's docs for `@supabase/supabase-js` 2.119.2, checked against the `supabase/auth`
source where the docs say nothing. Nothing here changes `server/auth/`: the farm stays keyed on the
token's `sub`, and Q1 (bearer only, no cookie) and Q2 (`getClaims` plus our own claim checks) stand
as they are.

- **Google is the only way to link.** An anonymous player links a Google account to their player
  with `linkIdentity({ provider: 'google' })`, and signs in with Google in another browser with
  `signInWithOAuth`. The `sub` stays the same and `is_anonymous` turns false, so the farm, its log
  and its snapshots are unchanged. Only the openid, email and profile scopes are used, which need no
  Google verification. Both Supabase projects (staging and prod) switch manual linking on
  (`enable_manual_linking = true`), which `linkIdentity` needs.
- **PKCE in the browser.** The browser client sets `flowType: 'pkce'`, so the code verifier never
  leaves the browser that started the flow, and a stolen callback code is no use in another browser
  (T11).
- **Farms are never merged.** One farm per identity: there is no mapping table, and a farm is never
  re-keyed to another `sub`. Linking a Google account that already has a farm fails with
  `identity_already_exists`, and signing in with it in a browser that has its own anonymous farm
  gives that farm up. Either way the player is warned first, with this browser's Level, unless this
  farm has no actions yet. A farm that is given up isn't deleted: its rows stay, unreachable.
- **Sign-out is `scope: 'local'`.** A linked player's "Sign out of this browser" calls
  `signOut({ scope: 'local' })`, so their other browsers stay signed in. It never creates an
  anonymous farm silently. An anonymous player has no sign-out, since it would lose the farm. The Q2
  trade-off holds: an access token lives up to `jwt_expiry` (1 h) after sign-out, and reaches only
  its own farm (T16).
- **An exact redirect allow-list.** Site URL and the redirect allow-list are exact app URLs, with no
  wildcards, and the client sends a fixed `redirectTo` (T14).
- **Setup.** One Google OAuth client (Web) for all environments, its redirect URIs the Auth
  callbacks of staging, prod and the local stack. Local `supabase/config.toml` enables Google
  through `env(...)`, so no secret enters git. CI keeps Google off: its tests use anonymous users,
  forged tokens and an email account linked through Auth (section 6). The Google and Supabase
  settings are the admin's manual work.

**Pattern:** account linking (one user, several identities), with the Authorization Code flow and
PKCE (RFC 7636). The player is still the Auth user, and the Google identity is one more way to prove
it, so identity stays a key, never a mapping.

**Rejected (#1229):**

- **A one-time email code:** the hosted built-in sender delivers only to the org's team addresses,
  at 2 emails an hour, so playtesters would need custom SMTP (a provider, a secret, DNS). Codes also
  have no per-code attempt counter: the only guard is the per-IP verify limit (30 per 5 min).
- **A magic link:** it needs redirect URLs, and a PKCE link fails in a different browser from the
  one that asked for it.
- **A password:** a reset flow, plus a credential-stuffing threat.
- **GitHub:** one callback URL per OAuth app, and playtesters may have no account. **Google and
  GitHub both:** double the setup and checks before the freeze.
- **Merging farms, or letting the player choose which farm to keep:** that means re-keying a farm to
  another `sub`, which breaks the rule of no mapping table, and merging is exactly the farm-raising
  a cheater wants. **Blocking the link outright** when the Google account already has a farm: it
  strands players who really do own both farms.
- **Global sign-out:** it ends every browser's session for a "this browser" intent. **No sign-out
  yet:** the playtest is remote, so a tester on a shared device couldn't sign out.

### The admin role (MUST-16.5; #339, #877)

Amendment, from #339's decision (admin, 4 Dec 2026). M3 had no admin role; the audit route needs
one, and since every player has an Auth user, only the admin may be able to set it.

- **Where it lives:** the user's `app_metadata`, as `{ "role": "admin" }`. Auth copies it into every
  access token it issues. Players can write their own `user_metadata` through Auth's API, so that is
  never read for it.
- **Who sets it:** the admin, with `scripts/grant-admin.sh <user-id>`, which calls the Supabase Auth
  admin API with the project's secret key from `SUPABASE_SECRET_KEY`. It never prints the key. No
  other path sets the role, and the app itself never holds that key.
- **Who checks it:** `auth/` exports `isAdmin(request)` beside `readPlayer`. It makes every check
  `readPlayer` makes (Q2), on the same verified claims, then requires `app_metadata.role` to be
  exactly `"admin"`. The route handler asks it before anything else.
- **403 for every other caller,** one with no valid session included, as MUST-16.5 says. The player
  routes keep their 401: there it tells the client to refresh its session, and no game client calls
  the audit route.
- **No latency sample.** MUST-19.1 measures the players' routes, and `latency_samples` lists its
  routes in a check, so this adds no migration.
- **Accepted trade-off:** a grant or a revocation shows when the token refreshes, up to 1 h.

**Pattern:** claims-based authorisation (role-based, with one role): the role travels in the
verified token, so the check makes no database call.

**Rejected (#339):**

- **An `admins` table:** a migration and a store read per call. It would revoke at once, which a
  project with one admin doesn't need.
- **A custom access-token hook:** a Postgres function plus dashboard and `config.toml` setup, the
  most moving parts.

## 5. Schema and migrations

Drizzle was already part of M3's planned stack, so it isn't recorded here as a choice. Drizzle facts
were checked against the npm registry and the published sources; the items marked _to confirm_ are
acceptance checks in the build tickets.

**Q1. An unexposed schema.** Every game table lives in a Postgres schema `game` (Drizzle
`pgSchema("game")`). It isn't in `[api].schemas` in `supabase/config.toml`, so PostgREST doesn't
expose it. Only the server reaches it, over `DATABASE_URL`.

**Q2, Q2b. Least privilege.**

- `revoke all` on schema `game` and its tables from `anon`, `authenticated` and `public`.
- Row-level security is on for every table with **no policies** (`.enableRLS()`), so even a later
  exposure reads nothing.
- The app connects as a **`game_api` login role** with `usage` on `game` and only `select` and
  `insert` on `actions` and `snapshots`. With no `update` or `delete`, the log is append-only by
  grant, not by convention (ADR-0001, T10).
- **`game_api` has `BYPASSRLS`** (admin, 19 Nov 2026, #372). RLS with no policies refuses every row
  to a role that doesn't bypass it, `game_api` included, so without it the app could read and write
  nothing. The pattern: a least-privilege role limited by its grants, with RLS as deny-all for the
  API roles (`anon`, `authenticated`). Alternative considered: policies `to game_api` on both
  tables, without `BYPASSRLS`. Rejected: they would allow every row, since the app checks the farm
  owner in code (section 4), so they add SQL without adding protection.
- Migrations run as `postgres`, which owns the tables, so `on delete cascade` from `auth.users`
  works.
- The migration creates the role with `LOGIN` and **no password**. `pnpm db:env` generates a random
  password, sets it against the local stack without printing it, and writes `game_api`'s
  `DATABASE_URL` to `.env`; `.env.example` keeps a placeholder, and CI runs the same script after
  `supabase db reset`. On a hosted project the admin sets the password by hand, once per project
  after its first `db push`, with `alter role game_api with password …` in the project's SQL editor
  (a Bitwarden-generated value), and rotates it the same way
  ([Decide how migrations reach hosted Supabase (staging and production)](https://github.com/sssoto17/sunny-pastures/issues/64),
  decision 4; the steps are ADR-0002's Admin checklist, step 16). It never goes through a migration
  or `db push`, because `db push` stores each migration's statements in
  `supabase_migrations.schema_migrations`, where the password would sit in plain text. Staging's was
  set on 26 Nov 2026 (#662).

**Q3. No farms table.** `farm_id` is a `uuid` referencing `auth.users(id)` with `on delete cascade`,
through `authUsers` from `drizzle-orm/supabase`, so drizzle-kit doesn't manage `auth`. A farm with
no actions has no row and loads as `newFarm` at seq 0. M4's display name adds a players table when
it needs one: `game.players` (#872), `player_id` → `auth.users` with `on delete cascade` and
`display_name text` checked to 1–24 characters, the same rule `http/` applies. A profile, not farm
history, so `game_api` may `select`, `insert` and `update` it (never `delete`), and a player with no
row has no name yet. Its `ProfileStore` sits beside `GameStore` in `store/`, as `MetricsStore` does.

**Q4, Q4b. Columns.** Every column is `not null`.

<!-- prettier-ignore -->
| Table | Columns |
| --- | --- |
| `game.actions` | `farm_id uuid` → `auth.users`; `seq bigint check (seq between 1 and 9007199254740991)`; `at bigint check (at between 0 and 9007199254740991)` (server time, ms); `action jsonb`; `idempotency_key uuid`; `answer jsonb`; `rules_version integer check (rules_version > 0)` |
| `game.snapshots` | `farm_id uuid` → `auth.users`; `seq` and `at` with the same checks; `state jsonb`; `rules_version integer check (rules_version > 0)` |

- `seq` and `at` use `bigint({ mode: "number" })`. Drizzle converts with `Number()`, which silently
  loses precision above 2^53, so the check constraints refuse such a value on write. That replaces
  the spike's `checked()` safe-integer guard.
- `jsonb` is safe for the state: `stateHash` hashes canonical JSON (sorted keys), and the state
  holds safe integers only. `.$type<T>()` gives the type without a runtime check.
- `rules_version` has **no default**, so a write that forgets to stamp it fails.
- No `created_at`: `at` is server time.

**Q5. Keys only, no secondary indexes.** `actions`: primary key `(farm_id, seq)` (serves `load`) and
`unique (farm_id, idempotency_key)` (serves `processed` and catches a duplicate on insert).
`snapshots`: primary key `(farm_id, seq, rules_version)`; `load` reads
`order by seq desc, rules_version desc limit 1`, so at the same seq the higher version wins
(ADR-0006 section 5).

**Q6. Gap-free sequence numbers.** The spike's conditional insert
(`insert … select … where expectedSeq = 0 or exists (row at expectedSeq) on conflict do nothing returning`)
is the only guard. There is no `prev_seq` self-reference. MUST-13.1 and T4 test it from outside.

**Q7. Migrations.**

- The tables are TypeScript (`server/store/schema.ts`). `drizzle-kit generate` with
  `migrations.prefix: "supabase"` writes `YYYYMMDDHHMMSS_<name>.sql` to `supabase/migrations`, and
  `supabase db reset` applies the same files locally and in CI: one folder, one applier.
- What drizzle-kit can't express (the role's `LOGIN`, every `GRANT` and `REVOKE`) goes in a
  `drizzle-kit generate --custom` migration.
- **Forward-only:** an applied migration is never edited; a fix is a new migration. This becomes a
  `CONSTRAINTS.md` row.
- CI runs `drizzle-kit check` and a drift check that fails when `drizzle-kit generate` would write a
  new migration (`check` alone validates only drizzle-kit's own snapshot and journal).
- _To confirm:_ `supabase db reset` ignores drizzle-kit's `meta/` folder beside the SQL. If it
  doesn't, drizzle-kit writes to `apps/web/drizzle/` and a script copies only the `.sql` files.
- drizzle-kit stays on 0.x: the 1.0 release candidate writes one folder per migration, which the
  Supabase CLI doesn't read.

**Q8. No seed rows.** Tests set up their own players and farms. An empty `supabase/seed.sql` with a
comment makes `[db.seed]`'s path real.

**Q9. Where the tables live, and what carries over from the spike.**

- The store owns its tables (`server/store/schema.ts`), and `drizzle.config.json` points there
  (JSON, not `.ts`: drizzle-kit reads a default export, which ADR-0005 C6 bans outside `src/app/`;
  admin, 19 Nov 2026, #372).
- `server/db/` builds the Drizzle client over postgres.js. The store receives it as an argument and
  imports only its type, so `store` → type-only `db` holds.
- No DDL at runtime: the spike's `create table if not exists` moves into the migrations.
- Reads (`load`, `processed`, the latest snapshot) use the query builder. The commit runs in
  `db.transaction` (postgres.js `sql.begin`), and its conditional insert stays a raw `sql` template,
  because postgres.js 4.x lets the server infer parameter types.
- Carried over: the spike's queries, with `uuid` ids and `rules_version` on every row and every
  100th-action snapshot. Dropped: the `schema` parameter, the B1/B25 branches and the `inbox`
  option. M6 adds an inbox write inside `commit`'s transaction, with its own migration, so the room
  left for it is the transaction, not a table.
- Base snapshots (ADR-0006 section 3) are never written in M3, which has one version, but reads
  already apply the tie-break.

**Q11. Dependencies** (approved by the admin, 18 Nov; the resolution records no separate Q10):
`drizzle-orm@0.45.4`, `drizzle-kit@0.31.11` (dev) and `postgres@4.1.1`, the 4.x upgrade that fixes
the `UNSAFE_TRANSACTION` race. esbuild's `postinstall` (pulled in by drizzle-kit) stays disallowed.
_To confirm:_ `drizzle-kit generate` runs without it, and Drizzle works on postgres.js 4.x (untested
anywhere); the first store test against the local stack proves it. If it fails, the fallback
(postgres.js 3.4.x plus a workaround for the race) is decided with the admin then.

**Rejected:**

- **Tables in `public`:** PostgREST exposes them, so one misconfigured policy opens the log.
- **Connecting as `postgres`, append-only by review:** then append-only is a convention, not a
  check.
- **A `game.farms` table:** a second write on the first commit, with nothing in it.
- **`json` instead of `jsonb`:** it keeps key order, which the canonical hash doesn't need, and
  gives up querying the state.
- **`bigint({ mode: "bigint" })`:** `BigInt` would spread through `game/` while the sim uses
  numbers.
- **Secondary indexes, or a `prev_seq` self-reference:** extra writes on the measured hot path for
  guarantees the key and the conditional insert already give.
- **Supabase declarative schemas (`supabase db diff`):** a second schema tool beside Drizzle.
  **Drizzle 1.0 rc:** not stable, and its per-folder layout doesn't fit the Supabase CLI.
- **The tables in `db/`, with the zone widened:** it puts the store's tables under the module that
  only builds the connection.
- **The conditional insert in Drizzle's builder:** under postgres.js 4.x's server-side parameter
  typing it needs casts, so the raw template is the safer port.
- **The password in a migration** (a committed secret), **or seed rows** (fake `auth.users` rows,
  and tests coupled to each other).

### The playtest metrics (MUST-19; #966)

Three typed tables beside the game's, in the `game` schema: `latency_samples`,
`reconciliation_reports` and `unlock_events` (admin, grilling of 10 Dec 2026, on #966). They are
telemetry, not farm history, so ADR-0001 doesn't apply: no foreign key into the farm log, no
retention job, and `game_api` may only `insert` (no `select`, so append-only holds without reading
them back). The writes sit behind their own `MetricsStore`, beside `GameStore` in `store/`, never in
a farm's transaction, and `api/` runs them in Next's `after()` once the response is sent (Vercel's
`waitUntil`), so a sample's `total` doesn't include its own write. `METRICS_ENABLED=true` turns the
writes on; the request checks run either way. A failed write goes to the server's log and never
changes a response.

Every request writes a sample, an unauthenticated 401 included, so anonymous traffic can grow
`latency_samples` without bound (admin, 10 Dec 2026: kept for the playtests, since the limiter will
cover both routes). The limiter #871 built is per farm and counts accepted actions only (below), so
it covers neither a 401 nor `GET /api/farm`: this stays open for the admin.

### The per-farm rate limit (T7; #871)

Amendment, from #340's decision (admin, 4 Dec 2026, M6 planning session), built in #871:

- **Number:** 10 actions per farm per second. A fast tapper makes 4–5 a second, so this leaves
  headroom and still stops scripted spam.
- **Home:** server config (`config/`'s `actionsPerSecond`), not content: it is an operational limit,
  not a game rule, so changing it is no rules-version change. `RATE_LIMIT_ACTIONS_PER_SECOND` may
  set another whole number of 1 or more (a load run, say); unset, it is 10.
- **Counter:** Postgres, inside the commit's transaction. Before the conditional insert, the commit
  counts the farm's log rows with an `at` in the second up to the new action's `at`
  (`at - 1000 < row.at`), among the 10 rows up to `expectedSeq`: a row's `at` never falls below its
  predecessor's, so no older row can be in the window, and the count reads at most 10 rows by the
  primary key, with no new index or migration. At 10 the commit writes nothing and returns
  `rateLimited` (a key the farm already used still gets `duplicate`); `game/` doesn't retry it, and
  the route answers 429 `rate_limited` with `Retry-After: 1`, which the client already retries with
  the same key (ADR-0010, section 5).
- **The farm's lock:** the seq guard is the per-farm serialisation (Q6): only one commit writes
  `expectedSeq + 1`, and it counted the rows up to `expectedSeq`. Those rows are all visible to the
  count, because the row at `expectedSeq` is (the commit returns `conflict` first when it isn't) and
  a row is only written after its predecessor. So two racing commits can't both pass on a stale
  count: one of them conflicts, and its retry counts again.
- **What counts:** accepted actions, the rows in the log. A refusal (422), a resend answered from
  its key and a `busy` write no row, so they don't count and aren't limited. #340 said
  "accepted-or-refused"; counting refusals needs a write per refused request outside the farm's log,
  which the counter above doesn't make, so it is a question for the admin on #871's PR.

**Rejected** (#340): an in-memory counter (Vercel instances share no memory); a Vercel Firewall rule
(it limits per IP, not per farm, can't be tested in the local or CI stack, and is dashboard config);
Upstash Redis with `@upstash/ratelimit` (a new dependency, service and secret, which the acceptance
stack would need too). Also considered in #871: a fixed-window counter table (a write on every
action and a second table to keep), and an index on `(farm_id, at)` (the seq range already bounds
the count).

The batch report rides `POST /api/farm/actions` as an optional `report: { predicted, reconciled }`,
checked like the rest of the body (exact keys, 0 to 1000, `reconciled ≤ predicted`). `game/` writes
it, and one `unlock_events` row per Level or facility tier reached, only when it commits an action:
the unlocks come from comparing the farm it loaded with the farm it committed, so replay and loads
never write. The client counts each action the server answers, and a reconciliation when the
server's farm differs from what the sim predicts for that action at the server's time (MUST-12.4),
and sends the counts on its next request until a 200 accepts them. The admin reads all three with
`supabase/snippets/metrics-export.sql`.

**Rejected:** methods on `GameStore` (every fake of the farm's store would carry them); one generic
`events` table with a `jsonb` payload (the export's `percentile_cont` would cast every value);
Vercel's function logs for latency (short retention, a manual export mid-playtest).

## 6. Test architecture

### Levels, and where each runs

<!-- prettier-ignore -->
| Level | Where | Runner | Needs | Counts for coverage | Check |
| --- | --- | --- | --- | --- | --- |
| `unit` | `{apps,packages}/*/src/**/tests/` | root Vitest, project `unit` | nothing | yes | `ci / test` |
| `db` | `*.db.test.ts` in `apps/web/src/server/**/tests/` | root Vitest, project `db` | the local Supabase stack | yes | `ci / test` |
| acceptance and attack | `tests/acceptance/**` (admin-owned) | its own Vitest config | the built app and a stack, over HTTP | no | `ci / acceptance` |
| load and concurrency | `tools/load/` (Python, uv) | Locust on a cloud load VM | `next start` and the local stack | no | none: a milestone run |

### The `db` project

- The root `vitest.config.mts` splits into two **projects**, `unit` and `db`, run together in
  **one** coverage run, so `coverage-gate.mjs` reads one lcov and doesn't change. Store code can
  only be reached with a database, so leaving `db` out of coverage would fail the 80% floor by
  construction.
- `ci / test` starts a stack (`supabase start`, `supabase db reset`, `pnpm db:env`) **only when the
  PR touches `apps/web/src/server/**`, `supabase/**`, `.github/actions/supabase-stack/**` or
  `vitest.config.mts`** (the last two added by the admin, 21 Nov; #439 review: what runs the `db`
  tests is checked on the PR too), or `.github/actions/supabase-cli/**`, the CLI install the stack
  action uses (#51). Otherwise it runs `--project unit --project ui` (`ui`, the component tests in
  jsdom, needs no stack; ADR-0010, #594), and the gate runs `--skip-ratchet`, because untested store
  files would read 0% (as `check:task` already does for partial runs).
- **The ratchet runs in full on `main`** (admin, 19 Nov, an addendum to the test-architecture
  resolution). Every push to `main` always starts the stack and runs every project (`unit`, `ui` and
  `db` since #594) with the full gate, ratchet included. A drop that merges through a PR without the
  stack turns `main` red on that merge, so nothing drifts unseen. PRs that touch
  `apps/web/src/server/**`, `supabase/**`, `.github/actions/supabase-stack/**`,
  `.github/actions/supabase-cli/**` or `vitest.config.mts` (admin, 21 Nov; #439 review) still check
  the ratchet before merging, and the changed-line floors (90%/80%) apply to every PR as before.
- **No conditional skips.** A `db` test without a stack **fails** with "run `pnpm db:start`"; it
  never `skipIf`s, because a runtime skip is a silent pass the floor guard can't see. The only
  switch is the project selection in `ci.yml`, from the changed paths, where a reviewer sees it.
- **Isolation by farm.** Each `db` test makes its own player by inserting an `auth.users` row
  through a test-only admin connection (the local stack's own env, never printed). The store under
  test still connects as `game_api`. Nothing is truncated, files run in parallel, and the stack
  resets once per CI run. Real anonymous sign-ups belong to the auth module's tests and the
  acceptance tests.

### The store gate

`ci / determinism` keeps step 0 (the sim in two processes, no stack). One `db` test in
`server/store/tests/` adds the store half of ADR-0001's gate: it plays the recorded
`determinismScript.json` through `createStore` on the local stack, committing accepted actions and
still offering refused ones. At every snapshot seq, after the 8-hour gap and at the end, `load()`
must strictly deep-equal the in-memory farm (types included), and the final state hash must equal
`determinismScript.hash`. It reads both files and never writes them. If `ci / determinism` is green
and this test is red, the store is at fault, which keeps ADR-0001's "where does the failure lie"
property. (Amended 22 Dec 2026, #878: at the end it also rebuilds the farm with the audit store's
`stateAt` at 10 random times and in the middle of the gap. #879: it then checks that the farm's
answers and snapshots match its log, and the file also holds T10's edits straight in the database.)
The gate is the one store test that runs `rules` and the sim's code, so its file is a Fallow zone of
its own (`storeGate`: the store tests' rule plus `rules` and `sim`), and the store's other tests
keep the sim type-only (#383).

### Action-handler tests: an in-memory store held to a contract

- `createMemoryStore()` in `server/store/tests/memoryStore.ts` implements `GameStore`, with an
  optional script of injected conflicts ("conflict twice, then commit"). `game/`'s retry loop, the
  `busy` path, `rebased`, a resend and the 422 mapping are tested with no database and no timing.
- **One contract suite,** `server/store/tests/contract.ts`, exports `describeGameStore(makeStore)`:
  gap-free seqs, a resent key returns the first answer, a stale `expectedSeq` conflicts, the
  snapshot at 100 is used, and load equals replay. It runs against the fake (`unit`) and against
  B100 (`db`).
- `game/` tests import the fake through one Fallow allowance for **test files only**
  (`game/**/tests/**` → `store/tests/**`), as ADR-0005 section 4 allows for a helper owned by
  another module's `tests/`. Production `game` code still reaches `store` only for types.
- **The route files' tests** (#397; admin, 21 Nov 2026) sit in a test-files-only zone, `routeTests`
  (`src/app/api/**/tests/*.test.ts` → `routes` and `api`). A test under `src/app/**` is otherwise in
  `pages`, which reaches only the sim, so no unit test could import a `route.ts`, and the route
  files' lines, reached only by the acceptance tests, pulled the project coverage ratchet down. The
  tests check `runtime` and that each export hands its request to `getApi()`, which they mock
  (`vi.mock("@/server/api")`, which Fallow reads as an import of `api`). The handlers stay tested in
  `server/api`; the acceptance tests still prove the routes over HTTP. Rejected: excluding the route
  files from coverage (a moved threshold), and relying on the acceptance tests alone (they don't
  count for coverage).
- **`api`'s tests** (#470's criteria) run the game routes on `createMemoryStore`, the same fake that
  `game/`'s tests use and the contract suite holds to B100, instead of a fake store of their own
  (the deleted `api/tests/fakeStore.ts`, which nothing held to the contract). They reach it through
  a test-files-only zone, `apiTests` (`server/api/tests/*.test.ts` → `api`'s own rule, `api` and
  `store/tests/**`). Like `routeTests`, the pattern takes the test files only, so a helper beside
  them stays in `api`, and production `api` still builds B100 through `store`. A test sees which
  store calls a route made through spies on the store's methods, injects a store error by making one
  reject, and scripts conflicts with the store's `conflicts` array, one entry per conflict the case
  needs (four for `busy` after MUST-13.3's three retries), so a retry too many writes and fails the
  test. Deleting the old fake needed an Exceptions row (`test-deleted`, E14), since the floor guard
  counts every file in a `tests/` folder as a test.

### Acceptance tests

- **Who writes them:** a lane drafts them and **pushes as the admin**, on a run the admin starts
  deliberately; the admin reviews and merges. Lanes default to `sunny-factory[bot]`, so this needs a
  lane option, off by default, that keeps the admin's identity. The guarantee is: _the factory can't
  change acceptance tests, and every change to them was started by the admin._ It rests on which
  identity runs, not on the content, and that limit is stated here on purpose.
- **MUST-15.2's detector is the PR author.** A required `guard / acceptance` fails when a
  `[bot]`-authored PR touches `tests/acceptance/**`. The App's token sets the author, so an agent
  can't fake it. The check runs the default branch's copy, as `guard / floor` does. The spec's
  MUST-15.2 is reworded from "an agent branch" to the PR's author.
- **A bot PR may carry the admin's commits** (#1085; ADR-0002, area 2, "Admin-authored pins on a bot
  PR"). It passes when every commit in it that touches the folder has the admin, as GitHub maps the
  commit's author and committer, on both sides, so a rules version's pin no longer needs the admin
  to reopen the bot's PR. The rule is unchanged, only the admin authors a change to the acceptance
  tests, but `guard / acceptance` no longer holds it alone: an unsigned commit can name any email,
  so a lane that writes the admin's passes this check, and the guarantee then rests on the admin's
  sign-off in `guard / code-owned` (the folder is code-owned), as the limit below does.
- **The release PR passes** (#989; ADR-0002, "Release gate", decision 7.2). The bot opens it, base
  `release` and head this repository's `main`, and its range is only PRs that already merged into
  `main`, each judged by this guard on its own PR. Both the event and GitHub's current answer must
  name exactly those two branches; anything else, a cherry-pick PR into `release` included, is
  judged as before. It widens nothing: the accepted limit below already lets a bot's push onto an
  admin-authored PR into `main`, and the release PR only carries what `main` holds.
- **Accepted limit: commits pushed to a PR the admin authored** (admin, 22 Nov 2026, #425). The
  guard reads who opened the PR, not who pushed to it, so a bot or a lane that pushes changes to
  `tests/acceptance/**` onto an admin-authored PR passes `guard / acceptance`. This is accepted, not
  checked. A check on the pushing identity can't tell a lane from the admin while lanes push as the
  admin's account (ADR-0002, area 2; #107). It could tell an App's push today (the reviewer App
  holds `contents: write`, ADR-0002, area 2), but on such a PR that push is covered another way: the
  folder is code-owned, and `guard / code-owned` takes the admin's removal of `review:admin` as the
  sign-off only on the current head, and a push puts the label back (#565; #494's own-review rule
  before it), so any later push needs the admin to read the PR again before it can merge. The
  guarantee above is unchanged: the factory can't _open_ a change to the acceptance tests, and an
  admin-authored PR is the admin's act, every commit on it included. Revisit when lanes push from an
  App (#107): the pushing identity then tells a bot from the admin.
- **Harness:** its own `tests/acceptance/vitest.config.mts`, outside the root projects and with no
  coverage. The target comes from env (`ACCEPTANCE_BASE_URL`, the Supabase URL and publishable key),
  so the same suite can point at a Vercel preview in M4. The app runs as `next build && next start`,
  never `next dev`. Each test signs up its own anonymous player over Auth HTTP. There are **no
  imports from `apps/` or `packages/`** (a Fallow zone `acceptance` with no allowances), and
  expected values are written out literally, so a refactor can't reshape the contract.
  `pnpm test:acceptance` builds, starts, waits on `/api/health`, runs and stops.
- **The database, for what has no route** (22 Dec 2026, #877). The audit's tests need an admin, and
  T10 edits stored rows; neither has a route, by design. For those only, the harness opens
  `ADMIN_DATABASE_URL`, and refuses a host that isn't this machine. Its client is `postgres` as
  `apps/web` resolves it, as the load run's seeder does, so there is no new dependency. Rejected:
  `scripts/grant-admin.sh`, which needs the secret key that `.env` never holds.
- **A linked player, with no Google** (#1250). The harness adds an email and a password to an
  anonymous player through Auth's own `PUT /user`, with that player's token: `is_anonymous` turns
  false and the `sub` stays, as when Google is linked. Rejected: the Auth admin API, which needs the
  secret key.
- **A second Auth for T15** (#1250). Auth counts requests per IP only when it is told which header
  holds the IP, and the Supabase CLI doesn't tell it, so the local stack never answers 429. T15 runs
  the stack's Auth image once more, with the stack's settings and that header, and removes it after.
  Rejected: turning the limit on for the whole stack, where every test comes from one IP.

### Attack tests

Over HTTP in `tests/acceptance/attack/`, one file per threat, admin-owned and drafted the same way.
They are MUST-16.1's evidence for M3. Agent-owned unit tests (the guards, `readPlayer`) still sit
underneath them but don't count as the evidence.

<!-- prettier-ignore -->
| Threat | Attack | Pass |
| --- | --- | --- |
| T1 | plant, then harvest at once with a forged `Date` header; send `at` in the body | 422 not ripe; 400 extra key |
| T2 | send a quantity or a result | 400; the farm is unchanged |
| T3 | resend the same `Idempotency-Key` | the identical answer; `seq` advanced once |
| T4 | 20 concurrent harvests of one ripe plot, each with its own key | exactly one lands; the rest get 422 or 503; `seq` is gap-free |
| T5 | A's token with `?farm=B` or a body `farmId` | 400; B's farm is byte-identical |
| T5 | a player calls the audit route for any farm, also after giving themselves the role in `user_metadata`; so does a caller with no session (#877) | 403, with nothing about a farm |
| T7 | 11 accepted-in-a-row actions on one farm within a second (#871): 5 harvests and 5 replants of ripe wheat, then a 6th harvest | the 11th gets 429 with `Retry-After: 1`; the farm reads as the 10th left it; the same key commits a second later |
| T8 | bad JSON, extra keys, a 5 KiB body, a wrong content type, a chunked oversize body | 400, 413 or 415, never 500, no write |
| T10 | a logged action changed to another the rules accept; a snapshot given 500 coins more (#879) | the admin's audit answers `mismatches`, with `faults` empty; before the edit both are empty |
| T11 | a linked player names another by `playerId`, `farmId`, `sub` or `email`, in the query or the body of every game route (#1250) | 400; both farms are byte-identical |
| T12 | send an `email` to a game route, for a real account and for none; read every route's answers and errors as a linked player (#1250) | 400, the same for both; no body holds an `@` |
| T14 | read `supabase/config.toml`'s redirect settings; ask Auth to return to another site (#1250) | exact URLs with no wildcard; back to the Site URL |
| T15 | one more sign-up, password sign-in or token refresh from one IP than its limit (#1250) | 429; another IP is still answered |
| T16 | refresh after `logout?scope=local`; use the access token still held (#1250) | 4xx; it reaches only its own farm |

T7 came with #871, T10 with #879 and T11 to T16 with #1250; T13 has no test, because it doesn't
apply, and T6 and T9 come with gifting (SHOULD-09, #1218).

### Load and concurrency

One **milestone run on a cloud load VM, never in CI**: shared runners make timings noise, and
Actions minutes are tight.

- **The run happens inside the devcontainer** ([ADR-0009](0009-devcontainer-for-the-load-run.md)):
  `next start`, Locust and the Supabase stack run in `.devcontainer/devcontainer.json` on the load
  VM, started with `pnpm exec devcontainer up`. Postgres runs in a container there, where the spike
  ran it natively; the results record that as a method difference from ADR-0001.

- `tools/load/` is a uv project ported from the spike's (Locust pinned, `exclude-newer` 7 days
  back). It runs against `next start` and the local stack with ADR-0001's method: 50 and 200
  players, the stress run (200 players, no wait, 2 min measured) and the per-phase `Server-Timing`
  split.
- Players sign up anonymously. The API has **no clock header** (one would be a T1 hole), so the
  8-hour returners are seeded by backdating their last action through the admin connection before
  the run.
- **M3's stand-in for MUST-13.5:** the spike's concurrency script with 1,000 harvest-and-harvest
  pairs at one farm, and no lost update (seqs rebuilt from the log). The gift-and-harvest version is
  SHOULD-09.9 (was MUST-13.5), with gifting.
- Results go in `docs/load/m3/`. They feed
  [Spec: response-time criteria for M3 from the load matrix](https://github.com/sssoto17/sunny-pastures/issues/33)
  and close the stress criterion of
  [Check transaction use under load: postgres.js UNSAFE_TRANSACTION in the B100 stress run](https://github.com/sssoto17/sunny-pastures/issues/28).

### `CONSTRAINTS.md` (tightenings only)

- The acceptance row adds "including `tests/acceptance/attack/`: T1–T5 and T8 each have a passing
  attack test (MUST-16.1; the rest in M6)".
- A new row: no `[bot]`-authored PR touches `tests/acceptance/**`, under the required
  `guard / acceptance`.
- The M3 watch: `check:task`'s 90 s is measured once the store tests land. If it's over, the
  pre-approved first lever applies (only related tests run), and anything beyond that goes to the
  admin.

**Rejected:**

- **A separate `ci / integration` job with its own lcov:** a second stack and a merged-lcov gate.
- **A nightly full-gate run instead of every push to `main`:** cheaper, but a drop is found up to a
  day later and is mixed across merges. **The stack on every PR:** no loosening at all, but 1–2 more
  runner minutes on every PR.
- **Store behaviour tested only through acceptance tests:** store code would fail the coverage floor
  by construction.
- **Real Auth sign-ups in `db` tests:** couples store tests to Auth and its rate limit. **Truncating
  between tests:** serial and slower, and it hides concurrency bugs.
- **The store gate inside `determinism-gate.mjs`:** it puts a stack in `ci / determinism` and gives
  a code-owned runner I/O.
- **Per-test stubs, or handler tests on the real store:** stubs with no contract can lie, and real
  conflicts depend on timing.
- **Agent PRs with `review:admin` for acceptance tests:** breaks MUST-15.2. **The admin writes them
  from scratch:** the cost in a deadline week. **Detecting agents by commit trailer or branch:**
  easy to break, and it catches the admin's own commissioned runs.
- **Acceptance tests importing the sim's types and content:** the contract would move with the code.
  **Playwright API testing:** a new dependency, and the browser-test tool's own decision.
- **Attack tests as agent-owned `unit` or `db` tests:** the agent writing the defence would write
  its proof.
- **A Locust smoke on every PR:** noise on shared runners, and it costs minutes. **No load run in
  M3:** the load-matrix criteria and the transaction check would slip.

## Patterns

<!-- prettier-ignore -->
| Pattern | Where | Why | Alternatives considered |
| --- | --- | --- | --- |
| Composition Root, dependency injection by argument | `server/api` (`getApi()`), the `deps` parameter | One place knows the whole graph; tests swap collaborators as values | a DI container, a service locator |
| Lazy initialisation, memoised | `getApi()`, and `connect` for the parts that read the environment (#470) | Built once per process, never at build time; a config error is built inside the request's `try`, so it keeps the contract | eager construction at module scope, reading the config in `getApi()` |
| Humble Object (thin adapter) | `route.ts`, one call into `server/api/farmRoutes.ts` (#470) | Framework code that is hard to test holds no logic; the mapping is tested without Next | Next middleware, a `withPlayer` wrapper, the mapping inside `route.ts` |
| Functional core, imperative shell (ADR-0001) | `game/` with the sim | `game/` returns results; the routes and the store do the I/O | — |
| Facade with a Strategy slot | `rules/` | One interface over content → sim, `newFarm`, `replay`; M4's registry swaps the implementation | `replay` in the sim, `replay` in `game/` |
| Decorator | `timing/` (`createTiming(clock?)` → `{ withTiming(phase, fn), renderServerTiming() }`) | Times a step without editing it | — |
| Layered architecture, enforced | Fallow zones, `server-only` | The direction of dependencies is checked, not reviewed | ESLint `no-restricted-imports`, dependency-cruiser |
| Resource scoped to the caller ("me" resource) | `/api/farm` | Ownership comes from identity, so there is no ownership check to forget (T5) | — |
| Idempotent Receiver | `Idempotency-Key`, `unique (farm_id, idempotency_key)` and the stored `answer` | A retry gets the first answer, stored in the row that claims the seq | the key in the body (the spike) |
| Parse, don't validate | the request guards in `http/` return the sim's `Action`; the branded `PlayerId` | Handlers only see checked values, and a raw string can't stand in for a verified id | a schema library (Zod, Valibot) |
| Table-driven dispatch, checked for exhaustiveness | `http/`'s guards: one per variant, keyed by `Action["type"]`, built from a field table | The build fails when the sim adds a variant without a guard; each guard is one line | a `switch` over `type` (exhaustive too, but each case hand-written), a schema library |
| Factory with a closed message catalogue | `http/`'s `buildErrorResponse` | One function makes every error body and its headers; only the sim's refusal reason is free text, so no stack trace or SQL can reach a body | each route building its own `Response`, Next middleware |
| Envelope | `{ answer, farm }` | The stored answer stays small; the farm is a fresh read | the farm inside the answer, the answer alone |
| Version negotiation by tag (ADR-0006) | `Rules-Version`, `farm.rulesVersion` | The client reloads on a mismatch | — |
| Account linking: one user, several identities (#1229) | `linkIdentity` with Google; the farm keyed on `sub` | Linking keeps the player's id, so the farm stays without a mapping table, and farms are never merged | a mapping table, merging farms, email code, magic link, password, GitHub |
| Authorization Code flow with PKCE (RFC 7636) (#1229) | the browser client's `flowType: 'pkce'` | The code verifier never leaves the browser that started the flow, so a stolen callback code is useless elsewhere (T11) | the implicit flow |
| Bearer token (RFC 6750) | `Authorization` header | Stateless, no CSRF, the same for the browser, tests and Locust | the `@supabase/ssr` cookie |
| Claims-based authorisation (#877) | `isAdmin` reads `app_metadata.role` from the verified token | No database call, and only the secret key can set the claim | an `admins` table, a custom access-token hook (#339) |
| Result type instead of exceptions | `readPlayer` | A bad token is an expected outcome; the route maps it to 401 | — |
| Cache-aside (inside supabase-js) | the JWKS behind `getClaims` | Local verification at near-zero cost per request | `getUser` per request |
| Event Sourcing with Snapshots (ADR-0001, ADR-0006) | `game.actions`, `game.snapshots` | The log is the truth; snapshots are a cache keyed by version | — (ADR-0001) |
| Optimistic Offline Lock | the conditional insert | The row for `expectedSeq + 1` is written once, and only after its predecessor | a `prev_seq` self-reference |
| Rate limiter, sliding-window log (#871) | the commit counts the farm's last 10 log rows within a second of the new one | The action log already is the window's log, and the seq guard serialises the count with the write, so there is no second store to keep in step | an in-memory counter, a Vercel Firewall rule, Upstash Redis (#340); a fixed-window counter table |
| Repository | `store/` owns `schema.ts` behind `GameStore` | SQL stays behind one interface | the tables in `db/` |
| Repository, beside the game's | `MetricsStore` beside `GameStore` in `store/` (#966) | The metrics' SQL stays behind one interface, and the farm's store and its fakes don't grow | methods on `GameStore` |
| Deferred work after the response | `after()` from `next/server`, handed to `createFarmRoutes` as `defer` (#966) | A metrics write adds to neither the response's `total` nor the farm's transaction | writing inside the request, a queue |
| Feature flag (release toggle) | `METRICS_ENABLED`, read in `config/` (#966) | Switched off by an env change and a redeploy, and tested both ways | deploy-target sniffing |
| Least privilege, defence in depth: a least-privilege role limited by grants, RLS as deny-all for the API roles | `game_api` grants (and `BYPASSRLS`), RLS with no policies, an unexposed schema | Append-only is enforced by the database; three layers keep PostgREST out | tables in `public`, connecting as `postgres`, policies `to game_api` (they'd allow every row) |
| Schema as code, generated forward-only migrations | Drizzle → drizzle-kit → `supabase/migrations` | One typed definition, a reviewable SQL history and a drift check between them | Supabase declarative schemas, Drizzle 1.0 rc |
| Test pyramid by I/O boundary | `unit`, `db`, acceptance, load | Each level runs only where its dependency exists | a separate integration job, acceptance-only store tests |
| Contract test | `describeGameStore` over the fake and B100 | The fake can't drift from the store without failing the same suite | per-test stubs |
| Fake object (in-memory repository) | `createMemoryStore`, in `game/`'s and `api/`'s tests (#470) | Retries and conflicts become deterministic, and one fake is held to the contract | handler tests on the real store, a fake per module |
| Data isolation by key | a fresh player per test | Parallel tests share one stack without truncation or rollback | truncating between tests |
| Golden master | the store gate against `determinismScript.hash` | The recorded hash pins the rules; the store must reproduce it | the gate inside `determinism-gate.mjs` |
| Black-box contract test, protected test oracle | `tests/acceptance/**`, `guard / acceptance` | The tests can't move with the code, and the agent that writes the defence doesn't write its proof | agent-owned attack tests, imports from `apps/` |

## Consequences

- **Build work is filed under
  [Game API persistence](https://github.com/sssoto17/sunny-pastures/issues/74).** Each decision
  ticket filed its own build tickets as it resolved, and
  [Build tickets for game API persistence from ADR-0007](https://github.com/sssoto17/sunny-pastures/issues/335)
  files the rest. Every ticket that creates `store/`, `rules/` or `game/` in `apps/web/src/server/`
  is natively blocked by
  [CI: sim boundaries, benchmark budget and mutation score](https://github.com/sssoto17/sunny-pastures/issues/41),
  so the zones run in CI before those layers exist (admin, 17 Nov).
- **ADR-0005 is amended** where `apps/web` extends it: the web layout, import groups, `handleX` and
  the `*.db.test.ts` name point to sections 2 and 6.
- **ADR-0002 is amended:** its `guard / protected-paths` (MUST-15.2) is built as
  `guard / acceptance` and reads the PR's author, not agent trailers (section 6). **ADR-0006 is
  amended** to point to the timetable change below.
- **The spec changes in four rows:** T2 (rejected with 400, not "ignored"), T5 (another farm can't
  be named; a try is a 400), T8 (adds 413 and 415) and MUST-15.2 (the detector is the PR's author,
  not its branch).
- **`CONSTRAINTS.md` gains rows in the build tickets,** each a tightening: forward-only migrations
  (section 5, Q7), `guard / acceptance` and the attack tests in the acceptance row (section 6). The
  "Security-sensitive code" row says its paths become globs once `apps/web/src/server/` exists;
  sections 2 and 3 fix those paths (`auth/`, the request guards, `game/`, the store's commit).
- **Open, for the admin:** no grill placed the types the M4 client needs (`FarmEnvelope`,
  `ErrorCode`). The `pages` zone imports only the sim, so where these types live is M4's decision,
  with the client.
- **ADR-0006's timetable moves.** ADR-0006 expected the registry and the rules-version check before
  the first release in M3; section 1 moves them to M4, before the first persistent deploy. M3 writes
  `rules_version = 1` everywhere and never crosses a version, and `rules/` is the slot the registry
  fills.
- **Accepted trade-off: a token stays valid until it expires** (section 4, Q2), up to an hour after
  sign-out.
- **Accepted trade-off: a PR without the stack skips the coverage ratchet** (section 6). Every push
  to `main` runs the full gate, so a drop turns `main` red on the merge that caused it.
  [Vitest db project and a Supabase stack in ci / test](https://github.com/sssoto17/sunny-pastures/issues/382)
  builds both.
- **Accepted trade-off: the acceptance tests' protection rests on identity.** A lane that pushes as
  the admin is the admin's act; `guard / acceptance` can't tell what such a run wrote. The same
  holds for commits a bot or a lane pushes to a PR the admin authored (section 6, #425).
- **Accepted trade-off: some checks are confirmed only when built** (section 5): `supabase db reset`
  beside drizzle-kit's `meta/`, drizzle-kit without esbuild's `postinstall`, and Drizzle on
  postgres.js 4.x. Each is an acceptance check whose failure goes back to the admin.
- **Accepted trade-off: the farm isn't advanced on reads.** The client advances it locally, which
  the M4 client has to do from the first page.

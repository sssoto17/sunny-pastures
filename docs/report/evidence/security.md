# Evidence: security

Sources read: `docs/requirements/spec.md` (MUST-16), ADR-0007, `CONSTRAINTS.md`,
`.github/workflows/security.yml`, `.github/workflows/ci.yml`, `supabase/migrations/`,
`supabase/config.toml`, `apps/web/src/server/`, `apps/web/src/client/session/index.ts`,
`tests/acceptance/attack/`, GitHub issues and PRs; gathered 21 Dec 2026, refreshed 23 Dec 2026 from
`main` at 16e0c39.

## Threat model T1–T16

Source: `docs/requirements/spec.md:353-370` ("Mapped to the threat model and the OWASP Top 10
(2025)", `docs/requirements/spec.md:346`). MUST-16.1 (`docs/requirements/spec.md:375`): each threat
that applies has a passing attack test; T6 and T9 come with SHOULD-09; T13 has no test (not
applicable); T14's fallback is checked by hand on staging.

<!-- prettier-ignore -->
| ID | Threat (line) | OWASP 2025 | Mitigation and where it lives |
| --- | --- | --- | --- |
| T1 | Forged or skewed client clock (`docs/requirements/spec.md:355`) | A06 | Server time only: `serverTime: () => Date.now()` (`apps/web/src/server/api/index.ts:102`), read once per request (`apps/web/src/server/game/index.ts:90-92`); a body with extra keys such as `at` is refused (`apps/web/src/server/http/actions.ts:27-31`) |
| T2 | Client sends a result or quantity (`docs/requirements/spec.md:356`) | A08 | Exact-key check on the action body (`apps/web/src/server/http/actions.ts:27-31`); the sim computes every outcome |
| T3 | Replayed or duplicated request (`docs/requirements/spec.md:357`) | A08 | Stored answer per idempotency key: `UNIQUE(farm_id, idempotency_key)` (`supabase/migrations/20261119053513_game_tables.sql:12`); resend lookup `findResend` (`apps/web/src/server/game/index.ts:95`) |
| T4 | Concurrent requests racing (`docs/requirements/spec.md:358`) | A06 | `PRIMARY KEY(farm_id, seq)` (`supabase/migrations/20261119053513_game_tables.sql:11`); commit at `expectedSeq`, up to 3 retries (`apps/web/src/server/game/index.ts:74`), then 503 `busy`; transactions pinned to read committed (`apps/web/src/server/store/index.ts:136-140`) |
| T5 | Acting on or reading another farm (`docs/requirements/spec.md:359`) | A01 | Farm id is the verified token's `sub` (ADR-0007, section 4); `readPlayer` runs first in each route (`apps/web/src/server/api/farmRoutes.ts:89`, `apps/web/src/server/api/farmRoutes.ts:108`, `apps/web/src/server/api/farmRoutes.ts:133`); any query on `GET /api/farm` is 400 (`apps/web/src/server/http/index.ts:109-115`); the audit route, the one that names a farm, is the admin's only (`apps/web/src/server/api/farmRoutes.ts:147`) |
| T6 | Claiming another's gift, or one twice (`docs/requirements/spec.md:360`) | A01 | Not built: #874 (milestone Shoulds) |
| T7 | Action spam (`docs/requirements/spec.md:361`) | A06 | Per-farm limit, `RATE_LIMIT_ACTIONS_PER_SECOND` or 10 (`apps/web/src/server/config/index.ts:14-15`, `apps/web/src/server/config/index.ts:47`); counted in the commit over `rateWindowMs = 1000` (`apps/web/src/server/store/index.ts:142-143`, `apps/web/src/server/store/index.ts:521-546`); 429 (`apps/web/src/server/http/index.ts:242`) |
| T8 | Malformed or oversized input (`docs/requirements/spec.md:362`) | A05, A10 | `maxBodyBytes = 4096` (`apps/web/src/server/http/index.ts:168-170`); 415 → 413 → 400 order (`apps/web/src/server/http/index.ts:52`); status map (`apps/web/src/server/http/index.ts:235-245`) |
| T9 | Alt accounts funnelling goods by gifts (`docs/requirements/spec.md:363`) | A06 | Goods-only gifts in the sim (`packages/sim/src/gifts/index.ts:14-15`); daily limit not built: #875 |
| T10 | Editing a log or snapshot row in the DB (`docs/requirements/spec.md:364`) | A08 | Append-only by grant: `GRANT SELECT, INSERT ON game.actions, game.snapshots TO game_api` (`supabase/migrations/20261119053545_game_api_role.sql:17-19`, `supabase/migrations/20261119053545_game_api_role.sql:31`); detection by the audit: `compareLog` replays the log and compares it with every stored answer and snapshot (`packages/sim/src/versions/compareLog.ts:33-59`), called by `auditFarm` (`apps/web/src/server/game/index.ts:175-187`) |
| T11 | Farm takeover through linking (`docs/requirements/spec.md:365`) | A07 | Farm only from the token's `sub`; claim checks `role`, `aud`, `iss`, UUID `sub` (`apps/web/src/server/auth/index.ts:113-126`); PKCE: `flowType: "pkce"` (`apps/web/src/client/session/index.ts:197`) |
| T12 | Finding out which accounts exist (`docs/requirements/spec.md:366`) | A07 | No game route takes an email (`docs/requirements/spec.md:366`); exact-key bodies (`apps/web/src/server/http/actions.ts:27-31`) |
| T13 | Brute-forcing sign-in codes or links (`docs/requirements/spec.md:367`) | A07 | Not applicable: Google sign-in issues no code or link the game checks |
| T14 | Redirect abuse (`docs/requirements/spec.md:368`) | A07 | Exact `site_url` and `additional_redirect_urls` (`supabase/config.toml:160`, `supabase/config.toml:164`, local stack); fixed `redirectTo` (`apps/web/src/client/session/index.ts:104`); hosted settings are the admin's manual step (#1251) |
| T15 | Flooding the Auth endpoints (`docs/requirements/spec.md:369`) | A07 | Supabase per-IP limits: `[auth.rate_limit]` `token_refresh = 150`, `sign_in_sign_ups = 30` per 5 min (`supabase/config.toml:200-212`); `anonymous_users = 10000` raised for local and CI only (`supabase/config.toml:205-208`) |
| T16 | Using a session after sign-out (`docs/requirements/spec.md:370`) | A07 | `signOut({ scope: "local" })` (`apps/web/src/client/session/index.ts:157`); accepted trade-off: access token lives up to `jwt_expiry` (`supabase/config.toml:166`: `3600`) and reaches only its own farm (ADR-0007, section 4, Q2 and "Account linking") |

## Attack-test status

<!-- prettier-ignore -->
| ID | Test (path) | Delivered by | Status |
| --- | --- | --- | --- |
| T1 | `tests/acceptance/attack/t1-forged-clock.test.ts` | #387, PR #511 merged | exists |
| T2 | `tests/acceptance/attack/t2-client-result.test.ts` | #387, PR #511 merged | exists |
| T3 | `tests/acceptance/attack/t3-replay.test.ts` | #387, PR #511 merged | exists |
| T4 | `tests/acceptance/attack/t4-race.test.ts` | #387, PR #511 merged | exists |
| T5 | `tests/acceptance/attack/t5-other-farm.test.ts`; a token Auth never issued: `tests/acceptance/errors.test.ts:20` | #387, PR #511 merged | exists |
| T6 | — | #874 (open, Shoulds) | open |
| T7 | `tests/acceptance/attack/t7-spam.test.ts` | #871, PR #1094 merged | exists |
| T8 | `tests/acceptance/attack/t8-malformed.test.ts` | #387, PR #511 merged | exists |
| T9 | — | #875 (open, Shoulds) | open |
| T10 | `tests/acceptance/attack/t10-edited-rows.test.ts` (a logged action at line 21, a snapshot at line 42) | #879, PR #1464 merged | exists |
| T11 | `tests/acceptance/attack/t11-takeover.test.ts` (naming another player on every game route at line 28, reaching only their own farm at line 54) | #1250, PR #1480 merged | exists |
| T12 | `tests/acceptance/attack/t12-account-emails.test.ts` (a request with an email at line 17, answers without one at line 39) | #1250, PR #1480 merged | exists |
| T14 | `tests/acceptance/attack/t14-redirect.test.ts` (exact URLs, and the fallback to the Site URL) | #1250, PR #1480 merged | exists, local stack |
| T15 | `tests/acceptance/attack/t15-auth-flood.test.ts` (sign-ups, password sign-ins and token refreshes) | #1250, PR #1480 merged | exists, local stack |
| T16 | `tests/acceptance/attack/t16-after-sign-out.test.ts` (refresh refused at line 12, own farm only at line 25, other browser kept at line 43) | #1250, PR #1480 merged | exists |
| T13 | none by design (`docs/requirements/spec.md:375`) | — | not applicable |
| T14 hosted fallback | manual check on staging | #1251 step 4 (open) | open |
| MUST-16.2 audit route | `tests/acceptance/audit.test.ts:26`, `tests/acceptance/audit.test.ts:49`, `tests/acceptance/audit.test.ts:105` | #878: PRs #1440, #1441, #1443, #1464 merged | exists |
| MUST-16.3 log against snapshots | `tests/acceptance/audit.test.ts:72` (an untouched farm across a rules-version upgrade isn't flagged); T10 above | #879: PRs #1459, #1460, #1462, #1464 merged | exists |
| MUST-16.4 edited row flagged | T10 above | #879: PRs #1459, #1460, #1462, #1464 merged | exists |
| MUST-16.5 admin-only, 403 | `tests/acceptance/attack/t5-other-farm.test.ts:64-107` | #877: PRs #1427, #1430, #1464 merged; role decided in #339 (closed completed) | exists |

- The attack tests per threat and their pass conditions: ADR-0007, section 6, "Attack tests"
  (`docs/adr/0007-apps-web-and-game-api.md:818-843`).
- `CONSTRAINTS.md:125`: "T1–T5 and T8 each have a passing attack test (MUST-16.1; the rest in M6);
  T7 has one too, since #871". The row is older than the tests for T10 (#879) and T11 to T16
  (#1250); the table above lists what is on `main`.
- `ci / acceptance` on 16e0c39: 87 tests in 19 files passed
  (`gh api repos/sssoto17/sunny-pastures/actions/jobs/158476819120/logs`, 23 Dec 2026).
- Agent-owned unit tests of the guards and `readPlayer` "don't count as the evidence"
  (`docs/adr/0007-apps-web-and-game-api.md:821-822`).

### What the linking tests (#1250) don't show

- The linked players are made with an email and a password through Auth's `PUT /user`, not with
  Google: `is_anonymous` turns false and the `sub` stays, as when Google is linked
  (`docs/adr/0007-apps-web-and-game-api.md:809-812`). CI has no Google provider
  (`tests/acceptance/attack/t14-redirect.test.ts:8`).
- T15 attacks a second copy of the local stack's Auth, with the same settings plus the header that
  holds the caller's IP: the stack's own Auth never answers 429
  (`tests/acceptance/attack/t15-auth-flood.test.ts:5-8`;
  `docs/adr/0007-apps-web-and-game-api.md:813-816`). It says nothing of the hosted projects' limits.
- T14's fallback is Auth's answer to an email link that isn't valid, which goes through the same
  allow-list. The hosted projects' settings and Google's own redirect are checked by hand, #1251
  (`tests/acceptance/attack/t14-redirect.test.ts:7-10`).
- PKCE, the other half of T11, is the browser client's and isn't in these tests
  (`tests/acceptance/attack/t11-takeover.test.ts:6-9`).

## The audit route (MUST-16.2 to 16.5)

- `GET /api/audit?farm=<id>&t=<ms>` rebuilds a farm at server time `t` from its log, and never
  writes (`docs/adr/0007-apps-web-and-game-api.md:194`,
  `docs/adr/0007-apps-web-and-game-api.md:203`). A `t` after server time is 400
  (`apps/web/src/server/http/index.ts:140`).
- Two checks: `faults`, the invariants the farm breaks (`packages/sim/src/invariants/index.ts:18`),
  and `mismatches`, where the log contradicts its stored answers and snapshots
  (`packages/sim/src/versions/compareLog.ts:33-59`). A farm is flagged when either holds anything.
- `mismatches` finds edits that stay within every limit: the T10 snapshot test adds 500 coins and
  `faults` stays empty (`tests/acceptance/attack/t10-edited-rows.test.ts:42`).
- Only `app_metadata.role` equal to `"admin"` passes, never `user_metadata`, which players can write
  (`apps/web/src/server/auth/index.ts:128-138`; ADR-0007, section 4, "The admin role").
- What it can't see: the newest rows deleted together with any snapshot of them, an answer rewritten
  with everything after it by someone who runs the rules, and a row's idempotency key, `rebased` and
  `retries` (`docs/adr/0006-rules-versions-and-replay.md:268-270`).
- It detects, and doesn't prevent: `game_api` can only `SELECT` and `INSERT`, so an edit needs
  another database role (`supabase/migrations/20261119053545_game_api_role.sql:31`).

## OWASP Top 10 mapping (MUST-16)

- Source: the "OWASP 2025" column of `docs/requirements/spec.md:353-370`.
- Categories used: A01 (T5, T6), A05 (T8), A06 (T1, T4, T7, T9), A07 (T11–T16), A08 (T2, T3, T10),
  A10 (T8).
- Open question 3: "The OWASP 2025 mapping in MUST-16: check it against the published list before
  the report cites it" (`docs/requirements/spec.md:534-535`); planned for M8
  (`docs/adr/0007-apps-web-and-game-api.md:67`).
- Semgrep's `p/owasp-top-ten` "may follow the 2021 list rather than MUST-16's 2025 mapping"
  (`CONSTRAINTS.md:129`).

## Auth (Supabase, ADR-0007)

- Bearer only: `Authorization: Bearer <access token>`, no cookie, no `@supabase/ssr` (ADR-0007,
  section 4, Q1).
- `getClaims` verifies the signature locally against the JWKS; `readPlayer` also requires
  `role === "authenticated"`, `aud === "authenticated"`, `iss === ${SUPABASE_URL}/auth/v1` and a
  UUID `sub` (ADR-0007, section 4, Q2; `apps/web/src/server/auth/index.ts:113-126`). Every failure
  is the same 401.
- No test bypass in `readPlayer`; tests use real anonymous sign-ups (ADR-0007, section 4, Q3).
- Rejected alternatives (ADR-0007, section 4): `@supabase/ssr` cookie, `getUser` on every request,
  `jose` `jwtVerify`, minted test tokens, a test-only bypass, Next middleware, a
  `withPlayer(handler)` wrapper.
- Account linking (MUST-20; #1229): Google only, `linkIdentity`, PKCE, farms never merged, sign-out
  `scope: 'local'`, exact redirect allow-list (ADR-0007, section 4, "Account linking"). Named
  pattern: account linking with the Authorization Code flow and PKCE (RFC 7636). Rejected: email
  code, magic link, password, GitHub, merging farms, global sign-out (same section).
- Local stack: `enable_anonymous_sign_ins = true` (`supabase/config.toml:180`),
  `enable_manual_linking = true` (`supabase/config.toml:183`); Google `enabled = false` with id and
  secret from `env(...)` (`supabase/config.toml:347-350`).

## Database: RLS and grants

<!-- prettier-ignore -->
| Fact | Source |
| --- | --- |
| RLS on `game.actions` and `game.snapshots` | `supabase/migrations/20261119053513_game_tables.sql:18`, `supabase/migrations/20261119053513_game_tables.sql:31` |
| RLS on with no policies; `game_api` has `BYPASSRLS`; the grants limit it | `supabase/migrations/20261119053545_game_api_role.sql:17-21` |
| No password set in the migration ("a committed password is a committed secret") | `supabase/migrations/20261119053545_game_api_role.sql:5-6` |
| `REVOKE ALL` on schema and tables `game` from `PUBLIC, anon, authenticated` | `supabase/migrations/20261119053545_game_api_role.sql:25`, `supabase/migrations/20261119053545_game_api_role.sql:27` |
| `game_api`: `SELECT, INSERT` only on `actions`, `snapshots` | `supabase/migrations/20261119053545_game_api_role.sql:31` |
| Metrics tables: RLS on, `INSERT` only for `game_api` (append-only by grant) | `supabase/migrations/20261210095502_metrics_tables.sql` lines 16, 27, 41, 43-46 |
| `game.players`: RLS on; `SELECT, INSERT, UPDATE` for `game_api` | `supabase/migrations/20261214012923_display_name.sql` lines 10, 16, 20 |

## Security checks in CI and `CONSTRAINTS.md`

<!-- prettier-ignore -->
| Check | Threshold and command | Source |
| --- | --- | --- |
| `guard / secrets` | 0 findings; `gitleaks git --redact --no-banner` v8.30.1 over the PR's range | `CONSTRAINTS.md:127`; `.github/workflows/security.yml:62-96` |
| `ci / audit` | nothing at high or above; `pnpm audit --audit-level=high` | `CONSTRAINTS.md:128`; `.github/workflows/security.yml:98-114` |
| `guard / code-scan` | 0 findings at ERROR; `semgrep scan --config p/default --config p/owasp-top-ten` | `CONSTRAINTS.md:129`; `.github/workflows/security.yml:116-146` |
| osv-scanner | not a CI job: "osv-scanner stays only if #42 shows it catches a known-vulnerable dev dependency" (D3); `osv-scanner.toml` is code-owned | `CONSTRAINTS.md:511-512`; `.github/CODEOWNERS:31` |
| `pnpm audit:changed` | Fallow changed-code gate (duplication, complexity, dead code), not a security scan | `.github/scripts/audit-changed.mjs:2-3`; `.github/workflows/ci.yml:174` |
| `ci / acceptance` | attack tests over HTTP against a fresh stack | `CONSTRAINTS.md:125`; `.github/workflows/ci.yml:280-281` |
| `guard / acceptance` | no `[bot]`-authored PR touches `tests/acceptance/**` | `CONSTRAINTS.md:126`; `.github/workflows/acceptance-guard.yml:19` |
| CODEOWNERS | `/tests/acceptance/` owned by the admin | `.github/CODEOWNERS:5` |
| Security-sensitive code row | `server/auth`, `http`, `game`, `store`, `api`, `config`, `app/api/farm` go on the release checklist | `CONSTRAINTS.md:285` |
| Scans introduced by | #42 (PR #277 merged) | `CONSTRAINTS.md:127-129` |

## Missing

- T14 hosted redirect fallback check, and the end-to-end Google check on staging and production:
  #1251 (open). Its steps 1 to 3, the Google and Supabase setup, are done for staging (comment of 21
  Dec 2026).
- T6 and T9 attack tests (SHOULD-09): #874, #875.
- Check of the OWASP 2025 mapping against the published list (spec open question 3): no issue yet
  (issue search for "OWASP", 23 Dec 2026).

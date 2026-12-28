---
status: accepted
---

# Rules versions: replay never crosses a version, and a base snapshot holds the farm after its version upgrade

ADR-0001 chose store B100: a farm is the result of replaying its append-only action log from the
latest snapshot, and `replay` throws if the rules refuse a logged action. Content is tuned after
playtest 1 (grow times, prices, yields, XP), and under B100 tuning is a rules change: replayed under
today's content, an old harvest can be refused (the farm can't load) or a farm's replay can reach a
different farm (MUST-13.6), and every stored snapshot would disagree with its log (MUST-16.3).
ADR-0001 left this open; ADR-0003 kept every option open by making the rules a function of content
(`createSim(content)`, no version field in the state). This ADR chooses how logs stay replayable,
before M3 builds the log and snapshot schema (#74) and before the first tuning after playtest 1.

## How this was decided

A grill on #31 with the admin, 11 Nov 2026, one question per turn; Q1–Q10 below are the questions in
the order they were settled, and the glossary terms were chosen at the end. An adversarial review of
the chosen design, against MUST-13.6, MUST-16.3, MUST-16.4, MUST-10 and ADR-0001, then found eleven
issues. Six are fixed in the sections below, four are accepted as trade-offs
([Consequences](#consequences)), and one needed a new decision (Q10).

"Rules version", "snapshot", "base snapshot" and "version upgrade" are used as `GLOSSARY.md` defines
them. "Upgrade" alone already means a facility's tier or a bought plot (MUST-06), so this ADR always
says "version upgrade" in full; `upgrade` is only the function's name in the registry.

## 1. A base snapshot per rules version (Q1)

Every log row and every snapshot records the rules version it was written under. A replay never
crosses a version inside the rules: when the log steps from version N to a later version, the farm
gets a **version upgrade** at that seq (section 6) and the rest of the log is replayed under the
later version. The snapshot that holds the farm after it is the **base snapshot** of that version.

This is #31's option "logs are frozen at a cut-off, with a snapshot as the new base", adapted: the
cut-off is per farm, at its last action before the release, and the base is written lazily
(section 3) rather than for every farm at once.

**Patterns:** Event Sourcing with versioned events and snapshots (as ADR-0001); Upcaster (section
6); Registry of versions (section 2).

**Rejected:**

- **Each action replayed under its own version, without a version upgrade step.** The state from v1
  becomes v2's input with no defined point where its shape changes, and the time between two actions
  belongs to neither version. It is the chosen design with the version upgrade left implicit.
- **A migration that rewrites old logs.** It breaks the append-only log that ADR-0001 makes the
  source of truth, and it destroys the history an audit checks (T10).
- **Allowing only rules changes that never refuse an earlier valid action.** It can't hold for
  tuning (a longer grow time refuses an old harvest), and even an accepted replay can reach a
  different farm, which MUST-13.6 forbids.
- **An eager rewrite of every farm at deploy** (one of #31's options, "fresh snapshots for every
  farm"): see section 3.

## 2. A rules version is a sequential integer with frozen content (Q3)

The rules versions are 1, 2, 3 and so on. The sim keeps a **registry** that maps each version to its
content object and its `upgrade` from the previous version (section 6). The current version is the
highest one in the registry.

A version is **released** when it first reaches an environment whose farms persist (the first is
M3's deploy, at the latest playtest 1). From then on, its content is **frozen**: the registry
records `stateHash(content)` for every released version, and the rules-version check (section 10)
fails if a released version's content no longer hashes to it. A tuning therefore adds a new version;
it never edits a released one. Content that hasn't been released yet can change freely. (Amended 6
Dec 2026: what "released" means, below.)

**Amended 6 Dec 2026 (admin; #926):** a version is **released** when a farm first persists an action
row or a snapshot under it, in any environment whose farms persist. Reaching such an environment is
no longer enough. Staging has served version 2 since #906, and #912 then edited its content, but
staging's `game.actions` held only `rules_version = 1` rows (2 farms) and `game.snapshots` had no
rows, so no farm had run version 2 and the edit replayed nothing. The admin kept version 2 open.

What this changes: a version can be the current one, and deployed, while it is still **open**, and
an open version's content is edited in place. What stays: a released version is never edited, a
tuning after its release adds a new version, and the registry's `contentHash` and the recorded logs
(section 10) are taken for the content it was released with. Taking them is the admin's step, and it
belongs before the first farm acts under the version: once one has, the version is released whether
they are taken or not, and its content is frozen as it stands. When to take that step for version 2,
ahead of its first farm or at M4's close-out, is the admin's call (#926). (Taken 7 Dec 2026, #926:
version 2 was released at `main`'s content after the admin cleared its staging rows, and the next
tuning opens version 3. Taken 22 Dec 2026 for versions 3 and 4, #1191: staging farms had played
both, so they were frozen at `main`'s content, and the next tuning opens version 5. Opened 22 Dec
2026, #1439: version 5 makes wheat quick at Level 1, and version 6 a feed mill's first chicken feed.
Taken 23 Dec 2026 for both, before the testers' farms play them, and the next tuning opens
version 7. Opened 24 Dec 2026, #1502: version 7 gives the cow pen its upgrades, frozen in the same
PR. Opened 26 Dec 2026, #1514: version 8 lets the wheat of Level 1 ripen together, frozen in the
same PR. Opened 27 Dec 2026, #1526: version 9 puts Level 2 at 8 XP, frozen in the same PR, its
upgrade the first that changes `coins`: a farm at 8 or 9 XP is at Level 2 under it, so the upgrade
pays that Level's coins. Opened 27 Dec 2026, #1527: version 10 makes the trough steps larger, frozen
in the same PR, its upgrade changing `pens`: each upgraded trough gets its step's new capacity.
Opened 27 Dec 2026, #1533: version 11 spreads the unlocks over 15 Levels, frozen in the same PR. Its
upgrade changes `xp`, `coins` and `plots`: a farm moves to the Level that keeps what it had
unlocked. Opened 28 Dec 2026, #1553: version 12 starts the cow pen with one cow, frozen in the same
PR. A farm keeps the cows it has. Opened 28 Dec 2026, #1566: version 13 lets a pen's collect take
what the barn has room for, frozen in the same PR, so the next tuning opens version 14.)

**Amended 28 Dec 2026 (admin; #1448):** a version's content is **frozen once it is on `main`**, and
new content opens a new version. This replaces the 6 Dec amendment's open version: `main` deploys to
staging, whose farms persist, so a farm can act under a version from its first deploy, and nobody
has to notice that one has. Freezing by hand let two edits through: version 2 while staging served
it (#926) and version 3 after staging farms had played it (#1127, found by #1191). A third, to
version 2 (#946), was stopped only because it conflicted with the PR that froze it.

What holds it: the rules-version check compares every version on `main` with the same version in the
change (section 10, assertion 1), so an edit fails even when the version's hash was never recorded,
or was edited along with the content. Inside its own PR a new version still changes freely. What
stays: the PR that adds a version records its `contentHash` and logs, as versions 7 to 12 did, once
its content is settled. The admin's edit that moves the acceptance tests to the new version number
changes no content, so the check doesn't touch it.

The state still carries no version field (ADR-0003, section 1): the version belongs to the log row
and the snapshot that store the state, not to the state.

**Pattern:** Registry (version → content and `upgrade`); content as data (MUST-10.4).

**Rejected:**

- **The content hash as the version.** It can't be forgotten, but it is 64 hex digits on every row,
  says nothing about order, and a reader can't tell versions apart.
- **A hand-bumped integer with no hash check.** An edit to a released version's content in place
  would pass unnoticed, which is exactly the failure MUST-13.6 names.
- **A check that the current version on `main` is released** (#926, criterion 3; amended 6 Dec
  2026): a rules-version check case that fails when the registry's current version has no
  `contentHash`, since `main` deploys to staging. Not chosen: the admin kept version 2 open after
  the staging query showed no farm had run it, and the check would fail on every open current
  version, so no version could be current, and deployed, while still open. The manual query in
  [Consequences](#consequences) covers the risk instead.
- **Frozen when merged** (amended 28 Dec 2026, #1448): not chosen on 6 Dec for version 2, which the
  admin wanted open while no farm had run it. **Now chosen**, in the amendment above: the manual
  query it relied on was missed for version 3 (#1127), and since version 5 every version has been
  frozen before a farm played it anyway, so an open version on `main` has no use left.

## 3. The base snapshot is written lazily, by the first commit after the release (Q2)

Nothing happens at deploy. `load` replays a farm under the versions its log records, then gives it a
version upgrade to the current version, unadvanced (section 5). When the handler commits the farm's
first action under the new version, the same transaction writes the action's row (tagged with the
current version) and the base snapshot: the farm after its version upgrade, at the previous seq,
tagged with the current version. A farm with no action before the release needs no base: it is
`newFarm` under the current version, and no snapshot is ever written at seq 0.

Reads still never write (ADR-0001). An inactive farm costs nothing until its player returns.

A base snapshot is a cache like every other snapshot. Each log row's version is the source of truth
(section 5), so if a base snapshot is missing, `load` replays the same farm from the older snapshot
and gives it the version upgrade.

**Pattern:** lazy migration on the next write (the lazy-offline-progress choice of ADR-0001 applied
to versions). As in ADR-0003, an avoided word ("migration", "event") appears only in a pattern's
name; the docs say _version upgrade_ and _action_.

**Rejected:**

- **An eager deploy job that writes a base for every farm.** Farms it hasn't reached still have to
  load, so it needs downtime or the lazy path as well, and its work grows with every farm ever
  created.
- **Writing the base on the first load.** It breaks ADR-0001's "reads never write".

## 4. The release gap is advanced under the new version (Q5)

The offline time between a farm's last action under version N and its first action under a later
version is advanced entirely under the later version. `load` returns the farm after its version
upgrade, unadvanced, at its last action, and the handler advances it to `at` as for any farm. No
release time is recorded anywhere, and the server's result matches what a client on the new version
predicts.

**Pattern:** none (a choice of which rules apply).

**Rejected:** advancing under N up to the release time, then under the new version. Every version
would need an activation server time, and a deploy isn't atomic across instances: an old instance
could advance a farm past the "release time" after a new one had served it.

## 5. How replay reads versions

`replay` (ADR-0001) takes the versions along with the rows:

1. Start from the newest snapshot at or before the target seq. At the same seq, the snapshot with
   the higher version wins. With no snapshot, start from `newFarm` under the version of the first
   log row.
2. For each later row, in seq order: if its version is higher than the farm's, give the farm a
   version upgrade to it (section 6). Then advance to the row's `at` and apply the action, both
   under the row's version.
3. A row whose version is lower than the farm's is a corrupt log: `replay` throws a store error. A
   refused logged action throws, as in ADR-0001.
4. `load` ends with a version upgrade to the current version, unadvanced.

A version the running code doesn't know (higher than its current version) makes `load` throw a store
error, and the handler maps that store error to a 503. That is section 8's case.

**Pattern:** Event Sourcing replay with a version step (section 1); each row's version is the single
source of truth for the rules it was accepted under.

**Rejected:** trusting the snapshot's version alone for the rows after it. A missing or edited base
snapshot would then replay later rows under the wrong rules, and the snapshot would stop being a
cache.

## 6. A version upgrade brings a farm to the next version's shape (Q7)

Each version after the first provides `upgrade(farm)`, which takes a farm in the previous version's
shape and returns one in its own. By default it fills new plots, facilities, pens and goods from
content and changes nothing else. A farm that skipped versions gets one version upgrade at a time
(v1 → v2 → v3). The rules only ever see a farm in their own version's shape.

`upgrade` is part of the sim, under all of its rules (pure, integer-only, plain JSON), and it is
total: it never throws. A content change that would invalidate a stored fact (a cap lowered below
what the farm holds, a good removed) is handled explicitly in that version's `upgrade`, for example
by keeping the excess or converting it to coins, and that choice is part of the content change's
review. It keeps every fact both versions share (coins, XP, goods, work in flight) unless the
version's `upgrade` says otherwise.

So MUST-13.6's "each farm rebuilds to the same farm it had before the release" holds exactly up to
the boundary: the replay under the old version gives the farm as it was. A declared `upgrade` is the
only change at the boundary, and it is reviewed with the content change that needs it.

**Pattern:** Upcaster (event sourcing), chained one version at a time.

**Rejected:** tolerant reading with additive-only content (no version upgrade; every rule treats a
missing entry as its default). The default handling would spread through every rule, and a removal
or rename could never ship.

## 7. Work in flight keeps its stored end time (Q6)

When a plot is planted, a job starts, a trough starts emptying or an order slot starts its refill
delay, the state stores the server time it ends, read from content once. Work in flight at a release
ends when the player was told it would; only work started under the new version uses its durations.
This is a state-shape rule for #82, #84, #86, #87 and #88, and it fits ADR-0003's "facts are stored"
(section 5).

**Pattern:** store facts, not derived values (ADR-0003, section 5): an end time is fixed when the
work starts.

**Rejected:** storing the start time and deriving the end from the current content. A tuning would
apply retroactively, and a crop the player saw nearly ripe could fall back.

## 8. Rules code reproduces every kept version (Q4), and versions only go forward (Q10)

`createSim(content)` keeps old content, not old code. So **the one sim must reproduce every released
version exactly**: a change to the rules code may not change any released version's outcome. A
behaviour change ships as a new version whose content switches the new behaviour on. Older versions
don't carry the switch, and a missing switch means the old behaviour. The rules-version check
(section 10) enforces this on recorded logs, and the production audit (section 9) is the backstop.

**Versions only go forward.** Along one farm's log, versions never decrease. The commit refuses a
row whose version is lower than the farm's latest row, and the audit flags one. An instance whose
code doesn't know a farm's version answers 503 and writes nothing: its `load` throws a store error
(section 5), and the handler maps that to a 503. This covers the overlap at a deploy, when an old
instance can meet a farm a new one has already moved on. **A released version is never withdrawn:**
a rollback ships the old content again as a new version, so it is a fix forward.

**Patterns:** feature switch in content (a behaviour change is data in a new version); monotonic
version with fix-forward (commit check, 503 on an unknown version).

**Rejected:**

- **Keeping old sim builds side by side**, each pinned to its version. Any change would be possible,
  but client and server would carry several copies of the sim to maintain.
- **Letting code changes alter old versions' outcomes.** Every farm would need an eager rewrite
  under the old code before such a change shipped: the deploy job section 3 rejects.
- **A database row naming the live version, which instances must match before serving.** It stops
  overlap writes too, but it adds a deploy step and still needs fix-forward for a rollback.
- **Rolling back code with every build carrying the whole registry.** Possible, but it ties every
  rollback to a registry that never shrinks, and the commit check already makes the overlap safe.

## 9. Audits (Q8)

`stateAt(t)` (ADR-0001, MUST-16.2) replays the rows with `at ≤ t` as section 5 does, then advances
to `t` under the version of the next row after `t`, or under the current version if there is none.
That is what `load` gives the player on their next return, so once the farm has acted again an audit
sees what the player got. For a farm with no base snapshot yet, the answer for a `t` in its release
gap follows the current version, and can shift if another release lands before the farm acts again
(Consequences).

**The invariants** (MUST-16.2, #878) are the ones one farm can be checked against on its own:
MUST-14.4's bounds, safe integers, and the lists' lengths, each under the content of the farm's
version (`Versions.listFaults`, over the sim's `invariants/`, which the rules-version check shares).
MUST-14's other invariants compare two farms or two runs, so they stay with the property tests.

**Log against snapshots** (MUST-16.3) replays from the first action (`newFarm` under the first row's
version), with a version upgrade wherever the rows step up a version. It compares each snapshot
under the version it was written with, at its seq (a base snapshot after the version upgrade), and
**each row's stored answer hash** after that row. A farm where any of them differ, or whose versions
decrease, is flagged. Comparing the answer hashes covers the tail after the newest snapshot and
farms under 100 actions, so editing a row or its version tag is flagged too (MUST-16.4, T10).

Built in #879 as `Versions.listMismatches` (the sim's `versions/compareLog.ts`):

- **It reports, and never throws.** A row that doesn't replay is the finding, and ends the replay: a
  refused action, a gap in the seqs, a version that steps back or that this code doesn't know. So an
  instance older than the farm (section 8) flags it until the deploy is done.
- **A snapshot must also have its action's `at`, and a version one of its writers had:** its own
  row's, or the next row's for a base snapshot. An edit to either is flagged even where the farm
  comes out the same.
- **One edit makes every later farm differ,** so the answers and the snapshots each give one phrase:
  how many differ, and the first.
- **What it can't see:** the newest rows deleted together with any snapshot of them, since what is
  left is a whole log; an answer rewritten along with everything after it by someone who runs the
  rules; and a row's idempotency key, `rebased` and `retries`, which no replay gives.

**Rejected:** advancing a gap under the old version until a base exists. History would be stable
until the farm acts, but the audit would disagree with what `load` produces for the same farm.

**Pattern:** the same versioned replay as section 5, plus a per-row hash comparison (tamper
evidence).

## 10. The rules-version check (Q9)

The check that proves this decision, for a build issue to carry, is the **rules-version check**: a
Vitest suite in `packages/sim`, next to the registry, run by `ci / test` (no new job). For every
released version it asserts:

1. **Frozen content:** `stateHash(content)` equals the hash recorded when the version was released.
   And every version on `main`, recorded or not, has the content it has there (section 2, amended 28
   Dec 2026; #1448). `.github/scripts/base-versions.mjs` runs `main`'s own sim, taken from git at
   the merge base, and gives the suite each version's hash. A new version passes; an edited or
   removed one fails, by name. In a PR into `release` the base is `release`. A base git can't read
   fails the check; only a copy without git, such as the hand-in's zip, has nothing to compare.
2. **Old logs replay:** every recorded log of that version replays on today's code to its recorded
   hashes: each row's answer hash and the final farm's (MUST-13.6, section 8).
3. **Version upgrades are total and keep the farm:** a property over generated farms of that version
   (fast-check, fixed seed, as ADR-0003 section 9): a version upgrade to the next version and on to
   the current one never throws, the result satisfies MUST-14's invariants and the JSON round trip,
   and it keeps the facts both versions share unless that version's `upgrade` declares otherwise.
4. **Across the boundary:** each recorded log, given its version upgrade and continued with
   generated actions under the current version, gives the same hash whether replayed from its first
   action or from a base snapshot written at the boundary (MUST-16.3 across a release).

**Recorded logs:** at each release, the property harness's generator (fixed seed) records a set of
logs with their hashes. After playtest 1, a sample of real logs is added. Their farm ids are
pseudonymised first; the farm id seeds the PRNG streams (ADR-0003, section 7), so the hashes are
recorded by replaying the pseudonymised log under its own version.

**Steered logs (#948):** the generator's random runs only reach the early game, so a version's later
features can go unrecorded. A version may also get a steered log
(`record-rules-version.mjs <N> steered`, `versions/tests/steer.ts`): one farm played by a greedy
policy that reads its goals from the version's content (plant each crop, collect each recipe, buy,
feed and collect from each pen, buy each pen upgrade step) and stops once it has reached them all.
The real sim applies every action, and the log keeps what it accepted, so the recording is the
rules' own outcome. Rejected: steering the generator's weights, which still reaches a late farm too
rarely, and a hand-written script, which a later content change leaves unreachable. A steered log is
recorded once, like the generated one, and never rewritten.

**Pattern:** golden-file tests (recorded logs and hashes) plus property-based testing (generated
farms for the version upgrade).

**Rejected:**

- **Generated logs only.** No personal data, but they only cover the paths the generator reaches.
- **Real logs only.** Representative, but none exist before playtest 1, and they need
  pseudonymising.

## The client

The registry is server-only. The client imports only the current version's content, so the bundle
doesn't grow with each tuning. Every game API answer carries the rules version, and a client running
a different version reloads instead of predicting under the wrong rules (MUST-12). The version
upgrade runs only on the server: the client receives farms after it.

The client learns the current version from the package entry, which exports `currentRulesVersion`
beside `sliceContent` (#667), not from the registry. The registry's tests hold its highest version
equal to `currentRulesVersion`, with `sliceContent` as that version's content, so the two can't
drift.

**Pattern:** version negotiation by tag: the answer names its rules version, and a mismatch means
reload.

**Rejected:** shipping the registry to the client. The bundle would grow with every version, and the
client never replays an old log.

## Patterns

<!-- prettier-ignore -->
| Pattern | Where | Why |
| --- | --- | --- |
| Event Sourcing with versioned events and snapshots | log rows and snapshots carry a rules version | The log stays the source of truth across rules changes, and replay knows which rules each row was accepted under. |
| Registry | version → content and `upgrade` | Old rules are kept as data (ADR-0003's `createSim(content)`), not as old code. |
| Upcaster, chained | `upgrade` per version | One place changes a farm's shape between versions; the rules only see their own shape. |
| Lazy migration on the next write | base snapshot in the first commit | No deploy job, reads never write, inactive farms cost nothing. |
| Feature switch in content | behaviour changes in the rules code | One sim reproduces every version; the switch is part of frozen content. |
| Monotonic version with fix-forward | commit check, 503 on unknown versions | Overlapping deploys and rollbacks can't write a farm backwards. |
| Golden-file (recorded log) tests plus property-based tests | the rules-version check | Recorded logs pin old outcomes; generated farms reach the version-upgrade cases recordings miss. |

## Consequences

- **M3's schema (#74) carries the version.** `actions` gains a `rules_version` column, and
  `snapshots` too, keyed by (farm, seq, rules version), which amends ADR-0001's (farm, seq). The
  commit writes the base snapshot in the action's transaction and refuses a version lower than the
  farm's latest. `replay`, `load` and `stateAt` take versions as section 5 describes. The answer
  carries the rules version.
- **The determinism gate (#48)** runs per released version: a script's expected hash changes only
  when a new version is added, never for a released one.
- **The sim tickets store an end time for all work in flight** (#82, #84, #86, #87, #88), and #82's
  `createSim(content)` is what the registry calls per version. The registry, `upgrade` and the
  rules-version check are built before the first release (M3); a build issue carries them. (Amended
  19 Nov: the first persistent deploy is M4's, so the registry and the check move to M4; M3 writes
  `rules_version = 1` and never crosses a version; [ADR-0007](0007-apps-web-and-game-api.md),
  sections 1 and 2.)
- **#89's content check runs on every version in the registry**, not only the current one.
- **Content changes after the first release are new versions.** (Amended 6 Dec 2026, #926: after
  that version's release. An open version's content is still edited in place, section 2. Amended 28
  Dec 2026, #1448: once the version is on `main`.) `CONSTRAINTS.md`'s "Content change" row waited on
  this decision. Its reason now cites this ADR, and it still escalates every content change (admin,
  11 Nov). Narrowing it once the rules-version check exists is the admin's call.
- **Accepted trade-off: rules code is frozen only by sampled logs.** A refactor can change an edge
  case no recorded log reaches. The rules-version check narrows that, and the production audit
  (MUST-16.3) flags a farm it hits. Fixing an exploit retroactively is not possible without breaking
  the logs that used it: such a fix ships as a new version, and the farms it touched are for the
  admin to judge.
- **Accepted trade-off: versions and content switches accumulate.** Every released version's content
  and `upgrade` stay in the server's registry for as long as any log uses them, which for audits is
  for good. Behaviour can be switched off for new versions, never removed for old ones.
- **Accepted trade-off: offline time across a release follows the new rules** (section 4). Automated
  steps that start in the gap, such as a Loop restarting or an order slot refilling, use the new
  version's durations, yields and tables, even where the client showed the old ones.
- **Accepted trade-off: `stateAt` for a farm without a base snapshot follows the current version in
  its release gap** (section 9), so it can change with the next release until that farm acts.
- **A rollback is a new version.** Withdrawing a released version would strand every farm that has
  acted under it.
- **Accepted trade-off: nothing fails when `main` serves an open version** (section 2, amended 6 Dec
  2026, #926). **No longer accepted** (28 Dec 2026, #1448): a version on `main` is frozen and the
  rules-version check holds it, so the query below isn't needed before an edit. As it stood: the
  frozen-content check covers only versions with a `contentHash`, so the guard that's missing is one
  against a farm acting under an open version while its content still changes: that farm's logged
  rows would then replay under different content, a logged action can be refused, and the farm
  answers 503 on every load. A manual step covers it: before the admin takes an open version's
  `contentHash` and logs, and before any edit to an open version's content once it is current on
  staging, the admin queries staging for rows under that version. Staging is the only environment
  whose farms persist today; once production is one, the query runs there too. For version N, here
  version 2:

  ```sql
  select (select count(*) from game.actions where rules_version = 2) as actions,
         (select count(*) from game.snapshots where rules_version = 2) as snapshots;
  ```

  Both 0: the version is still open and the edit replays nothing. Any row: the version is already
  released, its `contentHash` and logs are taken for its content as it stands, and the edit goes
  into a new version.

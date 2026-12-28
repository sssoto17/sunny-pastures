# Requirement specification

What Sunny Pastures must do for each item in [`moscow.md`](moscow.md), written so each criterion can
be checked. `moscow.md` ranks the scope; this file says when an item is done. It is also the
starting point for the report's requirements chapter and for planning M2–M4.

Status: **ready for review**. The few points still open are marked _Open_ and listed under
[Open questions](#open-questions). The grill behind it is on issue #2.

Last changed: 2026-12-21 (SHOULD-02 allows AI-assisted art that `CREDITS.md` discloses, #1311).

## Objective

The research question (see `AGENTS.md`): how can the game's progression be modelled as one
deterministic simulation that runs on both client and server, so progress continues offline and
stays consistent and cheat-resistant, and how does that affect the player experience?

The game is a cosy farm and bakery idle game. At the start everything is manual: the player plants,
feeds, bakes and collects. Upgrades gradually automate the farm, so that more and more of it keeps
producing while the player is away. That gradual automation is the gameplay, and it is also what
gives offline progress something to compute.

**Actors**

- **Player**: plays one farm in one browser and has no account form to fill in.
- **Friend**: another player, connected to this one through an invite.
- **Server**: owns server time and the rules' verdict on every action.
- **Admin**: Soto, who owns the repo, the content data and the playtests.
- **Agent**: a coding agent that opens PRs. Agents can't change the acceptance tests.

Words in **bold** in the criteria, and the terms they use, are defined in
[`GLOSSARY.md`](../../GLOSSARY.md).

## How to read this spec

- Each section is one MoSCoW item, and its criteria are numbered `<ID>.<n>`, such as `MUST-01.3`.
  Issues, PRs and tests refer to criteria by that number.
- **Numbers live in content data, not in this spec.** Content data covers grow times, prices,
  yields, XP, Level thresholds, capacities and delays. It sits next to the simulation in
  `packages/sim` and is tuned after the playtest. A criterion that says "per content" means its test
  reads the value from content data instead of hard-coding it. This spec fixes only what exists, how
  it connects and the bounds that tests rely on.
- **Tuning content is a rules change.** A farm is rebuilt by replaying its log (ADR-0001), so a new
  grow time or price can make an old action replay differently, or be refused. Logs survive it
  through rules versions: once released, a version's content is frozen, a tuning adds a new version,
  and a replay never crosses one (decided in #31,
  [ADR-0006](../adr/0006-rules-versions-and-replay.md); MUST-13.6).
- **Farm history** (actions from before the farm's last action) exists because
  [ADR-0001](../adr/0001-persistence-model.md) chose store B100: an append-only action log per farm,
  with a snapshot after every 100th action. The criteria that rely on it are listed under
  [Farm history](#farm-history-after-adr-0001).
- **Already settled, not reopened here:** offline progress is computed lazily: nothing runs while a
  player is away, and the next request brings the farm up to server time. Determinism, sequence
  numbers and idempotency keys come from the persistence spike (ADR-0001, #5–#11).

### Verified by

<!-- prettier-ignore -->
| Tag | Meaning |
| --- | --- |
| `unit` | Example-based test of the simulation in `packages/sim` |
| `prop` | Property-based test of the simulation (MUST-14) |
| `bench` | Benchmark of the simulation, run in CI against a budget |
| `content` | Validation test over the content data |
| `accept` | Black-box acceptance test over HTTP in `tests/acceptance/` (MUST-15) |
| `attack` | Cheat-attack test for a threat in the threat model (MUST-16) |
| `ui` | Test in a real browser: Playwright in Chromium, Firefox and WebKit ([ADR-0011](../adr/0011-browser-tests.md)) |
| `ci` | A CI step, ruleset or repo setting that enforces it |
| `playtest` | Measured in the playtest (MUST-18) |
| `metric` | Measured and reported (MUST-19) |
| `review` | Checked by the admin in review |

### Where the rest of the spec lives

The commands, project structure, code style and boundaries (always / ask first / never) are in
`AGENTS.md`, and the quality bar (thresholds and the check behind each) is in
[`CONSTRAINTS.md`](../../CONSTRAINTS.md). This spec doesn't repeat them. Architecture decisions are
in `docs/adr/`.

## Decisions from review

These were not asked directly in the grill. They were proposed as defaults in the draft and
confirmed by the admin in review on 6 Nov.

1. A facility, an animal pen or a farmhand becomes **unlocked** at a Level, then has to be bought
   with coins before it exists on the farm. It follows the same rule as tiers and storage.
2. An order is delivered whole or not at all. There are no partial deliveries.
3. Removing a friend doesn't cancel gifts already sent: an unclaimed gift stays claimable.
4. A facility's job keeps its queue slot until its goods are collected, as in the spike's bakery.
5. A new farm starts at Level 1 with some coins, a few plots, wheat unlocked and no automation:
   troughs hold one portion, and there are no add-ons and no farmhands.

## Must have: gameplay

### MUST-01 Crops

Wheat, corn and strawberries: plant, grow over time, harvest.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-01.1 | Planting an **unlocked** crop on an empty plot costs that crop's seed price in coins. It is refused if the plot isn't empty, the crop isn't unlocked or the farm has too few coins. | `unit`, `accept` |
| MUST-01.2 | A crop is ready exactly its grow time (per content) after the server time of the planting action. Harvesting before then is refused. _Amended 22 Dec 2026 (admin, #1439):_ content can give a crop a shorter grow time for planting at Level 1, and wheat has one. _Amended 26 Dec 2026 (admin, #1514):_ content can let a crop's plots planted at Level 1 ripen together, its grow time after the last of them was planted, and wheat does. | `unit`, `prop` |
| MUST-01.3 | Harvesting puts the yield in the **silo**, empties the plot and gives XP. It is refused if the silo can't hold the whole yield. | `unit`, `accept` |
| MUST-01.4 | The yield is the base yield plus a bonus drawn from the farm's seeded randomness. The same farm, actions and times always give the same yield. | `prop` |
| MUST-01.5 | Wheat is unlocked at Level 1. Corn and strawberries unlock at the Levels set in content. | `content` |

### MUST-02 Animals

Chickens and cows: feed, produce over time, collect.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-02.1 | Chickens eat chicken feed and produce eggs. Cows eat cow feed and produce milk. | `content` |
| MUST-02.2 | Feeding moves feed from the **barn** into a pen's **trough**, up to the trough's capacity. It is refused if the barn holds no feed of that kind or the trough is full. | `unit`, `accept` |
| MUST-02.3 | While its trough holds feed, each animal eats one portion and produces one product after its production time. It then eats the next portion if there is one. This goes on without the player, including while they are away. | `unit`, `prop` |
| MUST-02.4 | Products wait in the pen until collected. Collecting moves as many as the barn has room for to the barn and gives XP for those; the rest wait. It is refused if the barn is full. | `unit`, `accept` |
| MUST-02.5 | At the start a trough holds one portion, so each product takes one feeding. Larger troughs are an upgrade (MUST-06.3). | `content` |

### MUST-03 Production facilities

The feed mill, the bakery and the dairy, each with a timed queue.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-03.1 | The recipes, and the **tier** at which each becomes available: feed mill: tier 1 chicken feed, tier 2 cow feed. Dairy: tier 1 cream, tier 2 butter, tier 3 cheese. Bakery: tier 1 bread, tier 2 cookies, tier 3 strawberry cake. Inputs, outputs and times are per content. | `content` |
| MUST-03.2 | Starting a **job** needs the recipe available at the facility's current tier, a free queue slot and every input in storage. The inputs leave storage when the job starts. Otherwise it is refused. | `unit`, `accept` |
| MUST-03.3 | Jobs run one after another in the order they were started. A job finishes at the later of its start and the previous job's finish, plus the recipe's duration at the tier the facility had when the job started. _Amended 22 Dec 2026 (admin, #1439):_ content can give a recipe a shorter time for the first job its facility ever starts, and chicken feed has one. | `unit`, `prop` |
| MUST-03.4 | Finished goods wait in the facility until collected. Collecting moves them to the barn and gives XP. It is refused if the barn can't hold them. | `unit`, `accept` |
| MUST-03.5 | A job keeps its queue slot until its goods are collected. The number of slots follows the facility's tier (MUST-06.2). | `unit` |
| MUST-03.6 | Every crop and every animal product is an input to at least one recipe, and strawberry cake needs goods from crops, animals and the dairy. | `content` |

### MUST-04 Order board

Deliver goods to non-player characters for coins and XP.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-04.1 | The **order board** has the number of slots the player's Level gives, per content: 3 at Level 1 and at most 9. The number never goes down. | `content`, `unit` |
| MUST-04.2 | Each order asks for 1–3 kinds of **unlocked** goods in set quantities, and pays coins and XP. Orders are drawn from the farm's seeded randomness, so the same farm, actions and times give the same orders. | `unit`, `prop` |
| MUST-04.3 | At most one open order asks for a good that isn't **producible** when the order is drawn. | `prop` |
| MUST-04.4 | Delivering an order takes all of its goods from storage and pays its coins and XP. It is refused if any good is short. | `unit`, `accept` |
| MUST-04.5 | A delivered order's slot fills again after the refill delay for the player's Level. A discarded order's slot fills again after a longer delay. Both delays are per content, and neither gets longer as Level rises. | `unit`, `content` |
| MUST-04.6 | Slots refill on server time, including while the player is away. | `prop` |

Skipping a refill delay is SHOULD-06.

### MUST-05 Economy and progression

Coins, XP and Levels that unlock content.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-05.1 | Coins never go below zero. Any action that would spend more than the farm has is refused. | `prop`, `accept` |
| MUST-05.2 | Delivering orders earns XP (most of it), and so do harvesting and collecting (a little each), per content. XP never goes down. | `unit`, `prop` |
| MUST-05.3 | A farm's Level follows from its XP through the Level table in content. Levels never go down. | `unit`, `content` |
| MUST-05.4 | Reaching a Level unlocks what the Level table lists for it and pays its level-up coins. When one action crosses several Levels, each Level's unlocks and coins apply once. | `unit` |
| MUST-05.5 | The Level table covers crops, animals, facilities, recipes, tiers, add-ons, storage capacity, troughs and order slots. Everything in the content is reachable through it. | `content` |
| MUST-05.6 | **Unlocked** means allowed, not owned. An unlocked upgrade, facility, pen or capacity exists on the farm only after the player buys it. | `unit` |

### MUST-06 Upgrades

Upgrades for facilities, pens and storage, and the first automation.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-06.1 | Moved to SHOULD-10 (admin, 27 Dec 2026, #1531): the rules support buying plots (#83), but the game has no way to do it yet. | |
| MUST-06.2 | **Facility tiers**: a tier upgrade costs coins and needs a minimum Level. Each tier shortens job times. Every 2nd tier adds a queue slot, up to a maximum. Facilities go up to tier 3 here; tiers 4–5 are SHOULD-08. | `unit`, `content` |
| MUST-06.3 | **Pens**: trough capacity and the number of animals per pen can be upgraded. | `unit`, `content` |
| MUST-06.4 | **Storage**: the **silo** (crops) and the **barn** (all other goods) each have a capacity. Larger capacities unlock with Level and are bought with coins. | `unit`, `content` |
| MUST-06.5 | **Loop** add-on: when the facility has a free slot and the inputs are in storage, it starts the facility's last recipe again. This includes while the player is away. It stops when inputs or space run out. | `unit`, `prop` |
| MUST-06.6 | **Collector** add-on for a facility: it moves finished goods into storage as soon as they're done, if they fit. If they don't fit, they wait in the facility. The Collector for pens is SHOULD-08. | `unit`, `prop` |
| MUST-06.7 | An upgrade applies only to jobs, crops and production started after it was bought. Anything already running keeps its finish time. | `unit`, `prop` |
| MUST-06.8 | A new farm has no automation: troughs hold one portion, and there are no add-ons. | `unit` |

If M2 planning shows the Musts don't fit by the hand-in, cut in this order, from the top, without
another grill:

1. Removing a friend (SHOULD-09.1, was MUST-08.2): adding a friend by invite stays.
2. Silo and barn capacity upgrades (MUST-06): the fixed capacities stay.
3. Tiers 2–3 bring recipes only (MUST-06): no shorter job times and no extra queue slots.

### MUST-07 Offline progress

The farm keeps producing while the player is away.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-07.1 | While the player is away, the farm does what it would have done if they had watched: crops ripen, jobs finish in order, animals eat from troughs, Loop and Collector work and order slots refill. Advancing in one step or in many gives the same farm (MUST-14, invariant 1). | `prop` |
| MUST-07.2 | Automated production stops when its output wouldn't fit in storage, or when inputs or coins run out. Storage capacity is the only bound: there is no time-based cap on offline progress. | `unit`, `prop` |
| MUST-07.3 | **The farm shows what changed**: on return, the farm map shows what changed since the farm's last accepted action through the state it's in: ripe crops, and goods waiting beside the building or pen that made them. There is no summary panel (admin, 13 Dec 2026, #1053). | `ui`, `playtest` |
| MUST-07.4 | Advancing the most-automated farm the content allows by 30 days takes ≤ 50 ms on the server, as in `CONSTRAINTS.md` (sim speed; [ADR-0003](../adr/0003-simulation-design.md), section 8). That farm has max tiers, every add-on, full troughs and farmhands (if SHOULD-05 ships). | `bench` |

### MUST-08 Gifting

Moved to [SHOULD-09](#should-09-gifting) (admin, 17 Dec 2026, #1218). The display name, MUST-08.1,
stays a Must as MUST-09.5. The IDs stay so earlier references still resolve.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-08.1 | Moved to MUST-09.5. | — |
| MUST-08.2 to MUST-08.7 | Moved to SHOULD-09.1 to SHOULD-09.6, in the same order. | — |

### MUST-09 Play without a sign-up form

Supabase anonymous sign-in.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-09.1 | A first visit creates an anonymous user and a new farm without asking for anything but a display name. | `accept`, `ui` |
| MUST-09.2 | Returning in the same browser opens the same farm. | `ui` |
| MUST-09.3 | The UI tells the player that the farm lives in this browser until they link a Google account (MUST-20). | `ui`, `review` |
| MUST-09.4 | Every game request is authenticated, and no request can read or change a farm other than the caller's. A visit (COULD-10) reads, and never writes. | `attack` (T5) |
| MUST-09.5 | On first play, a player picks a display name. Display names don't have to be unique. _Was MUST-08.1 (#1218)._ | `ui` |

### MUST-20 Keep the farm across browsers

Link a Google account to an anonymous player (was SHOULD-04; admin, 17 Dec 2026, #1218; Google
chosen 18 Dec 2026, #1229). Linking keeps the player's id, so the farm stays
([ADR-0007](../adr/0007-apps-web-and-game-api.md), section 4, "Account linking (MUST-20; #1229)"). A
farm the player keeps is what a cheater would want to raise, so it makes the cheat resistance count:
threats T11–T16 in MUST-16 cover it.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-20.1 | An anonymous player can link a Google account to their farm. Signing in with that Google account in another browser opens the same farm. | `accept`, `review` |
| MUST-20.2 | Linking keeps the player's id, so the farm, its log and its snapshots are unchanged. The game API reads no identity but the token's `sub`. | `accept`, `attack` (T11) |
| MUST-20.3 | Farms are never merged. If the Google account already has a farm, the player is told before this browser's farm is given up, with its Level, and can cancel. With no actions yet, there is nothing to warn about. A farm that is given up isn't deleted. | `ui`, `unit` |
| MUST-20.4 | The avatar opens the **account dialog**. An anonymous player sees Continue with Google. A **linked player** sees their Google email and Sign out of this browser, which ends this browser's session only and leads to a card offering Sign in with Google or Start a new farm. | `ui`, `attack` (T16) |
| MUST-20.5 | The save note's ⓘ offers Continue with Google while the farm is anonymous, and is hidden once it's linked. On desktop it sits right of the player panel. On a phone it keeps its place in the corner rail. | `ui` |
| MUST-20.6 | Once, after the second level-up, a dialog offers to keep the farm with Google. After "Not now" it doesn't come back by itself. | `ui`, `unit` |
| MUST-20.7 | A new browser's display-name screen offers "Already playing? Sign in with Google". | `ui` |
| MUST-20.8 | The same farm can be open in two browsers at once. Writes stay serialised (T4), and each browser catches up on its next answer. | `accept` (T4) |

## Must have: system qualities

### MUST-10 One deterministic simulation

`packages/sim`, shared by client and server.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-10.1 | `packages/sim` has zero runtime dependencies. It does no I/O, never calls `Date.now()` or `Math.random()` and imports nothing from `node:*`. A CI check enforces this, rather than review. | `ci` |
| MUST-10.2 | Client and server run the same simulation code. Given the same farm, actions and times, both reach the same state hash. | `prop` |
| MUST-10.3 | All randomness comes from the farm's seeded PRNG, and the seed comes from the farm's id. | `prop`, `review` |
| MUST-10.4 | Content is data inside the simulation. A content test checks it:<br>• every timer is a whole number of seconds between 10 s and 24 h;<br>• every recipe input can be produced by some unlocked route;<br>• every unlock refers to content that exists;<br>• Level thresholds rise strictly. | `content` |
| MUST-10.5 | The state hash is computed inside the simulation: canonical JSON hashed with a pure-TypeScript SHA-256, exported as `stateHash`. _Decided 8 Nov in [ADR-0003](../adr/0003-simulation-design.md), section 6 (open in ADR-0001)._ | `review` |
| MUST-10.6 | When several things happen at the same moment and share storage, the simulation handles them in one fixed order. Examples: a Collector filling the barn, a Loop restart, a trough refill, an order slot refilling. The order is first by kind of event, then by facility, pen or plot index, then by queue slot. It is defined once in the simulation and never depends on the order of a map, a set or a request, so client and server always choose the same order. | `unit`, `prop` |

### MUST-11 Server authority

Server time and server-side validation of every action.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-11.1 | The server stamps every action with **server time**. A request carries no time and no result. If a request includes them anyway, they are ignored or the request is rejected. | `attack` (T1, T2) |
| MUST-11.2 | The server runs every action through the simulation. A refused action gets a 422 with a reason, and it uses no sequence number and leaves the farm unchanged. | `accept` |
| MUST-11.3 | An action's time is `max(server time, the farm's last action time)`, so a farm's time never runs backwards across server instances. | `unit`, `attack` (T1) |
| MUST-11.4 | Moved to SHOULD-09.7 (#1218). | — |
| MUST-11.5 | Reads never write: loading or visiting a farm stores nothing. | `accept` |

### MUST-12 Prediction and reconciliation

Optimistic client prediction, reconciled with the server's result.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-12.1 | After a tap, the **prediction** shows within 100 ms, before the server answers. | `ui` |
| MUST-12.2 | When the server answers, the client takes the server's farm and applies its own still-unconfirmed actions on top of it again (**reconciliation**). | `unit`, `ui` |
| MUST-12.3 | When the server refuses a predicted action, the prediction is undone and the player sees a short, friendly reason ("Not ready yet"). | `ui` |
| MUST-12.4 | When the server's outcome differs silently from the prediction (a different bonus roll, say), the client snaps to it without a message, and the difference counts in the reconciliation metric (MUST-19.2). | `unit`, `metric` |
| MUST-12.5 | A request in flight is retried with the same idempotency key. If the connection is lost, the UI shows "reconnecting" and blocks new actions. There is no play without a connection (WONT-07). | `ui` |
| MUST-12.6 | With two tabs open on one farm, each tab ends up showing the server's farm after its next response. | `ui` |

### MUST-13 Persistence

Survives concurrent actions and retries. ADR-0001 chose store B100: an append-only action log per
farm, with a snapshot after every 100th action. Its verdict holds up to about 200 concurrent players
(about 37 requests/s). Before real load approaches the stress level (about 1,450 requests/s on the
load VM), B100 is measured against A again, as the ADR's revisit trigger says. M3's load run checks
the response-time limits in MUST-13.8 to 13.10.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-13.1 | Every accepted action gets the farm's next sequence number, with no gaps. | `accept` |
| MUST-13.2 | Resending an idempotency key returns the first answer unchanged, even when the action would now be refused. | `accept`, `attack` (T3) |
| MUST-13.3 | Concurrent actions on one farm never lose an update. A conflict is retried (at most 3 times). After that the request fails with a 503 and nothing is committed. | `accept`, `attack` (T4) |
| MUST-13.4 | Moved to SHOULD-09.8 (#1218). MUST-13 is proven by 13.1 to 13.3. | — |
| MUST-13.5 | Moved to SHOULD-09.9 (#1218). | — |
| MUST-13.6 | Logs written under an earlier rules or content version still load after a release, including a release that only tunes content numbers. Each farm rebuilds to the same farm it had before the release. CI replays a set of recorded logs under the new version. How: every log row and snapshot records its rules version, and the rules-version check replays them (decided in #31, [ADR-0006](../adr/0006-rules-versions-and-replay.md)). | `ci` |
| MUST-13.7 | Every query in a commit runs inside its transaction. A saturating stress run shows 0 `UNSAFE_TRANSACTION` errors and 0 lost updates (#28). | `accept`, `metric` |
| MUST-13.8 | **Action latency at 200 players**: p95 < 28 ms for `POST /api/farm/actions`, as Locust measures it. This client time decides pass or fail. It bounds the whole response, `Server-Timing` `total` plus whatever runs outside it. The server's `total` p95 must also be < 28 ms, and the run reports its `load`, `sim` and `commit` p50 and p95 beside it, so a miss names its phase. | `metric` |
| MUST-13.9 | **Worst-case load**: p95 < 50 ms for the server's `load` (`Server-Timing`, both routes) on requests whose farm had a 99-action tail: a snapshot plus 99 actions to read and replay. It bounds `load` only. On a POST, `load` includes the idempotency lookup, which errs against the limit. | `metric` |
| MUST-13.10 | **How to read MUST-13.8 and 13.9**: ADR-0001's Method on the load VM, in M3's load run (#388), never in CI. Each normal run is 1 min warm-up plus 5 min measured, 3 runs per player count. The client p95 pools the three 200-player runs' histograms. The worst-case load pools every normal run at 50 and 200 players, with the tail rebuilt from each farm's seeded seq plus its accepted actions, so seeding must spread tails across 0 to 99. The limits are ADR-0001's decision rule, fixed before measuring (max(2 × 8, 8 + 20) = 28 ms, and 50 ms). They leave room over the spike's 8 ms and 2.46 ms because the full sim is heavier than the spike's tiny one, and a sim 10× as costly still projects to about 5.4 ms on the worst case. The stress run (200 players, no wait) is reported, not judged: its split is compared with the spike's B100 baseline (action `total` p95 24.07 ms: `load` 15.14, `sim` 0.15, `commit` 16.29; read `total` 13.08; worst-case load 13.44). | `metric` |

### MUST-14 Property tests for the simulation

Randomly generated farms, action sequences and times, with a fixed seed in CI.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-14.1 | Time-splitting: `advance(advance(s, t1), t2)` equals `advance(s, t2)`. | `prop` |
| MUST-14.2 | Replay equals prediction: for the same accepted actions, the client's predicted state hash equals the server's. | `prop` |
| MUST-14.3 | Determinism: the same farm, actions and times give the same state hash. | `prop` |
| MUST-14.4 | No count of goods, no coins and no queue ever goes below zero or above its bound. | `prop` |
| MUST-14.5 | Goods are conserved, except where the rules create or consume them: production, orders, planting, gift send and claim. | `prop` |
| MUST-14.6 | A refused action leaves the farm unchanged. | `prop` |
| MUST-14.7 | Time never runs backwards: no action's time is below the farm's last action time. | `prop` |
| MUST-14.8 | Ties: generated farms include automated steps that finish at the same moment and compete for the last space in storage. Splitting `advance` exactly at that moment, or building the same farm in a different internal order, gives the same state hash (MUST-10.6). | `prop` |

### MUST-15 Protected acceptance tests

Agent PRs can't modify them.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-15.1 | A PR that changes `tests/acceptance/**` can't merge without the admin's approval. `guard / code-owned` enforces it: CODEOWNERS lists the path, and the `main checks` ruleset requires the check, which holds the PR until the admin signs it off. | `ci` |
| MUST-15.2 | A CI check (`guard / acceptance`) fails any PR authored by a bot (`[bot]`) that touches `tests/acceptance/**`, unless every commit in it that touches the folder has the admin as author and committer (#1085). The author is set by the App's token, so an agent can't change it ([ADR-0007](../adr/0007-apps-web-and-game-api.md), section 6). | `ci` |
| MUST-15.3 | The acceptance tests run on every PR against a fresh stack, and they treat the app as a black box over HTTP. | `ci` |

MUST-15.1 is met in mechanism by CODEOWNERS (ADR-0002, appendix A3) and the required
`guard / code-owned` in the `main checks` ruleset. The admin signs off by removing `review:admin` on
the PR's head (ADR-0002, area 2, "Solo-admin approvals"). `tests/acceptance/` stays a control path
under the release gate, so it keeps this per-PR sign-off (ADR-0002, area 2, "Release gate", decision
2).

The setup itself belongs to the M2 GitHub-strategy issue.

### MUST-16 Cheat-attack tests

Mapped to the threat model and the OWASP Top 10 (2025).

Each threat that applies has at least one attack test, and each test fails if the attack succeeds.
These tests _prevent_ cheating and don't depend on the store. _Detecting_ cheating after the fact is
MUST-16.2 to MUST-16.5.

<!-- prettier-ignore -->
| Threat | Attack | Expected result | OWASP 2025 |
| --- | --- | --- | --- |
| T1 | Forged or skewed client clock | Server time decides. Nothing ripens early. | A06 Insecure Design |
| T2 | Client sends a result or a quantity | Rejected (400): the request may carry no result or quantity. The server computes every outcome. | A08 Software or Data Integrity Failures |
| T3 | Replayed or duplicated request | The first answer comes back. Nothing applies twice. | A08 Software or Data Integrity Failures |
| T4 | Concurrent requests racing on one farm | No lost update, no double spend | A06 Insecure Design |
| T5 | Acting on or reading another player's farm | The caller's own farm comes from their sign-in and can't be named: a request that names another farm is refused (400), and nothing is read or changed. A later route that reads another farm (a visit, COULD-10) has its own friend check ([ADR-0007](../adr/0007-apps-web-and-game-api.md), section 3). | A01 Broken Access Control |
| T6 | Claiming someone else's gift, or one gift twice (SHOULD-09's) | Refused | A01 Broken Access Control |
| T7 | Action spam | Over the per-farm rate limit → 429. Nothing committed. | A06 Insecure Design |
| T8 | Malformed or oversized input | 400/413/415/422, no 500, no partial write | A05 Injection, A10 Mishandling of Exceptional Conditions |
| T9 | Alt accounts funnelling goods by gifts (SHOULD-09's) | Capped by friends-only gifting, goods-only gifts and the daily limit | A06 Insecure Design |
| T10 | Editing a log or snapshot row directly in the database | The audit flags the farm | A08 Software or Data Integrity Failures |
| T11 | Taking over a farm through linking: a request that names another player's id or an email, or a linked player's token used on another farm | The farm comes only from the verified token's `sub`. A request that names a player, a farm or an email is refused (400), and a linked player reaches only their own farm. The browser starts the link with PKCE, so a stolen callback code is no use in another browser. | A07 Authentication Failures |
| T12 | Finding out which accounts exist | No game route takes an email, and no response or error body contains one. Only someone who has just signed in to that Google account learns that it already has a farm. | A07 Authentication Failures |
| T13 | Brute-forcing sign-in codes or links | Not applicable: Google sign-in issues no code and no link that the game checks. Recorded so that the threat model shows it was considered. | A07 Authentication Failures |
| T14 | Redirect abuse: a sign-in that returns to an attacker's URL | Site URL and the redirect allow-list are exact URLs, with no wildcards, and the client sends a fixed `redirectTo`. Any other `redirect_to` falls back to the Site URL. | A07 Authentication Failures |
| T15 | Flooding the Auth endpoints (sign-ins, sign-ups, token refresh) | Supabase's per-IP limits answer 429. The game's per-farm limit (T7) is unchanged. | A07 Authentication Failures |
| T16 | Using a session after sign-out | The refresh token is refused at once. The access token lives up to `jwt_expiry` (1 h) and reaches only its own farm ([ADR-0007](../adr/0007-apps-web-and-game-api.md), section 4, accepted trade-off). | A07 Authentication Failures |

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-16.1 | Each threat in T1–T16 that applies has a passing attack test, and the table above is the report's threat model. T6 and T9 belong to SHOULD-09: their tests come with gifting, and while gifting isn't built there is nothing for them to attack. T13 has no test, because it is not applicable. T14's fallback is checked by hand on staging, since CI has no Google provider. | `attack`, `review` (T14) |
| MUST-16.2 | **Audit route**: it rebuilds a farm at a time `t` from its log (`stateAt`) and checks it against the invariants in MUST-14. It refuses a `t` later than server time. | `accept` |
| MUST-16.3 | **Log against snapshots**: replaying a farm's log from its first action gives the same state hash as every snapshot stored for it. A farm where they differ is flagged. Each snapshot is compared under the rules and content it was written with (#31), so a content tuning doesn't flag every farm. | `accept`, `attack` (T10) |
| MUST-16.4 | Editing a log row or a snapshot row directly in the database makes the audit flag that farm (T10). | `attack` (T10) |
| MUST-16.5 | Only an account with the **admin** role can call the audit route. Every other caller gets 403. | `attack` (T5) |

### MUST-17 CI and deployment

CI runs the checks on every PR. The game is deployed on Vercel with Supabase Postgres.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-17.1 | Every PR runs typecheck, lint, unit and property tests, the determinism gate and the acceptance tests against a throwaway Supabase stack inside CI. A red check blocks the merge. | `ci` |
| MUST-17.2 | A release, an approved merge from `main` into `release`, deploys to Vercel production on the production Supabase project, and is tagged `v*`. A merge to `main` deploys to staging. | `ci` |
| MUST-17.3 | Each PR gets a Vercel preview that talks to a separate staging Supabase project. No preview touches production data. | `ci`, `review` |
| MUST-17.4 | Secrets come from environment variables. `.env.example` lists every name with a placeholder value. | `ci`, `review` |

## Must have: evaluation

### MUST-18 One unattended, open playtest

One playtest replaces the two that were planned (admin, 13 Dec 2026, #968). It is unattended (admin,
22 Dec 2026), and open to anyone aged 15 or older with the link (admin, 27 Dec 2026): the admin
sends it to people they know and posts it publicly, and nobody is held to a second visit. People
play in their own time by a deadline, and their data is collected remotely. Each is asked to play,
stay away for at least 2 h and return, so one person can test both the slice and the offline return.
Unattended, it doesn't show what participants think while they play: the game's action log and open
questions about where they got stuck take its place. The protocol, questionnaire and templates are
in [`docs/playtests/`](../playtests/playtest.md).

**Why 2 h, not 8.** The break was at least 8 h until 28 Dec 2026 (admin, #1019; changed before the
link went out). 8 h lowers the chance that people come back, and the game's timers are far shorter:
the longest is 15 minutes, so what a participant starts has normally finished within 2 h. 2 to 6 h
is suggested, and the next day is fine. The results give returns after 2–8 h and after 8 h or more
apart.

**How many participants.** There is no required number, because the admin can't make anyone take
part. The aim is 5 first visits. The test is formative: it looks for usability problems to fix, not
for a score to compare. Nielsen's model ("Why You Only Need to Test with 5 Users", Nielsen Norman
Group, 2000) puts the share of problems one user finds at about 31 %, so 5 users find about 85 % of
them and 3 users about 67 % (1 − 0.69³). The 31 % is an average over Nielsen and Landauer's
projects, and a game with more varied paths can fall below it. What the results may claim at each
number, down to none, is in the protocol, "What counts as a result".

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-18.1 | **Unattended, open playtest**: a public link to the production URL and a deadline. The first visit, about 20 min, follows a short list of goals, ends with starting production that finishes while they are away, and is followed by form 1: consent, SUS and custom questions. The second, at least 2 h later, comes with form 2, which measures whether they can tell from the farm itself what happened while they were away (MUST-07.3) and whether it felt fair, on a short scale. The game's log gives what they did and both visits' times, so the metrics export (MUST-19) covers them. The results are written for the number of people who took part, and say what stays untested. | `playtest` |
| MUST-18.2 | Merged into MUST-18.1 (admin, 13 Dec 2026, #968). It was the offline-return test with 5 participants of its own; the ID stays so earlier references still resolve. Its measure is the second visit of MUST-18.1: whether participants can tell from the farm what happened while they were away, and whether it felt fair (#1053). | — |
| MUST-18.3 | Participants are not on the project, and consent is recorded. A farm's own log is used only with that consent. Notes and answers are kept under a made-up farm name, not a real one. | `review` |

### MUST-19 System metrics

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| MUST-19.1 | **Latency**: p50 and p95 per route, from the `Server-Timing` measurements (load, sim, commit, total), as in the spike. | `metric` |
| MUST-19.2 | **Reconciliation rate**: reconciliations ÷ predicted actions, reported by the client in batches. | `metric` |
| MUST-19.3 | **Unlock curves**: time from farm creation to each Level and tier. They are written to a separate append-only metrics table when an action reaches the Level or tier. That table is telemetry, not farm history, so it doesn't depend on ADR-0001. | `metric` |

## Baseline qualities

These are Musts that apply to every requirement above (settled in #34). They keep their BASE IDs in
`moscow.md` and are never on the cut list. Their thresholds and the checks that enforce them are in
[`CONSTRAINTS.md`](../../CONSTRAINTS.md).

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| BASE-01 | The UI is in English. | `review` |
| BASE-02 | It works in the latest two versions of Chrome, Firefox and Safari, at desktop and phone widths (≥ 360 px). | `ui` |
| BASE-03 | The interface (HUD, buttons, popovers, dialogs, the order board and all text) meets WCAG 2.2 AA. The map scene follows the genre: its animation, the goods' wave and the collect and coin effects included, runs for every player, `prefers-reduced-motion` too (an exception to 2.2.2), with the Game Accessibility Guidelines' basic tier as its reference. No orientation lock. _Narrowed 22 Nov 2026 ([ADR-0010](../adr/0010-game-frontend.md), section 2; #409); motion always on, admin 14 Dec 2026 (#1054)._ | `ui`, `ci`, `review` |
| BASE-04 | Action latency on the deployed stack has p95 < 300 ms. | `metric`, `ci` |
| BASE-05 | A prediction shows within 100 ms of a tap (MUST-12.1). | `ui` |

## Should have

<!-- prettier-ignore -->
| ID | Criterion |
| --- | --- |
| SHOULD-01 | Moved to COULD-10 (#1218): visits need friends, which are now a Should. |
| SHOULD-02 | Every Must crop, animal, good and facility has an asset instead of a placeholder. Every asset that ships is listed in `CREDITS.md` with its author, link and licence. Art made with generative AI is used only where `CREDITS.md` says so, with its source and why (#1238). |
| SHOULD-03 | Locust runs against the **deployed** stack at 200 players and keeps p95 within BASE-04. The results are analysed in `tools/analysis`. |
| SHOULD-04 | Moved to MUST-20 (#1218): keeping the farm across browsers is now a Must. |
| SHOULD-05 | **Farmhands** on crops and animals:<br>• On crop duty, a farmhand harvests and replants (paying the seed price).<br>• On animal duty, a farmhand carries feed from the barn to the troughs and collects products from the pens into the barn.<br>• The player gives each farmhand a duty. It works by a fixed priority with fixed tie-breaks (lowest plot first), inside the simulation and with no randomness.<br>• Speed upgrades shorten a farmhand's working time. The **Foreman** upgrade lets farmhands choose their duty by a fixed priority across the farm.<br>• Farmhands are expensive and unlock late. Each further farmhand unlocks at a higher Level. |
| SHOULD-06 | **Clovers**: a few at every level-up, plus a small seeded chance on each delivered order. A player spends them to skip an order-board refill delay or to finish a job or crop now. They are never sold and never gifted. |
| SHOULD-07 | Moved to WONT-08 (admin, 13 Dec 2026, #1053): the game shows no away summary. The ID stays so earlier references still resolve. |
| SHOULD-08 | Facility **tiers 4–5** (shorter job times and more queue slots only), and the **Collector** add-on for pens, which moves products from a pen into the barn as soon as they're done, if they fit. |
| SHOULD-09 | **Gifting**: send goods to a friend. Its criteria are below. |
| SHOULD-10 | The player can buy **extra plots** on the farm map. Each plot costs more than the one before, and the maximum number of plots depends on Level. _Was MUST-06.1 (#1531)._ |

### SHOULD-09 Gifting

Send goods to a friend (was MUST-08; admin, 17 Dec 2026, #1218). While a farm lives in one browser,
friends and gifts add little, and with throwaway anonymous accounts a gift is itself a way to funnel
goods (T9). The criteria that exist only for gifts moved here with it. Threats T6 and T9 stay in
MUST-16's table, marked as SHOULD-09's.

<!-- prettier-ignore -->
| # | Criterion | Verified by |
| --- | --- | --- |
| SHOULD-09.1 | A player adds a **friend** by sharing an invite link, or its code as a fallback. The other player accepts, and from then on the two are friends both ways. Either side can remove the friendship. There is no player search. _Was MUST-08.2._ | `accept` |
| SHOULD-09.2 | A **gift** can go only to a friend and holds only goods: never coins, never clovers. The goods leave the sender's farm when it is sent. Sending is refused if the sender doesn't hold them. _Was MUST-08.3._ | `unit`, `accept`, `attack` (T9) |
| SHOULD-09.3 | The goods reach the recipient only when the recipient **claims** the gift. A claim is refused if storage can't hold the goods, and the gift stays in the inbox. _Was MUST-08.4._ | `accept` |
| SHOULD-09.4 | Only the recipient can claim a gift, and only once. _Was MUST-08.5._ | `attack` (T6) |
| SHOULD-09.5 | A sender can send at most N gifts per server day, and a recipient's inbox holds at most M unclaimed gifts. Both numbers are per content. Sending is refused at either limit. Gifts don't expire. _Was MUST-08.6._ | `accept`, `attack` (T9) |
| SHOULD-09.6 | A player can see their gift history: what they sent, what they received and what has been claimed. It is read from the gift inbox, so it doesn't need farm history. _Was MUST-08.7._ | `accept` |
| SHOULD-09.7 | A claim's goods come from the gift inbox on the server, never from the client. _Was MUST-11.4._ | `attack` (T2, T6) |
| SHOULD-09.8 | Sending a gift, and claiming one, is written in the same transaction as the farm. No gift is lost or claimed twice, even across a crash. _Was MUST-13.4._ | `accept`, `attack` (T4, T6) |
| SHOULD-09.9 | The spike's concurrency check runs against the real store: 1,000 gift-and-harvest pairs fired at one farm at the same moment, with no lost update. _Was MUST-13.5._ | `accept` |

## Could have

<!-- prettier-ignore -->
| ID | Criterion |
| --- | --- |
| COULD-01 | Two friends can trade goods for goods, and each side's goods move only when both accept. |
| COULD-02 | Supabase Realtime pushes gift arrivals, and live changes during a visit, without a reload. |
| COULD-03 | Skill mini-games earn **clovers**. The server verifies each result by replaying the player's inputs against the seed. |
| COULD-04 | An event-store library replaces the hand-built action log (ADR-0001). The acceptance tests still pass unchanged. |
| COULD-05 | An admin dashboard shows the MUST-19 metrics and toggles feature flags (#1). A CLI script replays one farm's log up to a given sequence number, to reproduce a reported bug. |
| COULD-06 | **Tractor**: equipment that lets a farmhand on crops work a whole field as one task. |
| COULD-07 | Farmhands deliver orders, earning XP and coins and making room in storage while the player is away. |
| COULD-08 | **Production line** add-on: a facility repeats a sequence of recipes the player defines. It replaces Loop on that facility. |
| COULD-09 | **Farm activity history**: the player sees a timeline of their past actions, read from the log ("Tue 14:02, delivered order: 4 bread"). |
| COULD-10 | A player can view a friend's farm (SHOULD-09.1), read-only, as it is at server time. Viewing never writes, and only friends can visit (T5). _Was SHOULD-01 (#1218)._ |

## Won't have (this time)

WONT-01 to WONT-06 as in `moscow.md`, plus **WONT-07**: no play without a connection. Actions aren't
queued offline to be sent later. Queuing them would put predictions on top of predictions, and stamp
actions with times the server can't trust (MUST-11).

**WONT-08** (was SHOULD-07): no away summary, neither since the last action nor since the player
last looked. As in the genre, the farm itself shows what happened while the player was away
(MUST-07.3). A smaller "Welcome back" note with counts was rejected too (admin, 13 Dec 2026, #1053).

## Farm history (after ADR-0001)

During the grill, four requirements waited on #12 because they need farm history. ADR-0001 chose
B100, so the history exists, and they were settled like this:

<!-- prettier-ignore -->
| Requirement | Settled as |
| --- | --- |
| Away summary "since you last looked", across actions | SHOULD-07, now WONT-08 (#1053) |
| Farm activity history, a timeline of past actions | COULD-09 |
| Detecting cheating after the fact | MUST-16.2 to MUST-16.5, threat T10 |
| Replaying a reported bug | COULD-05 (CLI script) |

The grill checked three more and kept them independent of the log:

- what changed since the last action (MUST-07.3), which the farm map shows from the stored farm
  advanced to now, with no summary (#1053);
- the gift history (SHOULD-09.6, was MUST-08.7), which comes from the gift inbox;
- the unlock curves (MUST-19.3), which come from a metrics table.

## Open questions

1. ~~**The browser-test tool**~~ Settled 26 Nov (#44): Playwright, `@playwright/test` pinned
   exactly, in Chromium, Firefox and WebKit ([ADR-0011](../adr/0011-browser-tests.md)).
2. ~~**The rate limit for T7**~~ Settled 4 Dec 2026 (#340), built in #871: 10 actions per farm per
   second, in server config (an operational limit, not content, so no rules-version change), counted
   from the farm's action log inside the commit's transaction; over it, 429 and nothing committed
   ([ADR-0007](../adr/0007-apps-web-and-game-api.md), section 5, "The per-farm rate limit").
3. **The OWASP 2025 mapping** in MUST-16: check it against the published list before the report
   cites it.
4. ~~**Baseline IDs**~~ Settled 7 Nov (#34): BASE-01–05 are Musts in `moscow.md`, keep their BASE
   IDs and are never cut. `CONSTRAINTS.md` holds their thresholds and checks.
5. ~~**The admin role**~~ (MUST-16.5) Settled 4 Dec 2026 (#339), built in #877: the account's
   `app_metadata.role`, which only the admin can set, with `scripts/grant-admin.sh`
   ([ADR-0007](../adr/0007-apps-web-and-game-api.md), section 4, "The admin role").
6. ~~**Replaying old logs after a rules change**~~ Settled 11 Nov (#31): every log row and snapshot
   records its rules version, a replay never crosses a version, and a base snapshot holds the farm
   after its version upgrade ([ADR-0006](../adr/0006-rules-versions-and-replay.md), MUST-13.6,
   MUST-16.3).
7. ~~**Where the state hash lives**~~ Settled 8 Nov (#72): inside the simulation, as a
   pure-TypeScript SHA-256 ([ADR-0003](../adr/0003-simulation-design.md), MUST-10.5).

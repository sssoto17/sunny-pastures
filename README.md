# Sunny Pastures

A cosy farm and bakery idle game for the browser. You plant wheat, feed chickens, bake cookies and
fill orders. At first everything is done by hand; upgrades slowly automate the farm, so more and
more of it keeps working while you are away.

It is a solo bachelor project for the EK PBA Webudvikling programme, running from November 2026 to
January 2027.

## Why it exists

The project asks one question: can the game's rules be written once, as a single deterministic
simulation, and run in both the browser and on the server, so that

- the farm keeps producing while the player is offline,
- the browser and the server always agree on what the farm looks like,
- and a player can't cheat by changing the client,

and how does building it that way change how the game feels to play? The full wording, the scope and
the acceptance criteria are in [`docs/requirements/`](docs/requirements/).

## How it works

```mermaid
flowchart LR
    subgraph browser["Browser"]
        ui["Game UI"]
        simc["sim: predicts the result"]
    end
    subgraph server["apps/web server"]
        api["Game API"]
        sims["sim: decides the result"]
    end
    db[("Supabase Postgres:<br/>action log + snapshots")]
    auth["Supabase Auth:<br/>anonymous sign-in"]
    ui --> simc
    ui -- "action" --> api
    api --> sims
    api --> db
    ui --> auth
```

- **`packages/sim`** holds the game rules: plain TypeScript with no dependencies, given the time and
  the content as inputs, so the same farm and the same actions always give the same result. The
  browser runs it to show an action at once; the server runs it to decide. See
  [ADR-0003](docs/adr/0003-simulation-design.md).
- **`apps/web`** is the Next.js app: the game UI, the game API the browser sends actions to, and the
  persistence. The server owns the clock and checks every action with the sim. See
  [ADR-0007](docs/adr/0007-apps-web-and-game-api.md) and [ADR-0010](docs/adr/0010-game-frontend.md).
- **Supabase** provides Postgres and anonymous sign-in, so a player starts without a sign-up form.
  Each farm is stored as a log of its actions with regular snapshots; offline progress is worked out
  when the player comes back. See [ADR-0001](docs/adr/0001-persistence-model.md) and
  [ADR-0006](docs/adr/0006-rules-versions-and-replay.md).

Every decision record is in [`docs/adr/`](docs/adr/).

## Status

The work is planned as milestones, from the first spike to the hand-in. The
[GitHub milestones](https://github.com/sssoto17/sunny-pastures/milestones) show what is done, what
is in progress and when each is due.

## Getting started

### Prerequisites

- **Node.js 24** (the `engines` field in [`package.json`](package.json)).
- **pnpm**, the version pinned in `package.json`'s `packageManager`, through Corepack:
  `corepack enable`.
- **Docker**, running, for the local Supabase stack.
- **Supabase CLI 2.122.0**, the standalone binary. `pnpm supabase:check` (after the install below)
  confirms the version.

### Install

```bash
git clone https://github.com/sssoto17/sunny-pastures.git
cd sunny-pastures
pnpm install
```

### Start the database

From the repo root:

```bash
pnpm db:start   # starts the local Supabase stack; the first run pulls the Docker images
pnpm db:env     # writes the connection settings to .env, without printing them
pnpm db:status  # lists the stack's URLs again, with every key hidden
```

Use these wrappers rather than the Supabase CLI's own `start` and `status`, which print the local
keys. To start again from an empty database, run `pnpm db:reset` and then `pnpm db:env`. Stopping
the stack, ports and migrations are covered in [`supabase/README.md`](supabase/README.md).

### Run the game

Next.js reads `.env` only from `apps/web`, while `pnpm db:env` writes it at the repo root, so start
the dev server from the root like this:

```bash
(set -a && . ./.env && NEXT_PUBLIC_SUPABASE_URL=$SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_PUBLISHABLE_KEY pnpm --filter @sunny-pastures/web dev)
```

It loads the root `.env` into that one command and gives the browser the two public Supabase
settings it needs; nothing is printed. Open <http://localhost:3000>: a new player is signed in and
gets a fresh farm. A single repo command for this is planned in
[#880](https://github.com/sssoto17/sunny-pastures/issues/880).

The dev server writes an untracked `apps/web/AGENTS.md` (Next.js's notes for coding agents); delete
it before committing, or `pnpm format:md` fails (also #880).

### Run the checks

```bash
pnpm check:fast        # typecheck, lint, formatting and the other quick guards
pnpm test              # unit, UI and database tests, with coverage (needs the stack)
pnpm test:acceptance   # builds the app and runs the black-box API tests against it
```

Which checks run at which stage, and what CI adds, is in [`CONSTRAINTS.md`](CONSTRAINTS.md),
"Stages".

## Repository map

| Path                                    | What is there                                                        |
| --------------------------------------- | -------------------------------------------------------------------- |
| [`packages/sim`](packages/sim/)         | The game rules and content, shared by browser and server             |
| [`apps/web`](apps/web/)                 | The Next.js app: UI, game API and persistence                        |
| [`tests/acceptance`](tests/acceptance/) | Black-box tests of the game API over HTTP                            |
| [`tools/`](tools/)                      | Python tools: the Locust load tests, and later the data analysis     |
| [`supabase/`](supabase/)                | The local Supabase stack's config, migrations and wrapper script     |
| [`docs/`](docs/)                        | Requirements, decision records, diagrams, spikes, reviews and retros |

## Read next

- [`docs/requirements/`](docs/requirements/): the prioritised scope in `moscow.md` and the
  requirement specification in `spec.md`.
- [`docs/adr/`](docs/adr/): the architecture decision records.
- [`GLOSSARY.md`](GLOSSARY.md): what the project's words mean (farm, action, replay, snapshot and so
  on).
- [`CONSTRAINTS.md`](CONSTRAINTS.md): the quality bar and how it is enforced.

For contributors and coding agents:

- [`CLAUDE.md`](CLAUDE.md) (a link to [`AGENTS.md`](AGENTS.md)): how work is done in this repo.
- [`docs/agents/`](docs/agents/): the issue tracker, labels, code style and sandbox notes.
- [`REVIEW.md`](REVIEW.md): how pull requests are reviewed.

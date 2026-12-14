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
    api -- "verifies the player" --> auth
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
- **Supabase CLI**, the standalone binary, at the version `pnpm supabase:check` asks for (run it
  after the install below; [`supabase/README.md`](supabase/README.md) has the details).

### Install

```bash
git clone https://github.com/sssoto17/sunny-pastures.git
cd sunny-pastures
pnpm install
```

### Start the database

From the repo root, once:

```bash
pnpm db:start   # starts the local Supabase stack; the first run pulls the Docker images and applies the migrations
pnpm db:env     # sets the game role's password and writes the connection settings to .env, without printing them
```

After that, `pnpm db:start` alone brings the stack back, after a restart of the machine or of
Docker: the database, its role's password and `.env` all keep. Run `pnpm db:env` once in each
worktree; every worktree shares the one stack and gets the same password, so no folder's run breaks
another's `.env`. `pnpm db:reset` wipes the database and applies the migrations and the seed again;
run it when `main` brings a new migration (a database the stack kept can miss it, and
`GET /api/farm` then answers 503). It sets the role's password again itself, so `.env` stays valid.
`pnpm db:status` lists the stack's URLs, with every key hidden.

Use these wrappers rather than the Supabase CLI's own `start`, `status` and `db reset`, which can
print the local keys. Stopping the stack, ports and migrations are covered in
[`supabase/README.md`](supabase/README.md).

### Run the game

From the repo root, with the stack running (`pnpm db:start`):

```bash
pnpm dev
```

It first checks that the stack is running and that `.env`'s `DATABASE_URL` signs in; when either is
missing, it names the step to run (`pnpm db:start` or `pnpm db:env`) and starts nothing. It hands
the dev server the settings in the root `.env`, gives the browser the two public Supabase settings
it needs under their `NEXT_PUBLIC_*` names, and prints no value
([`scripts/dev.sh`](scripts/dev.sh)). Open <http://localhost:3000>: a new player is signed in and
gets a fresh farm. `http://127.0.0.1:3000` works too; any other address, such as the "Network" one
the dev server prints, stays on "Loading your farm…" unless you add it to `allowedDevOrigins` in
[`apps/web/next.config.mjs`](apps/web/next.config.mjs). Stop the server with Ctrl+C.

A hydration warning on `<html>` in the dev overlay means something outside the app changed `<html>`
before React hydrated it. The app sets that element's class only in the root layout, a server
component, so the server's HTML and what React renders on the client carry the same font classes
(#1042). The overlay cuts the server's line (`-`) short with `...`, so an extra class looks like it
is on the client's line (`+`). Type `document.documentElement.className` in the browser console to
see the extra class: its name points at what added it, such as a browser extension (some run in
private windows too) or the browser's own page translation. Turn that off for `localhost` rather
than adding `suppressHydrationWarning` to the layout.

### Run the checks

```bash
pnpm check:fast        # typecheck, lint, formatting and the other quick guards
pnpm test              # unit, UI and database tests, with coverage (needs the stack)
pnpm test:acceptance   # builds the app and runs the black-box API tests (needs the stack)
```

Which checks run at which stage, and what CI adds, is in [`CONSTRAINTS.md`](CONSTRAINTS.md),
"Stages".

### Editor setup

VS Code offers the
[Tailwind CSS IntelliSense](https://marketplace.visualstudio.com/items?itemName=bradlc.vscode-tailwindcss)
extension when you open the repo ([`.vscode/extensions.json`](.vscode/extensions.json)). The
committed [`.vscode/settings.json`](.vscode/settings.json) lists `tv` in
`tailwindCSS.classFunctions`, so completions, hover previews and linting work on the classes in
every string inside a `tv({...})` call (`base`, `slots`, `variants`, `compoundVariants`), as they do
in `className`. Class strings kept in a constant outside the call get none of it. The extension
finds the Tailwind v4 entry, `apps/web/src/app/globals.css`, by itself.

## Repository map

<!-- prettier-ignore -->
| Path | What is there |
|---|---|
| [`packages/sim`](packages/sim/) | The game rules and content, shared by browser and server |
| [`apps/web`](apps/web/) | The Next.js app: UI, game API and persistence |
| [`tests/acceptance`](tests/acceptance/) | Black-box tests of the game API over HTTP |
| [`tools/`](tools/) | Python tools: the Locust load tests, and later the data analysis |
| [`supabase/`](supabase/) | The local Supabase stack's config, migrations and wrapper script |
| [`docs/`](docs/) | Requirements, decision records, diagrams, spikes, reviews and retros |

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

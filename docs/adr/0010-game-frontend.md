---
status: proposed
---

# Game frontend

M4 ("Playable slice live", due 29 Nov 2026) needs the first player-facing UI on top of the sim and
the game API: a farm map, the slice's actions (wheat → chicken feed → eggs → cookies), the order
board and the return after time away. This ADR records how that UI is rendered, which accessibility
bar it meets, its libraries, its client state and sync, its design system and where its art comes
from. Each section names the pattern, the choice and the alternatives considered.

## How this was decided

The direction (mood, palette, fonts, interactions, art source) came from the prep in
[#128](https://github.com/sssoto17/sunny-pastures/issues/128) and the meeting with Dannie on 19 Nov,
recorded in the [outcomes comment on #127](https://github.com/sssoto17/sunny-pastures/issues/127).
The reopened items and the stack were grilled with the admin on 22–23 Nov in an attended
`/wayfinder` session, charted as
[Wayfinder: M4 Playable slice live](https://github.com/sssoto17/sunny-pastures/issues/589):
[Map rendering](https://github.com/sssoto17/sunny-pastures/issues/408) and
[Accessibility bar](https://github.com/sssoto17/sunny-pastures/issues/409) hold the resolutions;
[Reconsider Zero](https://github.com/sssoto17/sunny-pastures/issues/410) holds the sync question,
moved to M5. The research behind the libraries is `docs/spikes/frontend/options.md` (PR #412).
Sections 4a, 6a and 6b and the 13 Dec amendments come from the
[frontend architecture review](https://github.com/sssoto17/sunny-pastures/issues/1002), grilled with
the admin on 10–13 Dec after a Fallow and Modern Web Guidance pass; Q1–Q10 are its questions.

## Settled direction (19 Nov, carried in)

- **Mood:** an isometric cartoon farm, calm and minimal: a field that runs past the screen (#950,
  amended 7 Dec; it was a board game on a kitchen table).
- **Palette and type:** Harvest linen; Fredoka for headings, Nunito for body text.
- **Map:** fills the screen; scroll wheel or pinch to zoom, drag to pan, with buttons and keys as
  alternatives. Amended 7 Dec (#950): the world is bounded, the lots' footprints plus a 3-tile grass
  margin, and the camera is clamped to it: the smallest scale fills the part of the screen the HUD
  leaves visible with the world, and the pan keeps that part inside it, so the field's edge never
  shows except behind the HUD, and a lot at the edge can still be brought out from under it. Amended
  16 Dec (#1040): the world is the box around the footprints as drawn plus a tile and a half of
  grass, since the rectangle around the 3-tile range left its corners empty; the smallest scale is
  the one at which the whole world fits the visible part, or 0.6 where that is larger, as on a phone
  held upright; a side with room to spare centres the world, and the ground is drawn past it, so the
  field's edge still never shows. The grid is 128 × 74 px, a 1.73:1 diamond, because that is the art
  pack's 768 × 444 grass tile at 1/6, so the ground and the sprites line up with no resampling of
  the tile's shape. Pattern: a clamped camera, one constraint (`clampView`) applied to every next
  view in the one setter the gestures, keys, buttons and resizes share, and a ground drawn as one
  repeating CSS background rather than a node per tile. Rejected: an unbounded field with the camera
  free (the art has no edge to show, and the player could pan into nothing), and keeping the drawn
  slab on the tablecloth (it shows the world's edge), and, since #1040, a smallest scale at which
  the world fills the visible part (a wide screen could not zoom out to the whole farm). Amended 16
  Dec 2026 (#1132's Resolution; #1177): desktop keeps the wheel, the buttons and the keys; a phone
  (a coarse pointer under 700 px wide or 500 px tall) has no map buttons and zooms by pinch and by a
  double tap on the grass, so a tablet or a narrow desktop window keeps its buttons and no screen is
  left without a way to zoom. A press on the grass becomes a drag 4 px from where it began, and the
  closed hand shows only while a drag moves the map. Amended 16 Dec 2026 (#1206): a press on any
  piece is a tap or a drag too: under 4 px the piece acts; past it the map pans, and the piece drops
  its pressed look and does nothing; a pinch from pieces opens nothing. A ripe plot keeps its drag
  for the swipe. The map hears presses in the capture phase, since a React Aria button stops its
  own, and cancels the piece's press with a `pointercancel` from the element pressed, which closes a
  building's hover card and long press too.
- **Interaction:** tap a lot for a status popover; its button opens a dialog for actions. Finished
  goods wait beside the building that made them and are collected with a tap. Plots act on the tap
  itself (#1091, admin 14 Dec 2026): an empty plot's tap opens a strip of crop bubbles, and a tap on
  a bubble plants it; a ripe plot's tap harvests it, with no popover; only a growing plot opens a
  status popover, its time left on a Meter. A drag from a bubble plants every empty plot it passes,
  and a swipe harvests every ripe plot it passes, one action per plot; a tap does each, so no plot
  needs the gesture (WCAG 2.5.7). Opening a plot never pans the map; only keyboard focus does.
- **Return:** attention cues on the map instead of a pop-up, and no away summary (dropped, #1053).
  Levelling up is the one dialog that opens by itself. _Changed 16 Dec 2026 (#1178):_ a ripe plot's
  cue is its picture and its hop, with no badge over it; finished goods wait in a token (#1054).
- **Buying:** pens and facilities are bought on predefined lots, each shown for sale as a dashed
  outline of its footprint with rounded corners (#950, #1240). A locked lot is only a faint outline,
  and a tap says which Level opens it. A lot you can buy at your Level shows a ghost of its building
  and a "Buy · price" tag under its front corner. A tap on the lot or the tag opens an offer
  downward from the tag: what the lot makes and Buy, which sends `buyPen` or `buyFacility`, and the
  map pans the lot up to keep it in view above the offer (#1288). Drag-and-drop placement is a
  stretch goal.
- **Art:** LeviArt's Isometric Cartoon Farm and Cartoon Farm Items Pack; files kept out of git; a
  person draws every final pixel (AI only for ideas and reference).

## 1. Rendering: a DOM map, with canvas as the upgrade path

**Decision (admin, 22 Nov).** For M4 the farm map is DOM. One container fills the viewport and its
content moves by a CSS `transform` (`translate` + `scale`). Each lot is an absolutely positioned
React Aria `Button` holding its isometric sprite, stacked back to front by `z-index` from its
coordinates in a lot table. WONT-02 stands for M4.

- **Why:** the slice has about 10 map objects, well within what the DOM handles; hit-testing, focus,
  labels and popover anchors come with React Aria; every interaction is testable in `ci / test`, so
  the gameplay tickets can be factory-ready; no new dependency. The isometric look comes from the
  art, not the renderer.
- **Upgrade path:** once M4's goal is met, canvas is reconsidered when the map's sprite count or
  scene effects need it, behind the same map component interface. The client store (section 4) can
  be read outside React, as a render loop needs.
- **Rejected for M4:**
  - **Our own Canvas 2D renderer** (Dannie's suggestion: Phaser's approach without Phaser): a
    camera, isometric depth sorting, hit-testing, device-pixel-ratio handling, a hidden DOM layer
    for keyboards and screen readers, and DOM popovers over canvas coordinates. CI can't see pixels,
    and it would put 2–3 tickets on the critical path before any gameplay.
  - **PixiJS:** the heaviest dependency in the spike; its accessibility layer places focusable
    `<div>`s but has no roles or states.
  - **Konva:** the same trade-off as PixiJS on 2D canvas, with no documented accessibility layer.

### Hit areas (#1207, 17 Dec 2026)

Each lot's hit area was its tile's diamond (#699), since square pictures covered the plots behind
them; with the real art, a roof or a sail that stands above its tiles took no press. The rule now is
what you see is what you hit:

1. A building, the barn, the order stall and a pen take the pointer on their tiles and on their
   picture's visible pixels (alpha of half or more).
2. Where two overlap, the visible pixel of the piece drawn in front wins. A picture's see-through
   pixels and a bare tile never take a press from a piece visible there.
3. A plot's tile is always its own, also under a tall crop from the plot in front, so the swipe
   keeps its aim (#699, #1091); a building in front that covers it still wins. A crop's pixels count
   for its plot only off every other plot's tile.
4. A lot for sale keeps its diamond, and its price tag, in its button, counts too. Decorations take
   no pointer events.
5. A lot's **parts** (#952, 17 Dec 2026), props it owns that compose it, count as its picture: a pen
   (the pack has no pen building) takes the pointer on its tiles and on its parts' visible pixels,
   so does the dairy, built from LeviArt's props (#1497), and the order stall on its basket's too.
   With the art set, a pen and the dairy draw their parts in place of their placeholder. Their other
   decorations still take none. A pen's sack or haystack that comes with a trough upgrade (#1241)
   is a part only once it shows.

- **Pattern:** the browser stays the hit tester. Each picture is loaded once with `crossOrigin`, its
  alpha read from a canvas into a mask of 4 px squares (`map/hits.ts`, `map/board.ts`), and the mask
  becomes a `clip-path: path()` on a box inside the lot's button, under the tile's box; the picture
  itself takes no pointer events. The lots' own stacking then gives rule 2, and hover, the cursor,
  React Aria's press, the drag's capture-phase handler (#1206) and the swipe's `elementFromPoint`
  all follow without code of their own. A plot's crop mask drops the squares over other plots' tiles
  (rule 3); a tile drops the squares where a piece behind it shows, through a small store of the
  pictures' shapes on the map (rule 2). A part draws among the decorations, at its own depth, while
  its mask's box sits in its lot's button, so the lot's stacking decides its presses as for a
  picture (rule 5); it is read at the size it is drawn, mirrored if flipped, and reported to the
  store under its own key. Rejected: a pen drawn as one picture made of its parts, which would stack
  every part at the pen's depth among the props round it. Nothing is read on a pointer move. The
  swipe finds a plot by its tile, as before; where a building in front visibly covers a plot's tile,
  the swipe meets the building there, as a press does (rule 3).
- **Fallback:** a picture that can't be read (a failed load, no canvas, a refused canvas) leaves its
  lot with its tile's diamond, and nothing throws. Placeholders are read too, so CI tests the rule
  on them. Every sprite loads with `crossOrigin`, so a copy cached without it never taints the
  canvas; the art host must answer with `access-control-allow-origin` (staging's does, `*`), or the
  art fails to load and its placeholder shows (#1036).
- **Rejected:**
  - **Hit-testing in code** from the map's capture-phase handler: the browser's hover, cursor,
    facility's hover card and `elementFromPoint` would all need to be re-created and kept in step.
  - **`clip-path` or `pointer-events` on the `<img>` itself:** its box is in the picture's natural
    px under a scale, and a plot's tile must sit above its own crop for the swipe.
  - **A mask image (`mask-image`):** it hides pixels but doesn't stop them taking the pointer.
  - **Reading a pixel on each pointer move** (`getImageData` at the point): work on every move, and
    no answer for `elementFromPoint`.

## 2. Accessibility bar: WCAG for the interface, the genre for the map

**Decision (admin, 22 Nov, after Dannie's advice to follow the genre).** BASE-03 is narrowed:

- **WCAG 2.2 AA applies to the interface:** the HUD, buttons, popovers, dialogs, the order board and
  all text. The axe gate and the review row in `CONSTRAINTS.md` stay.
- **The map scene follows the genre's conventions.** Ambient animation (swaying wheat, pecking
  chickens) is allowed and runs for every player: a recorded exception to 2.2.2 (Pause, Stop, Hide)
  for the map scene. _Changed 14 Dec 2026 (admin, #1054):_ the map's motion is always on, with no
  reduced-motion version: the goods' wave loops while goods wait, and the collect flight, the "Barn
  full!" line, the coin fountain and the count-up play under `prefers-reduced-motion` too. What the
  motion shows is also in words: the token's name and the announcements. Until then the map stilled
  under `prefers-reduced-motion` and attention cues rested after a few pulses. _Changed 22 Dec 2026
  (admin, #1439):_ the camera's glides to a lot run under `prefers-reduced-motion` too. _Changed 23
  Dec 2026 (#1486):_ so does the level-up's crate, which plays once and says the Level in words.
- **Reference for the map:** the Game Accessibility Guidelines' basic tier (no time pressure,
  alternative inputs for pan and zoom, no information by colour alone).
- **No orientation lock in M4.** iOS Safari can't lock orientation (`screen.orientation.lock()`
  needs fullscreen), so a browser "lock" could only be a rotate overlay, which blocks play and fails
  1.3.4 (technique F100). The DOM layout works in both orientations. A lock is reconsidered with the
  canvas upgrade or a native wrapper.
- **Rejected:** WCAG 2.2 AA for everything, unchanged (fights the genre on motion, for no player
  gain); dropping WCAG for game guidelines only (the interface is a web UI people read and tap, and
  the axe gate already guards it).

## 3. Libraries

Pinned exactly; each was the newest release at least 7 days old on 22–23 Nov (`minimumReleaseAge`)
and has no install scripts. Approved by the admin, one by one.

<!-- prettier-ignore -->
| Package | Pin | Use | Alternatives considered |
| --- | --- | --- | --- |
| `react-aria-components` | 1.22.1 | Headless primitives: buttons, popovers, dialogs, meters, toasts | Base UI (runner-up), Radix; styled kits (fight the look, 150–330 kB) |
| `zustand` | 5.1.0 | The client store (section 4) | `useReducer` + context; our own `useSyncExternalStore` store |
| `lucide-react` | 1.73.0 | Interface icons only (close, zoom, coins); goods come from the art | Phosphor (no release since May 2025) |
| `tailwindcss` + `@tailwindcss/postcss` | 4.3.5 | Design tokens in `@theme`, utility styling | CSS Modules + custom properties (spike's first pick: no dependency, slower to write) |
| `tailwind-variants` | 4.0.2 | Component variants keyed on props (section 6) | hand-written class maps; `cva` |
| `jsdom` (dev) | 31.0.1 | DOM for the `ui` Vitest project | `happy-dom` 21.0.4 (lighter, less complete where React Aria's popovers and pointer events need it); Vitest Browser Mode (a browser in `ci / test`; not chosen, see [ADR-0011](0011-browser-tests.md), section 2) |
| `@testing-library/react`, `@testing-library/dom`, `@testing-library/user-event` (dev) | 16.3.3, 10.4.2, 14.6.10 | Component tests by role and name | — |

- **Fonts:** Fredoka and Nunito through `next/font` (built into `next` 16.4.6), no package.
- **Not in M4:** `motion` (14.14.0 was the candidate). Ambient animation and cues are CSS keyframes;
  the "fly to storage" collect animation is stretch work, and Motion waits for it.
- **No HTTP client:** native `fetch` behind the typed wrapper in section 5. Axios was rejected: a
  dependency for what `fetch` and one function do.

## 4. Client state: an observable store (Zustand)

**Pattern:** an **observable store with selectors**. Components subscribe to the slice of state they
show, so the clock tick doesn't redraw the whole farm.

The store holds the last **confirmed** farm envelope from the API, the **pending** actions (sent,
not yet answered, each with its idempotency key), the clock's `now`, a load `status` and the last
refusal. The **predicted** farm is derived: the confirmed state with each pending action applied in
order, then advanced to `now` with the shared sim (`createSim(sliceContent)`). An action is applied
to the prediction synchronously, as a plain state update, never inside a transition (BASE-05). The
farm's time is `max(Date.now(), confirmed.at)`, so it never runs backwards (MUST-11.3). Offline
return falls out of this: a farm loaded after time away is advanced to now on load, with no extra
request.

- **Chosen: Zustand** (admin, 23 Nov): maintained, about 1 kB, no dependencies; selectors limit
  re-renders; readable outside React for the canvas upgrade; the sim's state is plain JSON.
- **Rejected:** `useReducer` + context (no dependency, but every tick re-renders every consumer,
  eating into BASE-05's 100 ms on a phone); our own store on `useSyncExternalStore` (the same
  pattern in about 30 lines, but ours to test and maintain, against the admin's rule to prefer
  maintained dependencies).

**Amended 13 Dec (#1002, Q2, Q3).** The review found the whole `StoreApi` passed as a prop, two
callers of `setState`, and `Game` subscribed to `predicted` (a new object every 1 s tick) and to
`now`, so the map and every lot re-rendered each second, against this section.

- **Store access (Q2):** `Game` provides the store through React context; components read it with a
  bound `useFarm(selector)` hook and write only through the store's named actions. No component
  calls `setState`, and no component takes the store as a prop. _Pattern:_ provider plus facade.
  _Rejected:_ a module singleton (shared across tests and server requests); the store as a prop
  (prop drilling, and an open write surface).
- **The clock (Q3):** selectors are memoised on farm slices, which keep their identity across ticks,
  never on the whole farm; only clock leaves (`<TimeLeft>`) read `now`; a re-render test pins it.
  _Pattern:_ fine-grained subscriptions. _Rejected:_ hand-placed `React.memo` and `useMemo`; React
  Compiler (a new plugin, and no help while selectors return new objects).

## 4a. Derived values: a presentation model per feature

**Decision (admin, 13 Dec; #1002, Q1).** The review found three components that create their own sim
and dry-run actions in render, and `map/sale` and `orderBoard/goods` restating rules by hand.

- The values a feature shows are derived in a pure `view.ts` beside its component, read through
  memoised selectors (section 4).
- "Can I do X" is answered by one shared sim check in `src/client/`; no component creates a sim or
  restates a rule.
- Components only render.

**Pattern:** Presentation Model. **Rejected:** every derivation as a store selector (one wide module
that changes with every UI ticket); deriving in render (today's three sims and restated rules).

## 5. Sync module: one seam for the server

**Pattern:** a **gateway** module. All server calls live in `src/client/session/` and
`src/client/api/`; nothing else in the client calls `fetch` or Supabase.

- `session/`: one browser `supabase-js` client (already a dependency, ADR-0007 section 4), default
  browser persistence (MUST-09.2), anonymous sign-in on first use (MUST-09.1). The token travels as
  `Authorization: Bearer` (ADR-0007 section 4, Q1). First use means Auth has no session and no
  error, and the tab has never held one: when `getSession()` reports an error, as an expired session
  whose refresh failed does, the session retries 3 times (0.5, 1 and 2 s apart), then gives no token
  and the player sees "try again". It never signs in over a stored session, since an anonymous
  player has no way back to the old farm (#882).
- `api/`: `loadFarm()` and `sendAction(...)` over native `fetch`, resolving to a result union keyed
  on ADR-0007's `ErrorCode`, never throwing on an HTTP error. A 401 refreshes the token and retries
  once; `busy`, `internal` and network failures retry with the same idempotency key, bounded; a
  `refused` (422) rolls the prediction back and shows why: the rolled-back prediction's own refusal,
  phrased by `components/words/`, or that the farm had changed when it still takes the action (the
  server's sentence names content ids; #1052).
- **Shared contract types:** `ErrorCode`, `ErrorBody`, `FarmEnvelope` and `Answer` move to
  `apps/web/src/contract/` (types only), imported by both `server/http` and the client, so the
  client never imports server code.
- **Why a seam:** [Reconsider Zero](https://github.com/sssoto17/sunny-pastures/issues/410) is
  decided in M5. If Zero wins, it replaces this module, not the screens.
- **Rejected:** calling `fetch` from components (couples every screen to the contract); Axios
  (above).

## 6. Design system: a seam between structure and styling

**Decision (admin, 22 Nov).** Component styling is separate from the application's structure and
logic, so neither waits for the other.

- **The `components/ui` seam:** `apps/web/src/components/ui/` wraps React Aria in a small set of
  primitives (Button, IconButton, Badge, Popover, Dialog, Panel, Meter, Toast) whose **variant props
  are fixed up front** (`variant`, `size`, `tone`). The structure tickets use only these and set no
  styles; the primitives expose their props as `data-*` attributes. Positions on the map are
  computed, so they are inline `style`.
- **The design-system strand** fills the same wrappers with `tailwind-variants` styles, in place,
  with no signature change: tokens first (Harvest linen colours, a type scale with Fredoka and
  Nunito, spacing, radii, shadows, motion with a reduced-motion rule), then the primitives, then a
  pass over the game screens. Its tickets are Manual: CI can't judge looks.
- **Design tooling:** Impeccable (`pbakaus/impeccable`, Apache-2.0) for `PRODUCT.md`, `DESIGN.md`,
  critique, polish and audit, with its design hook; and the Modern Web Guidance skill. Impeccable's
  live-mode Apply can start `claude` with `bypassPermissions`, so it runs with
  `IMPECCABLE_LIVE_COPY_AGENT=chat`. Impeccable's `detect` in CI is a `.github/` change, left to the
  Tooling backlog.
- **Rejected:** styling inside each screen ticket (every factory ticket would carry design judgement
  CI can't check, and the screens would wait for tokens); a styled component kit (fights the cosy
  look).

**Amended 13 Dec (#1002, Q5, Q7).** The review found about 130 raw class strings in features, 17
arbitrary values, a `Meter` built again outside `ui`, and `tv()` on 5 of 12 style entries.

- **Atom vs feature (Q5):** an atom is game-agnostic: it knows no sim, store, content or
  `components/words/`. It is named in `DESIGN.md`, even with one user. A new look is a variant
  through an approved atom change, never a local copy in a feature. _Rejected:_ an atom only at its
  second user; game-aware atoms (they would break the seam above).
- **Variants and tokens (Q7):** atoms own colour, type, shadow, radius and motion through `tv()` and
  the tokens (`tv/lite` stays: callers never pass classes). Features use layout utilities only. No
  arbitrary `[...]` values outside `ui`; computed map positions stay inline `style`. A new token
  needs the admin's approval. So structure tickets now set layout utilities, though still no other
  styles (amending "set no styles" above). This is doc-only for now (Tooling is frozen); a lint
  check may come from the Tooling backlog. _Rejected:_ layout primitives (`Stack`, `Cluster`, …)
  now; loose styling.

## 6a. Platform features

**Decision (admin, 13 Dec; #1002, Q9),** from Modern Web Guidance (`dialog`,
`position-aware-tooltips`, `size-aware-styling`, `same-document-transitions`):

- **Container queries** for component-level layout (Baseline widely available).
- **React Aria stays for overlays.** Native `<dialog>`, `popover` and anchor positioning are
  reconsidered later: `closedby` and anchored-arrow flipping have limited support.
- **Motion is CSS:** `@starting-style`, with the reduced-motion rule (section 6).
- **No view transitions on action paths:** BASE-05 applies actions outside transitions (section 4).
- **Native `<details>`** where a disclosure fits.

## 6b. Patterns the builds drop, and the migration

**Decision (admin, 13 Dec; #1002, Q8, Q10).**

- **Dropped (Q8):** everything sections 4, 4a, 6 and ADR-0005 sections 1 and 2 replace; effects that
  derive or copy state (effects only sync with the outside world: the DOM, timers, `localStorage`,
  focus); state-as-signal focus handshakes; the `hudinset` window event (a `Game`-scoped layout
  context instead); hand-built ids (`useId` instead); module-global caches; the standalone
  `loadFarm` and `sendAction` exports that only tests use.
- **Migration (Q10):** the foundations first, each keeping behaviour (#1014 to #1017); then each
  component build migrates its own feature. _Pattern:_ strangler. _Rejected:_ a big-bang refactor;
  the new structure for new code only.

## 6c. The pen animals' walk: a route as data, played by CSS

**Decision (#1321, 22 Dec 2026).** Each animal on a pen's stage has a **route**: a closed loop, a
minute or more long, of rests and walks between points in its own patch of the pen. A pure, seeded
function makes it (`map/route.ts`), and the `Walker` atom plays it as CSS keyframes: `translate` for
the place, `z-index` for the feet's depth, and custom properties that tell the SheetSprite inside
which sheet shows and which way it faces.

- **Pattern:** precomputed (baked) animation: a pure generator makes the path as data, and a
  declarative player, CSS, runs it. The browser owns the clock, so no tick reaches React or the
  store, and the tests check every point of a route without a layout.
- **One timeline.** Place, depth, sheet and facing play on one element, and the picture inherits the
  last two. It can remount (the squash as feed lands does that) and still match the walk.
- **Depth.** The herd draws at its lot's depth, so every patch stays in the band of `col + row`
  between the props under the herd and those over it (#1320), but where the admin's layout of 25 Dec
  2026 says otherwise (#1241): cow 2 walks behind the band, and some animals draw over a prop they
  stand behind. `z-index` orders the animals among themselves. A patch is convex, so a straight walk
  never leaves it.
- **Room.** Each animal has a patch of its own, and a pen's patches keep a body's width between
  them, so no two animals ever cover each other (admin, 22 Dec 2026: they stood too close). Since
  #1241 (admin, 25 Dec 2026) two pairs may, the nearer in front: chickens 2 and 5 by about a fifth
  of their height, and cows 2 and 3 by about a third. The cost is shorter walks. Rejected: one area
  shared by the pen's animals, as first built (nothing keeps two apart); routes planned together on
  one clock so that they avoid each other (longer walks, but a planner with dead ends, for a pen
  with room for three cows side by side).
- **Speed.** A walk is timed by its stride, the px walked while the walk sheet plays once, so the
  feet keep to the ground when the sheets' one speed is tuned (#1364).
- **Rejected:** a `requestAnimationFrame` loop that moves each animal every frame (needs an
  exception to "CSS for motion", and runs script on every frame); a Web Animations API timeline (the
  same keyframes behind an effect and a ref, for a seek or pause nothing needs); fixed hand-drawn
  paths (each new spot, animal or pen needs drawing again, and nothing proves they stay clear of the
  parts).

## 7. Assets: placeholders in git, sprites from a bucket

**Decision (admin, 22 Nov).** The art packs may be used in a game but their files may not be shared,
and the repo is public.

- A **sprite manifest** (`src/client/sprites/`) maps each content id to a file name. `spriteUrl(id)`
  returns the real sprite, `NEXT_PUBLIC_ART_BASE_URL/<name>.webp`, when that variable is set, and
  the placeholder `public/sprites/placeholder/<name>.svg` when it isn't (#943; since #1035 the art
  is WebP, not PNG).
- An entry may also carry a `scale`, the factor the map draws its real art at; it defaults to 1/6,
  which fits LeviArt's packs to the grid. The WebP exports are the same pixel size as the pack
  exports, only converted, so the default is unchanged by the format (#1067). A pack with its own
  pixel scale sets it per sprite (#951); none does since the dairy is built from LeviArt's props,
  its picture the storehouse among them (#1497). Pattern: a table-driven default with a per-entry
  override. Rejected: a separate table of scales by id (a sprite's facts in two places); an anchor
  offset per entry, since every sprite so far stands bottom centre on its footprint's front corner.
- **Placeholders** are simple hand-written SVGs in the palette, committed. CI and the factory always
  run on them, so no ticket waits on the art and no secret enters the build.
- **The real sprites** are exported by the admin from the packs and uploaded, those files only, to a
  public Supabase Storage bucket. Players download them as from any deployed game; the pack files
  and PSDs never leave the admin's machine. Every pack that ships is credited in `CREDITS.md`.
- **Decorations** (#1179, admin 16 Dec 2026): the map's roads, trees, stones and props are scenery,
  not sprites, so they skip the manifest and have no placeholder. `findArtUrl(path)` serves a file
  from the bucket's `roads/` and `props/` folders by its own path, and a decoration whose art is
  unset or fails to load draws nothing, so CI and the factory, on placeholders, see the map as it
  was. Road pieces are named from their same-surface neighbours by one pure function
  (`map/decorations.ts`), so no file name is typed. Pattern: a table of placements with a derived
  file name. Rejected: a manifest entry per piece and prop (forty ids for pictures that change no
  rule, and a placeholder for each that would clutter every test screenshot); a placeholder drawn
  for missing art (the map would look broken wherever the admin hasn't uploaded a piece yet).
- **Rejected:** a build-time download from a private store (a secret, a build step, and a build that
  breaks when the store is down); a private repo as a git submodule (fights the factory's sandbox,
  and a second repo to look after).

## 8. Zones

`.fallowrc.jsonc` gains `contract` (types only), `client` (allows `contract`, `sim`) and
`components` (allows `client`, `contract`, `sim`); `pages` also allows `components` and `client`;
`http` allows `contract`. Nothing in the browser's zones can import `src/server/**`.

## Consequences

- WONT-02's note in `moscow.md` records the canvas upgrade path; BASE-03 is reworded in the spec and
  its review row in `CONSTRAINTS.md`.
- The build tickets sit under #127: a Manual foundation ticket (dependencies and config),
  factory-ready structure tickets, and Manual design-system tickets, ordered by native blocking on
  the M4 map.
- M4 goes live on staging only; production by `v*` tag moved to M7
  ([CI: production deploy by v* tag](https://github.com/sssoto17/sunny-pastures/issues/590)).

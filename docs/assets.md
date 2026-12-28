# Game assets

Candidate art packs for SHOULD-02 (free game assets instead of placeholder UI). Art made with
generative AI is used only where [`CREDITS.md`](../CREDITS.md) says so, with its source and why
(#1311). Assets that end up in the game are credited there.

Source: a deep-research run on 2026-10-26 that covered several cosy-game themes. This list keeps the
packs that fit Sunny Pastures' farm and bakery. Licences are as reported then and have not been
rechecked; check each pack's page before using it.

Last changed: 2026-12-28.

## Chosen for M4

Decided 19 Nov 2026 (meeting with Dannie, #127) and 22 Nov (ADR-0010, section 7):

- **Art:** LeviArt's Isometric Cartoon Farm and Cartoon Farm Items Pack (GameDevMarket). Missing
  buildings are adapted by hand from their PSDs; a person draws every final pixel.
- **Kept out of git:** the admin exports only the sprites the game uses and uploads them to a public
  Supabase Storage bucket, whose base URL is `NEXT_PUBLIC_ART_BASE_URL`. The pack files and PSDs
  stay on the admin's machine. The admin checks that the licence allows the game to serve the
  exported sprites before uploading. Each export is `<name>.webp`, one per `spriteManifest` entry
  (#943), converted to WebP (#1035). Since the v3 export (#1274, 20 Dec 2026) each is 1/3 of the
  pack export's width, in the bucket's `v3/` folder, and the map draws it at 1/2: the same size on
  the map from a ninth of the pixels. The dairy is built from the map's props (#1497). Before v3,
  the exports were the pack export's size, drawn at 1/6 (#1067). Locally, `pnpm dev` serves a folder
  of them from outside the repo when `.env` sets `LOCAL_ART_DIR` (`.env.example`).
- **The bucket's folders:** since 28 Dec 2026 the art is served from `v4/`, the same exports sorted
  into folders. `apps/web/src/client/art/files.ts` says which file each picture is, and the code
  names the version's folder itself, whichever one `NEXT_PUBLIC_ART_BASE_URL` ends in, so code and
  art switch together. `v3/` stays as it is for older deployments. A local folder needs the same
  layout.
- **Favicon** (#1366): two square PNG exports of the pack's tractor, in the bucket: `favicon-64.png`
  (64 × 64, the browser tab), with a transparent background, and `favicon-180.png` (180 × 180, the
  Apple touch icon for home screens), on solid linen (`card`). With the variable unset, the page
  links the hand-drawn `favicon.ico` and `icon.svg` in `apps/web/public/`.
- **Placeholders** in `apps/web/public/sprites/placeholder/` are hand-written SVGs, committed; the
  game falls back to them when the variable is unset, as in CI.
- The packs are credited in [`CREDITS.md`](../CREDITS.md), since their sprites shipped on staging
  (#653, #1044).

## Candidates

<!-- prettier-ignore -->
| Pack                                                                                 | Licence                                                             | Fit                                                                                | Status      |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------- |
| [Sprout Lands](https://cupnooble.itch.io/sprout-lands-asset-pack) (cupnooble)        | Free version non-commercial only; $3.99 version allows commercial use | Best match: pastel farming pixel art. Marked as made without generative AI.        | Not checked |
| [Kenney Animal Pack Redux](https://opengameart.org/content/animal-pack-redux)        | CC0 (no credit required, commercial use allowed)                    | 30 animals, 9 of them farm animals or pets. Likely covers chickens and cows.       | Not checked |
| [Neko Cafe](https://hellorumin.itch.io/neko-cafe-asset-pack) (hellorumin)            | Pay what you want, commercial use allowed                           | Pastries and café furniture for the bakery. Also has cat characters.               | Not checked |
| [Cozy Café Icons](https://opengameart.org/content/cozy-caf%C3%A9-icons)              | CC-BY 4.0 (credit the artist)                                       | Café and bakery product icons.                                                     | Not checked |
| [Kenney Furniture Kit](https://opengameart.org/content/furniture-kit)                | CC0                                                                 | 120 furniture pieces, 3D models and 2D sprites. Generic style; interiors only.     | Not checked |

## Non-pixel candidates

Found on 2026-11-05 in a search for art that isn't pixel art. Licences were read from each pack's
page that day, except where marked.

<!-- prettier-ignore -->
| Pack                                                                                 | Style                          | Licence                                                                   | Fit                                                                                                    | Status                  |
| ------------------------------------------------------------------------------------ | ------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------- |
| [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji)                | Flat, colour or 3D-style; SVG and PNG | MIT (from the GitHub repo); redistribution allowed with the licence notice | Icons for every Must crop, animal and product: wheat (sheaf), corn, strawberry, chicken, cow, egg, milk, bread, croissant, shortcake, cake. | Licence checked         |
| [Farm puzzle animals](https://comigo.itch.io/farm-puzzle-animals) (comigo)           | Flat vector                    | CC0, but the page also asks you not to redistribute or resell the pack     | 6 crops and garden beds with two growth stages, fences, trees. Animals are pets, not farm animals. Tagged "No generative AI was used". | Licence checked         |
| [Kenney Isometric Miniature Farm](https://www.kenney.nl/assets/isometric-miniature-farm) | 2D isometric                   | CC0                                                                       | 60 files tagged "farm". The page doesn't list the contents, so crops, animals and buildings are unconfirmed. | Contents not checked    |
| [Vector Farm Pack](https://opengameart.org/content/vector-farm-pack) (OpenGameArt)   | Vector                         | CC0 according to search results; the page refused automated access        | Tagged crops, houses, animals and trees. Posted in 2012, so the style may look dated.                   | Not checked             |
| [Kenney Food Kit](https://www.kenney.nl/assets/food-kit)                             | 3D models                      | CC0                                                                       | 200 food models. Would need rendering to 2D images before use in a DOM UI. Low priority.               | Contents not checked    |

## Avoid

<!-- prettier-ignore -->
| Pack                                                                             | Reason                                                                     |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [Cafe and Tea Shop](https://pixelpossumstudio.itch.io/cafe-and-tea-shop-2d)      | No licence. Usable only with the author's written permission.              |

## Gaps

- Crop and product icons: covered by Microsoft Fluent Emoji, except animal feed. Sprout Lands
  probably covers some of the crops in pixel style.
- Facility sprites: feed mill and bakery buildings still need a source in either style.

## Before committing any asset

- **Redistribution.** The repo goes public in January for the exam. Many itch.io licences allow use
  in a game but forbid sharing the files themselves. If a pack's terms forbid that, keep its files
  out of git (gitignored, fetched by a script) or buy a licence that allows it.
- **AI disclosure.** itch.io "no AI" labels are declared by the artists and were not independently
  verified.
- **Credits.** Add every pack that ships to `CREDITS.md` with its author, link and licence. CC-BY
  packs require it; CC0 packs get a line anyway so the report's source list is complete.

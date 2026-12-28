# Changelog

What each released build changed for players, newest first. The entries come from the Changelog line
of each pull request (ADR-0002, "Versioning, tags, releases and the changelog"), shortened and
grouped by hand.

## v0.6.0 (unreleased)

### Changed

- **15 Levels instead of 5**, with the unlocks spread out, so each Level brings something new and
  there is more to build towards. A farm that was already further along moves up to the Level that
  holds what it had, and nothing bought is lost.
- **Orders** ask for cookies from Level 8 and strawberry cake from Level 12.
- **Pen upgrades** drop into the pen with a burst of leaves as you buy them.
- **A trough's feed count** shows in the pen's hover card and panel, no longer on the map.

### Fixed

- The introduction's tips no longer show a thin line between the bubble and its arrow.

## v0.5.0 (27 December 2026)

The first build released to production. It is compared with the build of 14 December, which only ran
on staging.

### Added

- **An introduction.** Hints lead a new player from the first wheat to the first building, the first
  delivery and the first feeding.
- **A name for your farm.** A new player picks a display name before their farm opens.
- **Keep your farm on any device.** Link Google from the save note, your account or a one-time
  reminder, and open the same farm in another browser. A Google account that already has a farm asks
  before it replaces the one you're playing.
- **A new level-up.** A crate springs open on the farm and shows what the Level unlocks, and what
  each new thing does and makes.
- **Upgrades.** Larger silo and barn capacity, and upgrades for the cow pen: a larger trough in two
  steps and a third cow. A pen shows its trough upgrades on the map and says what each one does.
- **Loop and Auto Collect** can each be switched on and off, and the Loop repeats the recipe you
  pick.
- **A livelier farm.** Roads, trees, stones and props, animals that wander, rest and eat, buildings
  that move while they work, and a bell on the order stall when an order can go.
- **Goods on the map.** Finished goods wait over their building, one tap collects them, and they fly
  to Storage. A delivery springs a fountain of coins.
- **Hover cards.** A working building or pen shows what it makes, its progress and its queue, by
  mouse, keyboard or a long press on a phone.
- **A privacy policy** at `/privacy`, linked from the account dialog.

### Changed

- **Planting and harvesting** happen on the field: tap or swipe to harvest, and drag a crop across
  empty plots to plant.
- **A faster start.** The first wheat grows in 12 seconds and ripens all at once, a feed mill's
  first chicken feed takes 15 seconds, and the first order after harvesting the whole field always
  reaches Level 2.
- **Larger troughs** hold 5 and 10 portions for chickens, and 3 and 6 for cows. They can be filled
  while the animals eat, and the animals feed themselves from them.
- **A new farm layout**, a dairy drawn in the same style as the other buildings, and new pictures
  for the animals, eggs, milk and cheese.
- **Lots for sale** show whether you can buy them yet, as a faint outline or as a ghost of the
  building with its price.
- **The order board** shows every order as a slip, with what's ready and what's missing.
- **Storage** shows both stores and every good at once, and warns as a store fills up.
- **Panels** open beside their building on a tablet or computer, and the map stays in use.
- **Refusals** say in one short line what's missing, how much and where to get it.
- **Loading.** The map loads smaller art and appears with its pictures already drawn.

### Removed

- The "While you were away" banner. The farm itself shows what changed.
- The Collect buttons in the building and pen panels. The goods on the map collect instead.

### Fixed

- The level-up appears as soon as you deliver the order that reaches the Level.
- The "game has been updated" dialog reloads the game, so an old tab gets the new version.
- Growing crops no longer flash grass while their next picture loads.
- Roads you pan to now show in Chrome and other Chromium browsers.
- The map can be dragged from a building, pen or plot, not only from the grass.
- Voice control's "click Buy" finds the lots you can buy.

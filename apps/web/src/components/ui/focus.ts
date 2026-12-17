/**
 * The class for a screen-sized element that takes focus itself (the map, so its keys work before a
 * lot has focus): the ring sits 4 px inside its edge, since the screen's edge would clip it (#612).
 */
export const focusFrameClass =
	"outline-none focus-visible:outline-3 focus-visible:-outline-offset-4 focus-visible:outline-focus focus-visible:outline-solid forced-colors:focus-visible:outline-[Highlight]";

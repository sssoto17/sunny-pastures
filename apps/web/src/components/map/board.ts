import { buildAlphaMask, hitCell, type AlphaMask, type Pixels, type PlacedShape } from "./hits";

// The map's hit board (#1207): reads each picture's mask once, however many lots draw it, and
// holds the shape each lot's picture takes, so a lot in front can leave its bare tile to a piece
// seen over it (rule 2). One per map, in a ref, never module-global (docs/agents/code-style.md).
// Pattern: a small external store, read with `useSyncExternalStore`, plus a memo of promises.

/** A picture's size as the map draws it, in content px. */
export interface Size {
	readonly width: number;
	readonly height: number;
}

/** A picture's mask at the size the map draws it. */
export interface PictureMask extends Size {
	readonly mask: AlphaMask;
}

/** Reads a picture's pixels at the size `fit` gives from its natural size, or null if it can't. */
export type ReadPixels = (
	src: string,
	fit: (natural: Size) => Size,
) => Promise<{ readonly size: Size; readonly pixels: Pixels } | null>;

export interface HitBoard {
	/**
	 * `src`'s mask, read once per file and `size`, at the size the first `fit` gives it. A lot's
	 * picture is drawn at one size, art at its sprite's scale and each placeholder for lots of one
	 * footprint (`lots.ts`), so it leaves `size` out; a lot's parts name theirs, since one file may
	 * stand in two lots at two sizes (#952). Null if it can't be read (a failed load, a refused
	 * canvas).
	 */
	readonly readMask: (
		src: string,
		fit: (natural: Size) => Size,
		size?: string,
	) => Promise<PictureMask | null>;
	/** Sets or clears the shape `key` names: a lot's picture by its order, a part by its own key. */
	readonly report: (key: number | string, placed: PlacedShape | null) => void;
	readonly subscribe: (listener: () => void) => () => void;
	/** Every reported shape; a new array only after a report changes one. */
	readonly readShapes: () => readonly PlacedShape[];
}

/** How many pixels a mask reads per content px: thin parts, a sail's spar, survive the read. */
const readScale = 2;

export function createHitBoard(readPixels: ReadPixels): HitBoard {
	const masks = new Map<string, Promise<PictureMask | null>>();
	const shapes = new Map<number | string, PlacedShape>();
	const listeners = new Set<() => void>();
	let snapshot: readonly PlacedShape[] = [];

	// Any throw answers null too, so the memo never holds a rejected promise.
	const read = async (src: string, fit: (natural: Size) => Size) => {
		try {
			const pixels = await readPixels(src, (natural) => scaleSize(fit(natural), readScale));
			if (pixels === null) return null;

			const size = scaleSize(pixels.size, 1 / readScale);
			return { ...size, mask: buildAlphaMask(pixels.pixels, hitCell * readScale) };
		} catch {
			return null;
		}
	};
	return {
		readMask: (src, fit, size = "") => {
			const key = `${src}#${size}`;
			const known = masks.get(key) ?? read(src, fit);
			masks.set(key, known);
			return known;
		},
		report: (key, placed) => {
			if ((shapes.get(key) ?? null) === placed) return;

			if (placed === null) shapes.delete(key);
			else shapes.set(key, placed);
			snapshot = [...shapes.values()];
			for (const listener of listeners) listener();
		},
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		readShapes: () => snapshot,
	};
}

/**
 * Loads `src` as every sprite is loaded, with `crossOrigin` (#1207), and reads its pixels from a
 * canvas. Null on any failure: a failed load, no canvas, or a canvas the art host's headers taint.
 */
export async function readPicturePixels(
	src: string,
	fit: (natural: Size) => Size,
): ReturnType<ReadPixels> {
	try {
		const image = new Image();
		image.crossOrigin = "anonymous";
		await new Promise((resolve, reject) => {
			image.addEventListener("load", resolve);
			image.addEventListener("error", reject);
			image.src = src;
		});
		const size = fit({ width: image.naturalWidth, height: image.naturalHeight });
		const canvas = document.createElement("canvas");
		canvas.width = Math.max(1, Math.round(size.width));
		canvas.height = Math.max(1, Math.round(size.height));
		const context = canvas.getContext("2d", { willReadFrequently: true });
		if (context === null) return null;

		context.drawImage(image, 0, 0, canvas.width, canvas.height);
		return { size, pixels: context.getImageData(0, 0, canvas.width, canvas.height) };
	} catch {
		return null;
	}
}

function scaleSize(size: Size, factor: number): Size {
	return { width: size.width * factor, height: size.height * factor };
}

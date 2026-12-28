import { artFiles } from "../files";

/**
 * Where the art the game calls `path` is expected under `base`: for the tests of what a picture
 * draws, which shouldn't change when the bucket is sorted. `artFiles.test.ts` tests the table.
 */
export function artUrl(path: string, base = "https://art.example.test/sprites"): string {
	return `${base}/${artFiles[path] ?? path}`;
}

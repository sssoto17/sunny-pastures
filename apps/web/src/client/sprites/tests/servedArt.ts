import { act } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

import { artUrl } from "@/client/art/tests/artUrl";

import { stubDecode, type DecodeStub } from "../pictures/tests/decode";

export interface ServedArt {
	/** Every image a decode was asked of, in order. */
	readonly requested: () => DecodeStub["requested"];
	/**
	 * Serves the art from `name`'s own address and returns `path`'s: a file is asked for once per
	 * page, so each test needs a file no other test has asked for.
	 */
	readonly serveFrom: (name: string, path: string) => string;
	/** Settles `url`'s decode, decoded or failed, and lets the pictures of it draw. */
	readonly settle: (url: string, isDecoded: boolean) => Promise<void>;
}

/** For the tests of pictures drawn through `useDecodedArt`: call it in their `describe`. */
export function setUpServedArt(): ServedArt {
	let decode: DecodeStub;
	beforeEach(() => {
		decode = stubDecode();
	});
	afterEach(() => {
		decode.restore();
		vi.unstubAllEnvs();
	});

	return {
		requested: () => decode.requested,
		serveFrom(name, path) {
			const base = `https://art.example.test/${name}`;
			vi.stubEnv("NEXT_PUBLIC_ART_BASE_URL", base);
			return artUrl(path, base);
		},
		async settle(url, isDecoded) {
			await act(async () => {
				decode.settle(url, isDecoded);
				await Promise.resolve();
			});
		},
	};
}

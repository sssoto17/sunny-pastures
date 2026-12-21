// jsdom has no `HTMLImageElement.decode`, so the tests of what waits on a picture install this one:
// every decode stays pending until the test settles its URL.

export interface DecodeStub {
	/** Every image a decode was asked of, in order. */
	readonly requested: readonly HTMLImageElement[];
	/** Settles every pending decode of `url`: decoded, or failed. */
	readonly settle: (url: string, isDecoded: boolean) => void;
	/** Takes the stub off again. */
	readonly restore: () => void;
}

interface Pending {
	readonly resolve: () => void;
	readonly reject: (error: Error) => void;
}

export function stubDecode(): DecodeStub {
	const requested: HTMLImageElement[] = [];
	const pending = new Map<string, Pending[]>();
	Object.defineProperty(HTMLImageElement.prototype, "decode", {
		configurable: true,
		value(this: HTMLImageElement) {
			requested.push(this);
			return new Promise<void>((resolve, reject) => {
				pending.set(this.src, [...(pending.get(this.src) ?? []), { resolve, reject }]);
			});
		},
	});
	return {
		requested,
		settle(url, isDecoded) {
			for (const each of pending.get(url) ?? []) {
				if (isDecoded) each.resolve();
				else each.reject(new Error("EncodingError"));
			}
			pending.delete(url);
		},
		restore() {
			Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
		},
	};
}

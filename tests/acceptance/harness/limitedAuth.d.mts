/**
 * Starts a second copy of the local stack's Auth that applies its per-IP rate limits, reading the
 * caller's IP from `X-Forwarded-For`, runs `work` with its URL, and removes it. It needs Docker and
 * the local stack, and starts with every limit unused.
 */
export function withLimitedAuth<T>(work: (url: string) => Promise<T>): Promise<T>;

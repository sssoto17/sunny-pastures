// Next.js's own settings (#880). A `.mjs` file, as postcss.config.mjs is: lint allows a default
// export in a `.ts` file under apps/ only where Next needs it (ADR-0005, C6).

/** @type {import("next").NextConfig} */
const config = {
	// `next dev` serves its dev resources (/_next/*, the HMR socket) only to pages opened at
	// localhost, and refuses them to 127.0.0.1, the address the stack's own URLs use. A page opened
	// there never hydrates: it stays on "Loading your farm…" while the HMR socket fails and
	// reconnects every few seconds (#880). Development only; `next build` and `next start` ignore it.
	allowedDevOrigins: ["127.0.0.1"],
	// Next 16's `next dev` otherwise writes apps/web/AGENTS.md, its rules for coding agents, which
	// `pnpm format:md` then fails on; the repo's agent rules are AGENTS.md and CLAUDE.md at the root.
	agentRules: false,
};

export default config;

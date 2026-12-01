// package-scripts.mjs: the floor guard's check of `package.json` scripts (#99, #530): a script line
// that loses a check command, a `prettier --check` glob that loses a file type, or a new
// `--skip-ratchet` outside `check:task`.

// The checks a package.json script runs (#99, review of #134). CI runs the PR's own scripts, so a
// script that loses one of these, or skips the ratchet outside `check:task`, is a removed check.
const SCRIPT_LINE = /^\s*"([\w:.-]+)"\s*:\s*"(.*)",?\s*$/;
const CHECK_CMD =
	/node \S*(?:floor-guard|coverage-gate|typecheck-reach|audit-changed)\.mjs|\btsc -b\b|\beslint\b|\bvitest run\b|\bprettier --check\b|\bfallow (?:dupes|audit)\b|pnpm (?:typecheck|lint|test|guard:floor|coverage:gate|check:fast|format:check|dupes|audit:changed)\b/g;
// The file types a `prettier --check "**/*.{a,b}"` glob covers (#125), so a script that drops one
// narrows the formatting check.
const prettierTypes = (value) =>
	/\bprettier --check\b/.test(value)
		? new Set(
				[...value.matchAll(/\*\.\{([\w,]+)\}|\*\.(\w+)\b/g)].flatMap((m) =>
					(m[1] ?? m[2]).split(","),
				),
			)
		: null;
export const scriptChecks = (f) => {
	const hits = [];
	const byKey = (lines) =>
		new Map(
			lines
				.map((l) => [SCRIPT_LINE.exec(l.text), l])
				.filter(([m]) => m)
				.map(([m, l]) => [m[1], { value: m[2], line: l.line }]),
		);
	const was = byKey(f.removed);
	const now = byKey(f.added);
	for (const [key, old] of was) {
		const value = now.get(key)?.value ?? "";
		const types = [prettierTypes(old.value), prettierTypes(value)];
		if (
			(old.value.match(CHECK_CMD) ?? []).some((cmd) => !value.includes(cmd)) ||
			(types[0] && types[1] && [...types[0]].some((t) => !types[1].has(t)))
		)
			hits.push(`${old.line} (old)`);
	}
	for (const [key, cur] of now) {
		if (
			key !== "check:task" &&
			cur.value.includes("--skip-ratchet") &&
			!(was.get(key)?.value ?? "").includes("--skip-ratchet")
		)
			hits.push(cur.line);
	}
	return hits;
};

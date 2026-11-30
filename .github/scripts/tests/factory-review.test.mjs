import { describe, expect, it } from "vitest";

import { newestVerdict, requiredFindings, wantsFixes } from "../factory-review.mjs";

const HEAD = "f6cd23e7243ac2e33c0f65a4024a352086d1a6aa";

// PR #586's review body (sunny-reviewer[bot], 22 Nov 2026), shortened.
const BODY_586 = `merge after fixes: PR #586 at f6cd23e, full

Findings
1. [Required, confirmed] \`review:admin\` is missing, and the body says there is no admin review.
Fix: add \`review:admin\`, correct the two Review lines, and post the comment.
2. [Optional] Name the helper for its concept.

Escalation rows: Code-owned path (\`docs/adr/0003-simulation-design.md\`).
- [Required] not a finding: this list isn't under Findings.
`;

// A review as `GET …/pulls/{n}/reviews` returns it, trimmed.
const review = ({
	state = "CHANGES_REQUESTED",
	body = BODY_586,
	commit = HEAD,
	at = "2026-11-22T22:47:40Z",
	login = "sunny-reviewer[bot]",
} = {}) => ({ user: { login }, state, body, commit_id: commit, submitted_at: at });

describe("newestVerdict", () => {
	it("takes the reviewer's newest review, skipping empty line-comment reviews, dismissed ones and other authors", () => {
		const verdict = review({ at: "2026-11-22T22:47:40Z" });
		const reviews = [
			review({ state: "COMMENTED", body: "", at: "2026-11-22T22:47:36Z" }),
			verdict,
			review({ state: "COMMENTED", body: "", at: "2026-11-22T22:48:00Z" }),
			review({ state: "DISMISSED", body: "merge", at: "2026-11-22T22:49:00Z" }),
			review({ state: "APPROVED", body: "merge", at: "2026-11-22T22:50:00Z", login: "sssoto17" }),
		];
		expect(newestVerdict(reviews)).toBe(verdict);
		expect(newestVerdict([review({ body: " " })])).toBeNull();
	});
});

describe("newestVerdict with the admin among the reviewers (#711)", () => {
	const both = ["sunny-reviewer[bot]", "sssoto17"];
	const admin = (over) => review({ login: "sssoto17", body: "", ...over });

	it("reads the admin's Request changes or Approve by its state, with or without a body", () => {
		const asked = admin({ at: "2026-11-22T23:00:00Z" });
		expect(newestVerdict([review(), asked], both)).toBe(asked);
		const approved = admin({ state: "APPROVED", at: "2026-11-22T23:00:00Z" });
		expect(newestVerdict([review(), approved], both)).toBe(approved);
	});

	it("skips the admin's plain comment review, and a dismissed one", () => {
		const verdict = review();
		const reviews = [
			verdict,
			admin({ state: "COMMENTED", body: "a note", at: "2026-11-22T23:00:00Z" }),
			admin({ state: "DISMISSED", at: "2026-11-22T23:01:00Z" }),
		];
		expect(newestVerdict(reviews, both)).toBe(verdict);
	});

	it("never reads an account it isn't given, or one with no verdict rule", () => {
		expect(newestVerdict([admin()])).toBeNull();
		expect(newestVerdict([review({ login: "someone" })], [...both, "someone"])).toBeNull();
	});
});

describe("wantsFixes", () => {
	it("reads Request changes, or a first line that starts 'merge after fixes'", () => {
		expect(wantsFixes(review())).toBe(true);
		expect(wantsFixes(review({ state: "COMMENTED", body: "merge after fixes: PR #1" }))).toBe(true);
		expect(wantsFixes(review({ state: "COMMENTED", body: "merge after admin review: x" }))).toBe(
			false,
		);
		expect(wantsFixes(review({ state: "APPROVED", body: "merge: PR #1" }))).toBe(false);
	});
});

describe("requiredFindings", () => {
	it("keeps the Required items under Findings, with their continuation lines", () => {
		expect(requiredFindings(BODY_586)).toEqual([
			"1. [Required, confirmed] `review:admin` is missing, and the body says there is no admin review.\n" +
				"Fix: add `review:admin`, correct the two Review lines, and post the comment.",
		]);
	});

	it("finds none without a Findings list", () => {
		expect(requiredFindings("merge after fixes\n\n1. [Required] x")).toEqual([]);
	});
});

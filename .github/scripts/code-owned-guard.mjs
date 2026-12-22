#!/usr/bin/env node
// code-owned-guard.mjs: `guard / code-owned` (#337, #565). A held PR fails until the admin signs
// off by removing `review:admin` on its current head; a PR that isn't held passes. ADR-0002, area 2,
// "Solo-admin approvals: removing `review:admin` is the sign-off" (#495) is the design.
//
// Held: the PR's diff touches a path in `main`'s .github/CODEOWNERS, or it has ever carried
// `review:admin` (its events). On a code-owned PR that has never carried it, the guard adds the
// label and its one-line comment (CONSTRAINTS.md, "Escalation criteria", Code-owned path); from
// then on the verdict reads the label, not the reason it was added.
//
// The sign-off: `sssoto17`, a `User` account, removes `review:admin`, read from the PR's events, not
// through a GitHub App. The run that the `unlabeled` event fires checks that the event's head is
// still the PR's head, then writes a record on that commit: a check run named
// `code-owned / sign-off`, conclusion success, its summary naming the removal's event id and actor.
// It then re-reads the records with backoff until one counts, as the list can lag the write (#638);
// a token request or write that fails stops the run with a failing verdict that names it.
//
// Which records count (#565's throwaway PRs #629 and #630): a check run written through the Checks
// API with an Actions token lands in the commit's oldest GitHub Actions check suite, whichever
// workflow that suite belongs to, so its suite and workflow run say nothing about who wrote it. A
// workflow on the PR's own branch holds an Actions token too. So the record carries proof: an OIDC
// token GitHub signed for the run that wrote it, whose audience names the repo, the PR and the head,
// and whose claims say the workflow was `main`'s code-owned.yml on `pull_request_target`. A record
// counts only when that token verifies against GitHub's published keys and its claims match; a
// branch's workflow can only get a token naming its own workflow and ref. The token's expiry isn't
// checked: the audience binds it to one head, so a copy proves nothing new.
//
// Carried over a rebase: the token also names the merge base the signed diff starts from. When a push
// replaces a signed head and unchanged-rebase.mjs finds the new head is that change moved onto the new
// base with nothing else changed, this run writes a record on the new head too, so the next rebase
// can carry it on. Only a record written since the admin's last removal of the label carries, by the
// time GitHub signed in its token. Whatever can't be read or compared carries nothing.
//
// The verdict: a held PR passes only when the label is off and a counted record exists for the
// current head. A held PR with the label off and no counted record (a push that changed the diff, a
// removal by anyone else, a removal on an older head) gets the label back and fails. #494's
// Comment-review rule is gone: reviews play no part.
//
// One writer per head: the job is `code-owned (run)`, and this script updates the head's newest
// `guard / code-owned` check run through the Checks API, or creates one, re-reading the live state
// (label, events, records, diff) on every run. It also sets a commit status of the same name with
// the same verdict: on a head whose oldest Actions check suite is a `create` run (a branch pushed
// with its first commit, board-branch.yml), the check run never reaches the PR's merge box, and the
// status does (#630). It never checks out or runs the PR's code.
//
// Usage: node .github/scripts/code-owned-guard.mjs [--codeowners <file>]
//   (reads the PR from $GITHUB_EVENT_PATH; REST through $GITHUB_API_URL with $GITHUB_TOKEN; the
//   sign-off's OIDC token from $ACTIONS_ID_TOKEN_REQUEST_URL, which `id-token: write` sets; GitHub's
//   OIDC keys from $CODE_OWNED_JWKS_URL, default https://token.actions.githubusercontent.com/
//   .well-known/jwks, set only by the tests)
// Exit codes: 0 the verdict, pass or held, is written to `guard / code-owned`; 2 could not run (the
// verdict is then written as a failure when the head is known, so it never reads as a pass). A
// held PR leaves the job green: the required check carries the verdict, and a red job beside it
// would keep the board from reading the PR as green (scripts/board-status.sh leaves out only
// `guard / code-owned`). It prints paths JSON-quoted, so a file name can't start a workflow command.
import { Buffer } from "node:buffer";
import { createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

import { CannotRun, isAdmin, isMain, readEvent } from "./diff.mjs";
import { whyChanged } from "./unchanged-rebase.mjs";

export const LABEL = "review:admin";
export const CHECK = "guard / code-owned";
export const SIGN_OFF = "code-owned / sign-off";
export const WORKFLOW = ".github/workflows/code-owned.yml";
export const ISSUER = "https://token.actions.githubusercontent.com";
// GitHub Actions' App id: the integration the ruleset's required checks name.
export const ACTIONS_APP = 15368;
// The REST events list can lag the webhook: how often a removal run re-reads it, and how far apart.
const TRIES = 5;
const WAIT_MS = 2000;
// The check-runs list can lag a write too (#638): how long a removal run waits before each re-read
// of the record it just wrote. Six reads over 31 s, well inside the job's five minutes.
const READ_BACK_MS = [1000, 2000, 4000, 8000, 16000];
// What the admin does after a run that couldn't write its record: the label is still off.
const RETRY = " (the admin re-runs this job, or adds review:admin back and removes it again)";

const ESCALATED =
	"escalated: Code-owned path\n\n`guard / code-owned` added `review:admin`: the diff touches a path " +
	"in `main`'s .github/CODEOWNERS, so the check holds the PR until the admin removes the label on " +
	'its head (CONSTRAINTS.md, "Escalation criteria"; ADR-0002, area 2, "Solo-admin approvals").';

/**
 * CODEOWNERS as rules, in file order: `{ pattern, rx, owners }`. GitHub's syntax is gitignore's
 * without `!` or `[ ]`: a leading or inner `/` anchors to the root, a trailing `/` means a folder,
 * `*` stays inside one segment and `**` crosses them. `owners` keeps every owner token, so a line
 * owned by a team or an email still owns its paths.
 */
export const parseCodeOwners = (text) =>
	text
		.split("\n")
		.map((line) => line.replace(/#.*/, "").trim())
		.filter(Boolean)
		.map((line) => {
			const [pattern, ...owners] = line.split(/\s+/);
			return { pattern, rx: toRegExp(pattern), owners };
		});

/** Whether `path` is code-owned: the last matching rule decides, as on GitHub, and needs owners. */
export const isOwned = (rules, path) =>
	(rules.findLast((r) => r.rx.test(path))?.owners.length ?? 0) > 0;

/**
 * The OIDC audience a sign-off record's token carries: one repo, one PR, one head, and the merge
 * base its diff starts from. Without a base the record counts on its head but never carries over.
 */
export const audienceOf = (repo, number, head, base) =>
	`code-owned-sign-off:${repo}#${number}@${head}${base ? `+base:${base}` : ""}`;

/**
 * Whether a `code-owned / sign-off` check run counts for PR `number` of `repo` at `head`: written by
 * GitHub Actions on that head, and its summary's `token:` line an OIDC token that verifies against
 * GitHub's `keys` (JWKS), for `audienceOf(repo, number, head)`, from `main`'s code-owned.yml on
 * `pull_request_target` in `repo`.
 */
export const fromMain = (record, at) => provenBy(record, at) !== null;

// What a counted record's token proves, `{ base, signedAt }` (base undefined when it names none,
// signedAt in ms), or null when the record doesn't count.
function provenBy(record, { repo, number, head, keys }) {
	if (record?.app?.id !== ACTIONS_APP || record.head_sha !== head) return null;

	const claims = verifyJwt(record.output?.summary?.match(/^token: (\S+)$/m)?.[1], keys);
	const aud = [claims?.aud].flat();
	const base = /\+base:([0-9a-f]{40})$/.exec(aud[0])?.[1];
	const counts =
		claims?.iss === ISSUER &&
		aud.length === 1 &&
		aud[0] === audienceOf(repo, number, head, base) &&
		claims.repository === repo &&
		claims.workflow_ref === `${repo}/${WORKFLOW}@refs/heads/main` &&
		claims.event_name === "pull_request_target";
	return counts ? { base, signedAt: claims.iat * 1000 } : null;
}

/** Whether an issue event is the admin's sign-off: `sssoto17`, a User, removing the label itself. */
export const isAdminRemoval = (e) =>
	e?.event === "unlabeled" &&
	e.label?.name === LABEL &&
	isAdmin(e.actor) &&
	!e.performed_via_github_app;

/**
 * The verdict on the PR an event names: `{ ok, owned, head, message }`. On the way it adds the label
 * to a code-owned PR that never carried it (`escalate`), writes the sign-off record on the run an
 * admin removal fired (`writeRecord(sha, output, audience)`, answering the check run it wrote), and
 * puts the label back on a held PR with neither the label nor a counted record (`rearm`). A push that
 * only rebased a signed head gets a record of its own: `mergeBase(ref, sha)` answers the commit a
 * diff starts from, and `whyChanged(then, now)` is unchanged-rebase.mjs's. `getPull`,
 * `listFiles` and `listEvents` (every page) answer as REST does; `listRecords(sha)` lists the
 * `code-owned / sign-off` check runs on a commit, and `getKeys(fresh)` GitHub's OIDC signing keys,
 * asked for again when `fresh`. Throws CannotRun when it can't judge.
 */
export const checkCodeOwned = async (event, deps) => {
	const { pull, events, owned, number, repo } = await readPr(event, deps);
	const head = pull.head.sha;
	const short = head.slice(0, 7);
	const labelled = hasLabel(pull);
	const carried = labelled || events.some((e) => e.event === "labeled" && e.label?.name === LABEL);
	const verdict = (ok, message) => ({ ok, owned, head, message });

	if (!carried && owned.length === 0)
		return verdict(true, "not held: no code-owned path, never escalated");
	if (!carried) {
		await deps.escalate();
		return verdict(
			false,
			`held: code-owned, so review:admin was added; the admin removes it on ${short}`,
		);
	}
	if (labelled)
		return verdict(
			false,
			`held: review:admin is on; the admin signs off by removing it on ${short}`,
		);

	const signed = await signOff(event, pull, events, { repo, number }, deps);
	// The label's last removal must be the admin's own, so a record from an earlier sign-off on
	// this head can't carry a later removal by anyone else (the label came back, then went again).
	const removal = signed ? signed.removal : latestLabelEvent(events);
	const read = !isAdminRemoval(removal)
		? null
		: signed?.written
			? await readBack(repo, number, head, deps)
			: await recordFromMain(repo, number, head, deps);
	if (read?.record)
		return verdict(
			true,
			`signed off: ${SIGN_OFF} ${read.record.id} from main's code-owned.yml on ${short}`,
		);

	const carry =
		read && !signed ? await carryOver(event, pull, removal, { repo, number }, deps) : null;
	if (carry?.record)
		return verdict(
			true,
			`signed off: ${SIGN_OFF} ${carry.record.id}, carried over from ${event.before.slice(0, 7)}: ${short} is the same change on a newer base`,
		);

	const why = carry?.why ?? rearmReason(event, signed, removal, short, read);
	await deps.rearm(why);
	return verdict(false, `held: ${why}; review:admin is back`);
};

/**
 * Writes the verdict on `verdict.head`: updates the newest `guard / code-owned` check run GitHub
 * Actions wrote there, or creates one (`listChecks(sha)`, `createCheck(body)`, `updateCheck(id,
 * body)` answer as REST does), then sets the commit status of the same name (`setStatus(sha,
 * body)`), which reaches the merge box when the check run can't.
 */
export const writeVerdict = async (verdict, deps) => {
	const body = {
		status: "completed",
		conclusion: verdict.ok ? "success" : "failure",
		output: { title: verdict.message.slice(0, 255), summary: summaryOf(verdict) },
	};
	const latest = (await deps.listChecks(verdict.head))
		.filter((r) => r.app?.id === ACTIONS_APP)
		.sort((a, b) => a.id - b.id)
		.at(-1);
	// A check run this token can't update (another workflow's job) still leaves room for a new one.
	const updated = latest
		? await deps.updateCheck(latest.id, body).then(
				() => true,
				(e) => {
					console.error(`code-owned: couldn't update check run ${latest.id}: ${e?.message ?? e}`);
					return false;
				},
			)
		: false;
	// Both halves are tried, so one that fails can't leave the other stale; the first error is thrown.
	const results = await Promise.allSettled([
		updated ? null : deps.createCheck({ name: CHECK, head_sha: verdict.head, ...body }),
		deps.setStatus(verdict.head, {
			state: verdict.ok ? "success" : "failure",
			context: CHECK,
			description: verdict.message.slice(0, 140),
		}),
	]);
	const failed = results.find((r) => r.status === "rejected");
	if (failed) throw failed.reason;
};

// On the run an `unlabeled` event of `review:admin` fired: the removal it reports, read from the
// PR's events (re-read while the list lags the webhook), and the record written when it is the
// admin's on the event's head, which is still the PR's head and has the label off. Returns
// `{ removal, listed }` (listed: the events show the removal this run reports), or null when the
// run isn't one.
async function signOff(event, pull, events, { repo, number }, deps) {
	const { listEvents, sleep = delay } = deps;
	if (event.action !== "unlabeled" || event.label?.name !== LABEL) return null;

	const sender = event.sender?.login?.toLowerCase();
	let removal = latestLabelEvent(events);
	for (let i = 1; i < TRIES && !reports(removal, sender); i++) {
		await sleep(WAIT_MS);
		removal = latestLabelEvent(await listEvents());
	}
	const listed = reports(removal, sender);
	if (!listed || !isAdminRemoval(removal)) return { removal, listed };
	if (event.pull_request.head.sha !== pull.head.sha) return { removal, listed, moved: true };

	const at = pull.head.sha.slice(0, 7);
	const output = {
		title: `${removal.actor.login} removed review:admin on ${at}`,
		summary:
			`Sign-off: \`${removal.actor.login}\` (${removal.actor.type}) removed \`review:admin\` on ` +
			`${pull.head.sha}, the PR's head, in event ${removal.id} (${removal.created_at}).`,
	};
	// Without a base the sign-off still counts on this head; it just can't carry over a rebase.
	const base = await deps.mergeBase(pull.base.ref, pull.head.sha).catch((e) => {
		console.error(`code-owned: this sign-off won't carry over a rebase: ${e?.message ?? e}`);
	});
	const audience = audienceOf(repo, number, pull.head.sha, base);
	const written = await write(pull.head.sha, output, audience, deps);
	return { removal, listed, written };
}

// Writes a record on `head`. A failed token request or write stops the run (exit 2, a failing
// verdict naming it), so it never reads as a missing record (#638).
async function write(head, output, audience, { writeRecord }) {
	const failed = `couldn't write the ${SIGN_OFF} record on ${head.slice(0, 7)}`;
	let written;
	try {
		written = await writeRecord(head, output, audience);
	} catch (e) {
		throw new CannotRun(`${failed}: ${e?.message ?? e}${RETRY}`);
	}
	if (!written?.id) throw new CannotRun(`${failed}: GitHub's answer has no id${RETRY}`);
	return written;
}

// On a push (`synchronize`) over a head the admin signed off with `removal`: when the live head is
// that change rebased and nothing else, writes a record on it and answers `{ record }`. `{ why }`
// says why the sign-off didn't carry; null means the replaced head had none that could.
async function carryOver(event, pull, removal, { repo, number }, deps) {
	const from = event.before;
	if (event.action !== "synchronize" || !from) return null;

	const head = pull.head.sha;
	const short = head.slice(0, 7);
	const at = { repo, number, head: from, keys: await deps.getKeys() };
	// `created_at` has whole seconds, as the token's `iat` has.
	const signed = (await deps.listRecords(from))
		.map((r) => ({ id: r.id, ...provenBy(r, at) }))
		.filter((r) => r.base && r.signedAt >= Date.parse(removal.created_at))
		.sort((a, b) => a.id - b.id)
		.at(-1);
	if (!signed) return null;

	const lost = (why) => ({
		why: `the sign-off on ${from.slice(0, 7)} didn't carry over to ${short}: ${why}; the admin removes the label again`,
	});
	let base;
	try {
		base = await deps.mergeBase(pull.base.ref, head);
		const changed = await deps.whyChanged({ base: signed.base, head: from }, { base, head });
		if (changed) return lost(changed);
	} catch (e) {
		return lost(`the two heads couldn't be compared (${e?.message ?? e})`);
	}

	const output = {
		title: `Sign-off carried over from ${from.slice(0, 7)} to ${short}`,
		summary:
			`Carried over: ${head} is ${from} moved from ${signed.base} onto ${base}, with nothing ` +
			`else changed. \`${removal.actor.login}\` signed that change off in event ${removal.id} ` +
			`(${removal.created_at}); the record on ${from} is ${signed.id}.`,
	};
	const written = await write(head, output, audienceOf(repo, number, head, base), deps);
	const { record } = await readBack(repo, number, head, deps);
	return record ? { record } : lost(`record ${written.id} never showed or never verified`);
}

function hasLabel(pull) {
	return pull.labels.some((l) => l.name === LABEL);
}

// The PR the event names, read live: `{ pull, events, owned, number, repo }`. On the run a removal
// fired, the PR can still list the label for a moment after the webhook, so it is re-read, as
// signOff re-reads the events, and the removal isn't judged as "the label is on".
async function readPr(event, { rules, getPull, listFiles, listEvents, sleep = delay }) {
	const number = event?.pull_request?.number;
	const repo = event?.repository?.full_name;
	if (!event?.pull_request?.head?.sha || !number || !repo)
		throw new CannotRun("the event has no pull_request head");
	if (!rules.some((r) => r.owners.length)) throw new CannotRun("CODEOWNERS lists no owned path");

	let [pull, files, events] = await Promise.all([getPull(), listFiles(), listEvents()]);
	const removalRun = event.action === "unlabeled" && event.label?.name === LABEL;
	for (let i = 1; i < TRIES && removalRun && hasLabel(pull); i++) {
		await sleep(WAIT_MS);
		pull = await getPull();
	}
	// REST lists at most 3000 files; a shorter list than the PR's count could hide an owned path.
	if (files.length < pull.changed_files)
		throw new CannotRun(`GitHub listed ${files.length} of the PR's ${pull.changed_files} files`);

	const paths = [...new Set(files.flatMap((f) => [f.filename, f.previous_filename ?? []].flat()))];
	return { pull, events, owned: paths.filter((p) => isOwned(rules, p)), number, repo };
}

// `{ record, ids }`: the newest `code-owned / sign-off` record on `head` that `fromMain` counts, or
// null, and the ids of every record listed there. `fresh` asks for GitHub's keys again.
async function recordFromMain(repo, number, head, { getKeys, listRecords }, fresh = false) {
	const keys = await getKeys(fresh);
	const records = await listRecords(head);
	const counted = records.filter((r) => fromMain(r, { repo, number, head, keys }));
	return {
		record: counted.sort((a, b) => a.id - b.id).at(-1) ?? null,
		ids: records.map((r) => r.id),
	};
}

// On the run that wrote a record: `recordFromMain`, re-read with backoff (and GitHub's keys asked
// for again) while no record counts, as the list and the keys can lag the write (#638). It still
// counts only what `fromMain` proves; the write's own answer is never taken on trust.
async function readBack(repo, number, head, deps) {
	const { sleep = delay } = deps;
	let read = await recordFromMain(repo, number, head, deps);
	for (const ms of READ_BACK_MS) {
		if (read.record) break;
		await sleep(ms);
		read = await recordFromMain(repo, number, head, deps, true);
	}
	return read;
}

// Why a held PR with the label off gets it back, in words the admin can act on.
function rearmReason(event, signed, removal, short, read) {
	if (signed?.listed === false)
		return `the removal this run reports, by ${event.sender?.login ?? "an unnamed sender"}, isn't listed in the PR's events yet; the admin removes the label again`;
	if (signed?.moved)
		return `the removal was made on an older head, ${event.pull_request.head.sha.slice(0, 7)}, and the PR's head is now ${short}; the admin removes the label again on ${short}`;
	const reads = READ_BACK_MS.length + 1;
	if (signed?.written && read?.ids.includes(signed.written.id))
		return `this run wrote ${SIGN_OFF} ${signed.written.id} on ${short}, but its token didn't verify against GitHub's OIDC keys in ${reads} reads; the admin removes the label again`;
	if (signed?.written)
		return `this run wrote ${SIGN_OFF} ${signed.written.id} on ${short}, but GitHub's check-runs list didn't show it in ${reads} reads; the admin removes the label again`;
	if (isAdminRemoval(removal))
		return `no ${SIGN_OFF} record from main's code-owned.yml on ${short}, the head (pushed after the sign-off, removed on an older head, or the run that would write it was replaced by a newer one; the admin removes the label again)`;
	return `review:admin was removed by ${who(removal)}, which isn't the admin's sign-off`;
}

// The PR's last event that added or removed `review:admin`; events come oldest first.
function latestLabelEvent(events) {
	return events.findLast(
		(e) => (e.event === "labeled" || e.event === "unlabeled") && e.label?.name === LABEL,
	);
}

function reports(removal, sender) {
	return removal?.event === "unlabeled" && removal.actor?.login?.toLowerCase() === sender;
}

// A JWT's claims when its RS256 signature verifies against the key its header names; else null.
function verifyJwt(jwt, keys) {
	try {
		const [h, p, s, ...rest] = jwt.split(".");
		if (rest.length > 0) return null;
		const header = JSON.parse(Buffer.from(h, "base64url").toString("utf8"));
		const jwk = keys.find((k) => k.kid === header.kid);
		if (header.alg !== "RS256" || !jwk) return null;
		const key = createPublicKey({ key: jwk, format: "jwk" });
		const ok = verify("RSA-SHA256", Buffer.from(`${h}.${p}`), key, Buffer.from(s, "base64url"));
		return ok ? JSON.parse(Buffer.from(p, "base64url").toString("utf8")) : null;
	} catch {
		return null;
	}
}

function who(e) {
	if (!e?.actor?.login) return "someone the events don't name";
	const app = e.performed_via_github_app
		? `, through the App ${e.performed_via_github_app.slug}`
		: "";
	return `${e.actor.login} (${e.actor.type}${app})`;
}

function summaryOf({ message, owned }) {
	const list = owned.slice(0, 50).map((p) => `- ${JSON.stringify(p)}`);
	const more = owned.length > 50 ? [`- and ${owned.length - 50} more`] : [];
	const paths = owned.length ? ["", "Code-owned paths in the diff:", ...list, ...more] : [];
	return [
		message,
		"",
		"The admin signs off by removing `review:admin` on the PR's head; a push re-arms it, unless it " +
			'only rebases the same change (ADR-0002, area 2, "Solo-admin approvals").',
		...paths,
	].join("\n");
}

// A pattern as a RegExp over a repo-relative path. Unanchored names match in any folder; a match
// also covers everything under it (a folder named like a file pattern), except after a final
// single `*`, which GitHub keeps to one level (`/docs/*` owns docs/a.md, not docs/a/b.md).
function toRegExp(pattern) {
	const dir = pattern.endsWith("/");
	const body = pattern.replace(/^\/|\/$/g, "");
	const anchored = pattern.startsWith("/") || body.includes("/");
	const glob = { "**/": "(?:.*/)?", "**": ".*", "*": "[^/]*", "?": "[^/]" };
	const src = body
		.split(/(\*\*\/|\*\*|\*|\?)/)
		.map((t) => glob[t] ?? t.replace(/[.+^${}()|[\]\\]/g, "\\$&"))
		.join("");
	const end = dir ? "/" : /(?:^|[^*])\*$/.test(body) ? "$" : "(?:/|$)";
	return new RegExp(`${anchored ? "^" : "(?:^|/)"}${src}${end}`);
}

const api = (repo, token) => {
	const base = `${process.env.GITHUB_API_URL ?? "https://api.github.com"}/repos/${repo}/`;
	const call = async (method, path, body) => {
		const res = await globalThis.fetch(base + path, {
			method,
			headers: {
				accept: "application/vnd.github+json",
				...(token ? { authorization: `Bearer ${token}` } : {}),
				...(body ? { "content-type": "application/json" } : {}),
			},
			...(body ? { body: JSON.stringify(body) } : {}),
		});
		if (!res.ok)
			throw new CannotRun(`${method} ${path.replace(/\?.*/, "")} answered ${res.status}`);
		return res.json();
	};
	// Every page of a list; `key` names the array in an object answer (check-runs).
	const all = async (path, key) => {
		const items = [];
		const sep = path.includes("?") ? "&" : "?";
		for (let page = 1; ; page++) {
			const answer = await call("GET", `${path}${sep}per_page=100&page=${page}`);
			const batch = key ? answer[key] : answer;
			items.push(...batch);
			if (batch.length < 100) return items;
		}
	};
	return { call, all };
};

// GitHub's OIDC signing keys, and a token for `audience` from this run (`id-token: write`).
const oidc = {
	keys: async () => {
		const res = await globalThis.fetch(
			process.env.CODE_OWNED_JWKS_URL ?? `${ISSUER}/.well-known/jwks`,
		);
		if (!res.ok) throw new CannotRun(`GitHub's OIDC keys answered ${res.status}`);
		return (await res.json()).keys ?? [];
	},
	token: async (audience) => {
		const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
		if (!url) throw new CannotRun("no OIDC token: the job needs `id-token: write`");
		const res = await globalThis.fetch(`${url}&audience=${encodeURIComponent(audience)}`, {
			headers: { authorization: `bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` },
		});
		if (!res.ok) throw new CannotRun(`the OIDC token request answered ${res.status}`);
		const { value } = await res.json();
		if (typeof value !== "string" || !value)
			throw new CannotRun("the OIDC token request answered without a token");
		return value;
	},
};

const main = async () => {
	const event = readEvent();
	const flag = process.argv.indexOf("--codeowners");
	const file = flag > -1 ? process.argv[flag + 1] : ".github/CODEOWNERS";
	const number = event?.pull_request?.number;
	const { call, all } = api(
		event?.repository?.full_name ?? process.env.GITHUB_REPOSITORY,
		process.env.GITHUB_TOKEN,
	);
	const checksNamed = (name) => (sha) =>
		all(
			`commits/${sha}/check-runs?check_name=${encodeURIComponent(name)}&filter=all`,
			"check_runs",
		);
	const comment = (body) => call("POST", `issues/${number}/comments`, { body });
	const addLabel = () => call("POST", `issues/${number}/labels`, { labels: [LABEL] });
	let keys;
	const deps = {
		getPull: () => call("GET", `pulls/${number}`),
		// By the base's name: the event's base SHA can lag behind the branch.
		mergeBase: async (ref, sha) => {
			const range = `${encodeURIComponent(ref)}...${sha}`;
			const { merge_base_commit: base } = await call("GET", `compare/${range}?per_page=1`);
			if (!/^[0-9a-f]{40}$/.test(base?.sha)) throw new CannotRun("GitHub named no merge base");
			return base.sha;
		},
		whyChanged: (then, now) =>
			whyChanged(
				`${process.env.GITHUB_SERVER_URL ?? "https://github.com"}/${event.repository.full_name}`,
				then,
				now,
			),
		listFiles: () => all(`pulls/${number}/files`),
		listEvents: () => all(`issues/${number}/events`),
		listRecords: checksNamed(SIGN_OFF),
		listChecks: checksNamed(CHECK),
		// A fresh read that fails keeps the keys already held: the read-back still verifies with them.
		getKeys: async (fresh) => {
			if (keys && !fresh) return keys;
			try {
				keys = await oidc.keys();
			} catch (e) {
				if (!keys) throw e;
				console.error(`code-owned: kept the OIDC keys already read: ${e?.message ?? e}`);
			}
			return keys;
		},
		escalate: async () => {
			await addLabel();
			await comment(ESCALATED);
		},
		rearm: async (why) => {
			await addLabel();
			await comment(`\`guard / code-owned\` put \`review:admin\` back: ${why}.`);
		},
		writeRecord: async (sha, output, audience) =>
			call("POST", "check-runs", {
				name: SIGN_OFF,
				head_sha: sha,
				status: "completed",
				conclusion: "success",
				output: { ...output, summary: `${output.summary}\n\ntoken: ${await oidc.token(audience)}` },
			}),
		createCheck: (body) => call("POST", "check-runs", body),
		updateCheck: (id, body) => call("PATCH", `check-runs/${id}`, body),
		setStatus: (sha, body) => call("POST", `statuses/${sha}`, body),
	};

	let verdict;
	try {
		let rules;
		try {
			rules = parseCodeOwners(readFileSync(file, "utf8"));
		} catch {
			throw new CannotRun(`can't read CODEOWNERS at ${file}`);
		}
		verdict = await checkCodeOwned(event, { rules, ...deps });
		await writeVerdict(verdict, deps);
	} catch (e) {
		// Any error, not only CannotRun, writes a failure, so an earlier pass on the head can't stand.
		const head = event?.pull_request?.head?.sha;
		if (head && number) {
			const failed = { ok: false, owned: [], head, message: `cannot run: ${e?.message ?? e}` };
			// A failure to write it too is reported, and the exit code is still 2.
			await writeVerdict(failed, deps).catch((w) =>
				console.error(`code-owned: couldn't write the failure: ${w?.message ?? w}`),
			);
		}
		throw e;
	}
	for (const p of verdict.owned) console.log(`code-owned: ${JSON.stringify(p)}`);
	console.log(`code-owned: ${verdict.ok ? "pass" : "held"} (${verdict.message})`);
	return 0;
};

if (isMain(import.meta.url)) {
	try {
		process.exitCode = await main();
	} catch (e) {
		console.error(
			`code-owned: cannot run: ${e instanceof CannotRun ? e.message : (e?.stack ?? e)}`,
		);
		process.exitCode = 2;
	}
}

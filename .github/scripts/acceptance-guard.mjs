#!/usr/bin/env node
// acceptance-guard.mjs: `guard / acceptance` (#384, MUST-15.2). A bot-authored PR that touches
// tests/acceptance/** fails unless every commit in it that touches the folder is the admin's (#1085);
// every other PR passes, the admin's included. The detector is the PR's author, which the App's
// token sets, so an agent can't fake it (ADR-0007, section 6). A bot is a `[bot]` login or GitHub's
// `Bot` user type. "Touches" is any file the PR lists there, added, changed, deleted or renamed into
// or out of it; paths compare without case, as a case-blind filesystem would merge them. Who pushed
// the commits isn't read: a bot's push to a PR the admin opened passes, an accepted limit (ADR-0007,
// section 6; #425).
//
// Admin-authored pins on a bot PR (#1085; ADR-0002, area 2, of that name): when a bot PR
// touches the folder, every commit of the PR (REST's list, which stops at 250) is read, and one that
// isn't wholly the admin's has its files read (its diff from its first parent, for a merge). A commit
// that touches the folder passes only when the GitHub users its author and committer map to are both
// `ADMIN` (diff.mjs, the one copy), a `User`; the free-text git name is never read, and a
// commit with no GitHub user on either side fails. A list GitHub may have cut short exits 2.
//
// The release PR passes (#989; ADR-0002, "Release gate", decisions 1 and 7): base `release` and
// head `main`, both branches of this repository, as scripts/release-pr.sh opens it. Its range is
// only what already merged into main, where this guard judged each PR, and only a PR reaches main.
// The event and GitHub's current answer must both name exactly those two refs; anything else,
// a cherry-pick PR into release included, is judged as before. A label or title never counts.
//
// Usage: node .github/scripts/acceptance-guard.mjs   ($GITHUB_EVENT_PATH; REST with $GITHUB_TOKEN)
// Exit codes: 0 pass, 1 a bot PR touches tests/acceptance with a commit that isn't the admin's, 2
// could not run (never reads as a pass). Paths and logins print JSON-quoted, so neither can start a
// workflow command.
import { ADMIN, CannotRun, isMain, readEvent } from "./diff.mjs";

const FOLDER = "tests/acceptance";
const RELEASE = { base: "release", head: "main" };
// REST's "Get a commit" lists at most this many files, so a list that long may be cut short.
const COMMIT_FILES_MAX = 3000;

/** Whether a PR author is a bot: a `[bot]` login, or GitHub's `Bot` type. */
export const isBot = (user) => /\[bot\]$/i.test(user?.login ?? "") || user?.type === "Bot";

/** Whether a repo-relative path is tests/acceptance or under it, in any case. */
export const inAcceptance = (path) => {
	const p = path?.toLowerCase();
	return p === FOLDER || p?.startsWith(`${FOLDER}/`) === true;
};

/** Whether a commit's GitHub user (its `author` or `committer` as REST maps it) is the admin. */
export const isAdmin = (user) => user?.login?.toLowerCase() === ADMIN && user.type === "User";

// The paths under the folder that a list of REST file entries names, a rename's old path included.
// The Set is kept on purpose (#425): REST's file statuses include `copied`, whose `previous_filename`
// is a source that stays in the PR and can be listed again as its own entry.
const touchedIn = (files) => [
	...new Set(files.flatMap((f) => [f.filename, f.previous_filename]).filter(inAcceptance)),
];

// One branch end of a PR (`base` or `head`) is `ref` in the repository `repo`. A deleted fork's
// head has no repo, and a fork's `main` is someone else's, so both are false.
const isEnd = (end, ref, repo) => end?.ref === ref && end.repo?.full_name === repo;

/** Whether a PR (the event's or REST's) is the release PR: `release` ← `main`, both in `repo`. */
export const isReleasePr = (pr, repo) =>
	typeof repo === "string" &&
	repo !== "" &&
	isEnd(pr?.base, RELEASE.base, repo) &&
	isEnd(pr?.head, RELEASE.head, repo);

// The verdict, `{ ok, touched, offenders?, message }`; a non-bot author passes without a request.
// `getPull`, `listFiles` (every page), `listCommits` (every page) and `getCommit(sha)` (every page
// of its files) answer as REST does. Throws CannotRun when it can't judge.
export const checkAcceptance = async (event, deps) => {
	const { getPull, listFiles } = deps;
	const pr = event?.pull_request;
	if (!pr?.number || !pr.user?.login) throw new CannotRun("the event has no PR number or author");
	const author = pr.user.login;
	if (!isBot(pr.user))
		return { ok: true, touched: [], message: `${author} isn't a bot (MUST-15.2)` };

	const pull = await getPull();
	// The release PR needs no file list, so a range past REST's 3000 files can't stop it (#989).
	const repo = event.repository?.full_name;
	if (isReleasePr(pr, repo) && isReleasePr(pull, repo))
		return {
			ok: true,
			touched: [],
			message: `the release PR (${RELEASE.base} ← ${RELEASE.head}) carries only merged PRs (#989)`,
		};

	// Without a count, a short list can't be told from a whole one.
	if (!Number.isInteger(pull?.changed_files))
		throw new CannotRun("GitHub gave no file count for the PR");
	const files = await listFiles();
	// REST lists at most 3000 files; a shorter list than the PR's count could hide a touched path.
	if (files.length < pull.changed_files)
		throw new CannotRun(`GitHub listed ${files.length} of the PR's ${pull.changed_files} files`);

	// A rename lists the old path as `previous_filename`, so a move out of the folder counts too.
	const touched = touchedIn(files);
	if (touched.length === 0)
		return { ok: true, touched, message: `${author}'s PR leaves ${FOLDER}/ alone` };

	const offenders = await commitsNotTheAdmins(pull, deps);
	if (offenders.length === 0)
		return {
			ok: true,
			touched,
			offenders,
			message:
				`${author}'s PR touches ${FOLDER}/ only in commits ${ADMIN} authored and committed ` +
				"(#1085, MUST-15.2)",
		};
	return {
		ok: false,
		touched,
		offenders,
		message:
			`${author} is a bot, and ${offenders.length} commit(s) in this PR touch ${FOLDER}/ ` +
			`without ${ADMIN} as both author and committer: ${offenders.map((o) => o.sha).join(", ")}. ` +
			"Agents can't change the acceptance tests (MUST-15.2): drop those changes, " +
			"or the admin makes them in commits of their own (ADR-0007, section 6; #1085).",
	};
};

// The PR's commits that touch the folder without the admin as both author and committer, as
// `{ sha, author, committer }` with each GitHub login, or null when the commit maps to none.
const commitsNotTheAdmins = async (pull, { listCommits, getCommit }) => {
	const offenders = [];
	for (const listed of await everyCommit(pull, listCommits))
		if (await touchesWithoutTheAdmin(listed, getCommit)) offenders.push(offenderOf(listed));
	return offenders;
};

// The PR's commits, all of them: without a count, a short list can't be told from a whole one,
// and REST lists at most 250.
const everyCommit = async (pull, listCommits) => {
	if (!Number.isInteger(pull?.commits))
		throw new CannotRun("GitHub gave no commit count for the PR");
	const commits = await listCommits();
	if (commits.length < pull.commits)
		throw new CannotRun(`GitHub listed ${commits.length} of the PR's ${pull.commits} commits`);
	return commits;
};

const offenderOf = ({ sha, author, committer }) => ({
	sha,
	author: author?.login ?? null,
	committer: committer?.login ?? null,
});

// Whether one listed commit touches the folder without the admin as both author and committer.
// The admin's own commit passes whatever it changes, so its files aren't read.
const touchesWithoutTheAdmin = async (listed, getCommit) => {
	if (isAdmin(listed.author) && isAdmin(listed.committer)) return false;
	const { files } = (await getCommit(listed.sha)) ?? {};
	if (!Array.isArray(files))
		throw new CannotRun(`GitHub gave no file list for commit ${listed.sha}`);
	if (files.length >= COMMIT_FILES_MAX)
		throw new CannotRun(`commit ${listed.sha} lists ${files.length} files, which may be cut short`);
	return touchedIn(files).length > 0;
};

const api = (repo, token) => {
	const base = `${process.env.GITHUB_API_URL ?? "https://api.github.com"}/repos/${repo}/`;
	const get = async (path) => {
		const res = await globalThis.fetch(base + path, {
			headers: {
				accept: "application/vnd.github+json",
				...(token ? { authorization: `Bearer ${token}` } : {}),
			},
		});
		if (!res.ok) throw new CannotRun(`GET ${path} answered ${res.status}`);
		return res.json();
	};
	const all = async (path) => {
		const items = [];
		for (let page = 1; ; page++) {
			const batch = await get(`${path}?per_page=100&page=${page}`);
			items.push(...batch);
			if (batch.length < 100) return items;
		}
	};
	// "Get a commit" pages its `files` (REST's "Get a commit": up to 3000, 300 by default); every
	// page repeats the rest of the commit, so the first page's is kept and the files are joined.
	const commit = async (sha) => {
		const files = [];
		for (let page = 1; ; page++) {
			const c = await get(`commits/${encodeURIComponent(sha)}?per_page=100&page=${page}`);
			if (!Array.isArray(c?.files)) return { ...c, files: page === 1 ? undefined : files };
			files.push(...c.files);
			if (c.files.length < 100) return { ...c, files };
		}
	};
	return { get, all, commit };
};

const main = async () => {
	const event = readEvent();
	const number = event?.pull_request?.number;
	const { get, all, commit } = api(
		event?.repository?.full_name ?? process.env.GITHUB_REPOSITORY,
		process.env.GITHUB_TOKEN,
	);
	const r = await checkAcceptance(event, {
		getPull: () => get(`pulls/${number}`),
		listFiles: () => all(`pulls/${number}/files`),
		listCommits: () => all(`pulls/${number}/commits`),
		getCommit: commit,
	});
	for (const p of r.touched) console.log(`acceptance: ${JSON.stringify(p)}`);
	for (const o of r.offenders ?? [])
		console.log(
			`acceptance: commit ${JSON.stringify(o.sha)} author ${JSON.stringify(o.author)} ` +
				`committer ${JSON.stringify(o.committer)}`,
		);
	if (r.ok) {
		console.log(`acceptance: pass (${r.message})`);
		return 0;
	}
	console.log(`::error title=guard / acceptance::${r.message}`);
	console.error(`acceptance: fail: ${r.message}`);
	return 1;
};

if (isMain(import.meta.url)) {
	try {
		process.exitCode = await main();
	} catch (e) {
		console.error(
			`acceptance: cannot run: ${e instanceof CannotRun ? e.message : (e?.stack ?? e)}`,
		);
		process.exitCode = 2;
	}
}

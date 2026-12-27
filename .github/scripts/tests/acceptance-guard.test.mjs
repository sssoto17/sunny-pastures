import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { checkAcceptance, inAcceptance, isBot, isReleasePr } from "../acceptance-guard.mjs";
import { isAdmin } from "../diff.mjs";

const SCRIPT = fileURLToPath(new URL("../acceptance-guard.mjs", import.meta.url));
const FACTORY = { login: "sunny-factory[bot]", type: "Bot" };
const ADMIN = { login: "sssoto17", type: "User" };
const TEST = "tests/acceptance/a.test.ts";
// The GitHub user lane commits map to (their git email), and GitHub's web-UI committer.
const LANE = { login: "claude", type: "User" };
const WEB_FLOW = { login: "web-flow", type: "User" };

// A commit as the PR's commit list gives it: no files.
const listedAs = ({ sha, author, committer }) => ({ sha, author, committer });
// A commit as REST gives it: `author` and `committer` are the GitHub users its emails map to (null
// when none does), and `files` what it changes, each a name or an entry as REST lists it.
const commit = (sha, author, committer = author, files = []) => ({
	sha,
	author,
	committer,
	files: files.map((f) => (typeof f === "string" ? { filename: f } : f)),
});

const REPO = "sssoto17/sunny-pastures";
const FORK = "someone/sunny-pastures";

// A branch end as REST and the event give it: the ref and the repository it lives in.
const end = (ref, repo = REPO) => ({ ref, repo: repo === null ? null : { full_name: repo } });
// The release PR (#989): base `release`, head `main`, both in this repository, as
// scripts/release-pr.sh opens it through open-pr.sh --release.
const RELEASE_ENDS = { base: end("release"), head: end("main") };
const CHERRY_PICK = { base: end("release"), head: end("989-fix") };
const INTO_MAIN = { base: end("main"), head: end("989-release-guard") };

const event = (user = FACTORY, ends = INTO_MAIN) => ({
	repository: { full_name: REPO },
	pull_request: { number: 384, user, ...ends },
});

// Stands in for REST. A file is a name, or an entry as REST lists it (`previous_filename` for a
// rename). `calls` records the requests, so a non-bot PR can be shown to need none.
// `ends` is the PR's base and head as REST answers them now, which can differ from the event's.
// `commits` are the PR's commits as REST lists them, each with the files it changes; by default
// one commit of the lane's (`claude`, the user lane commits map to) that changes every listed file.
const github = (files, changed = files.length, ends = INTO_MAIN, commits = undefined) => {
	const calls = [];
	const listed = files.map((f) => (typeof f === "string" ? { filename: f } : f));
	const own = commits ?? [commit("c0ffee0", LANE, LANE, listed)];
	const answer = (name, value) => async () => (calls.push(name), value);
	const deps = {
		getPull: answer("pull", { changed_files: changed, commits: own.length, ...ends }),
		listFiles: answer("files", listed),
		listCommits: answer("commits", own.map(listedAs)),
		getCommit: async (sha) => (calls.push(`commit ${sha}`), own.find((c) => c.sha === sha)),
	};
	return { calls, deps };
};

describe("isBot", () => {
	it.each([
		["the factory App", FACTORY],
		["a [bot] login whatever its type says", { login: "dependabot[bot]", type: "User" }],
		["a Bot type whatever its login says", { login: "x", type: "Bot" }],
		["a [BOT] login in another case", { login: "X[BOT]" }],
	])("counts %s as a bot", (_, user) => expect(isBot(user)).toBe(true));

	it.each([
		["the admin", ADMIN],
		["a login that only contains bot", { login: "robot-bot", type: "User" }],
		["a login with [bot] inside it", { login: "a[bot]b", type: "User" }],
	])("doesn't count %s as a bot", (_, user) => expect(isBot(user)).toBe(false));
});

// #1085: the admin is a GitHub user, by login in any case and `User` type, never a git name.
describe("isAdmin", () => {
	it.each([
		["the admin", ADMIN],
		["the admin's login in another case", { login: "SSSoto17", type: "User" }],
	])("is true for %s", (_, user) => expect(isAdmin(user)).toBe(true));

	it.each([
		["no user", null],
		["a bot with the admin's login", { login: "sssoto17", type: "Bot" }],
		["a login that only starts with the admin's", { login: "sssoto17x", type: "User" }],
		["the lane's user", LANE],
		["GitHub's web-UI committer", WEB_FLOW],
		["a user with no type", { login: "sssoto17" }],
	])("is false for %s", (_, user) => expect(isAdmin(user)).toBe(false));
});

describe("inAcceptance", () => {
	it.each([
		TEST,
		"tests/acceptance/attack/t1.test.ts",
		"tests/acceptance/vitest.config.mts",
		"tests/acceptance",
		"Tests/Acceptance/a.ts", // a case-blind filesystem merges it into the folder
	])("is true for %s", (path) => expect(inAcceptance(path)).toBe(true));

	it.each(["apps/web/src/a.ts", "tests/acceptance-notes/a.md", "apps/web/tests/acceptance/a.ts"])(
		"is false for %s",
		(path) => expect(inAcceptance(path)).toBe(false),
	);
});

describe("isReleasePr", () => {
	it("is true for release ← main, both in this repository", () =>
		expect(isReleasePr(RELEASE_ENDS, REPO)).toBe(true));

	it.each([
		["a cherry-pick branch into release", CHERRY_PICK],
		["main into main", { base: end("main"), head: end("main") }],
		["a lane into main", INTO_MAIN],
		["release into main", { base: end("main"), head: end("release") }],
		["a fork's main into release", { base: end("release"), head: end("main", FORK) }],
		["a deleted fork's main", { base: end("release"), head: end("main", null) }],
		["release in another repository", { base: end("release", FORK), head: end("main") }],
		["a head ref only named like main", { base: end("release"), head: end("Main") }],
		["a full ref name", { base: end("release"), head: end("refs/heads/main") }],
		["a base ref only named like release", { base: end("release/v0.5"), head: end("main") }],
		["no head", { base: end("release") }],
		["no base", { head: end("main") }],
		["no PR", undefined],
	])("is false for %s", (_, pr) => expect(isReleasePr(pr, REPO)).toBe(false));

	it.each([
		["no repository", undefined],
		["an empty repository name", ""],
	])("is false with %s to compare against", (_, repo) =>
		expect(isReleasePr({ base: end("release", repo), head: end("main", repo) }, repo)).toBe(false),
	);
});

describe("checkAcceptance", () => {
	// #384, criterion 3: a bot touching the path, renaming into or out of it (and deleting there).
	it.each([
		["changes a file in", ["README.md", TEST]],
		["renames a file into", [{ filename: TEST, previous_filename: "a.test.ts" }]],
		["renames a file out of", [{ filename: "a.test.ts", previous_filename: TEST }]],
		["deletes a file in", [{ filename: TEST, status: "removed" }]],
	])("fails a bot PR that %s tests/acceptance", async (_, files) => {
		const r = await checkAcceptance(event(), github(files).deps);
		expect(r).toMatchObject({ ok: false, touched: [TEST] });
		expect(r.message).toContain("sunny-factory[bot]");
	});

	// #425: a copy lists its source as `previous_filename`, and the source can be listed as well.
	it("names a path once when a copy's source is listed too", async () => {
		const files = [
			{ filename: TEST, status: "modified" },
			{ filename: "tests/acceptance/b.test.ts", status: "copied", previous_filename: TEST },
		];
		const r = await checkAcceptance(event(), github(files).deps);
		expect(r.touched).toEqual([TEST, "tests/acceptance/b.test.ts"]);
	});

	it("passes a bot PR that doesn't touch it", async () => {
		const r = await checkAcceptance(event(), github(["README.md", "b.ts"]).deps);
		expect(r).toMatchObject({ ok: true, touched: [] });
	});

	it("passes the admin touching it, without asking GitHub for the files", async () => {
		const gh = github([TEST]);
		expect((await checkAcceptance(event(ADMIN), gh.deps)).ok).toBe(true);
		expect(gh.calls).toEqual([]);
	});

	// #989: the release PR carries only what already merged into main, where this guard judged each
	// PR on its own, so it passes, without the file list (a long range can pass REST's 3000).
	it("passes the bot's release PR that touches it, without asking for the files", async () => {
		const gh = github([TEST], 3001, RELEASE_ENDS);
		const r = await checkAcceptance(event(FACTORY, RELEASE_ENDS), gh.deps);
		expect(r).toMatchObject({ ok: true, touched: [] });
		expect(r.message).toContain("release PR");
		expect(gh.calls).toEqual(["pull"]);
	});

	// #989, criterion 2: everything that isn't the release PR keeps today's rule.
	it.each([
		["a cherry-pick PR into release", CHERRY_PICK],
		["a PR into main", INTO_MAIN],
		["a fork's main into release", { base: end("release"), head: end("main", FORK) }],
	])("still fails %s from the bot that touches it", async (_, ends) => {
		const r = await checkAcceptance(event(FACTORY, ends), github([TEST], 1, ends).deps);
		expect(r).toMatchObject({ ok: false, touched: [TEST] });
	});

	// Fail-closed: the event and GitHub's current answer must both say release ← main.
	it.each([
		["the event says release PR but GitHub no longer does", RELEASE_ENDS, INTO_MAIN],
		["GitHub says release PR but the event doesn't", INTO_MAIN, RELEASE_ENDS],
	])("still fails when %s", async (_, inEvent, now) => {
		const r = await checkAcceptance(event(FACTORY, inEvent), github([TEST], 1, now).deps);
		expect(r).toMatchObject({ ok: false, touched: [TEST] });
	});

	it("still fails a release PR when the event names another repository", async () => {
		const ev = { ...event(FACTORY, RELEASE_ENDS), repository: { full_name: FORK } };
		const r = await checkAcceptance(ev, github([TEST], 1, RELEASE_ENDS).deps);
		expect(r.ok).toBe(false);
	});

	// #1085: a bot PR passes when every commit that touches the folder is the admin's, as author
	// and as committer, by the GitHub user each maps to.
	describe("admin-authored commits on a bot PR (#1085)", () => {
		const PINS = [
			"tests/acceptance/actions.test.ts",
			"tests/acceptance/farm.test.ts",
			"tests/acceptance/harness/index.ts",
		];
		const SIM = "packages/sim/src/content/index.ts";
		// #946 (the factory's PR for #861) up to 0f1f253, the admin's rules-version-3 pin, as REST
		// listed its commits on 14 Dec 2026: eleven lane commits (three of them merges of main),
		// then the pin. Logins and parents are REST's; a lane commit's files are cut to one path,
		// since REST listed none of them under tests/acceptance/.
		const PR_946 = [
			...[
				"e6f8617f",
				"210f480b",
				"269c8238",
				"dfe98f63",
				"185deb56",
				"43fe3739",
				"2574f234",
				"f49c2fb9",
				"c3e6b223",
				"d2a36c7a",
				"61a82aef",
			].map((sha) => commit(sha, LANE, LANE, [SIM])),
			commit("0f1f2532", ADMIN, ADMIN, PINS),
		];
		const pr = (commits) => github([SIM, ...PINS], 4, INTO_MAIN, commits);

		it("passes #946 at 0f1f253, whose only commit there is the admin's pin", async () => {
			const gh = pr(PR_946);
			const r = await checkAcceptance(event(), gh.deps);
			expect(r).toMatchObject({ ok: true, touched: PINS, offenders: [] });
			expect(r.message).toContain("sssoto17");
			// The admin's commit needs no file list: it passes whatever it changes.
			expect(gh.calls).not.toContain("commit 0f1f2532");
		});

		it("fails #946 with a lane commit on top of the pin that touches the folder", async () => {
			const top = commit("b0710000", LANE, LANE, ["tests/acceptance/farm.test.ts"]);
			const r = await checkAcceptance(event(), pr([...PR_946, top]).deps);
			expect(r).toMatchObject({
				ok: false,
				touched: PINS,
				offenders: [{ sha: "b0710000", author: "claude", committer: "claude" }],
			});
			expect(r.message).toContain("b0710000");
		});

		it("fails #946 with the factory's own commit on top of the pin", async () => {
			const top = commit("b0710001", FACTORY, FACTORY, [
				{ filename: "a.ts", previous_filename: PINS[0] },
			]);
			const r = await checkAcceptance(event(), pr([...PR_946, top]).deps);
			expect(r.offenders).toEqual([
				{ sha: "b0710001", author: "sunny-factory[bot]", committer: "sunny-factory[bot]" },
			]);
		});

		// #1090/#1105: the lane wrote the test (7fe85933), and the admin's fix in the web UI
		// (b992ed2c) has GitHub's `web-flow` as committer. Both fail: the admin must be both.
		it.each([
			["the lane's commit", commit("7fe85933", LANE, WEB_FLOW, [TEST])],
			[
				"the admin's commit with web-flow as committer",
				commit("b992ed2c", ADMIN, WEB_FLOW, [TEST]),
			],
			["the lane's commit with the admin as committer", commit("c0", LANE, ADMIN, [TEST])],
			["a commit whose author has no GitHub user", commit("c1", null, ADMIN, [TEST])],
			["a commit whose committer has no GitHub user", commit("c2", ADMIN, null, [TEST])],
			[
				"a commit by a bot named like the admin",
				commit("c3", { login: "sssoto17", type: "Bot" }, ADMIN, [TEST]),
			],
			[
				"a commit by a login that only contains the admin's",
				commit("c4", { login: "sssoto17x", type: "User" }, ADMIN, [TEST]),
			],
		])("fails %s touching the folder", async (_, c) => {
			const r = await checkAcceptance(event(), github([TEST], 1, INTO_MAIN, [c]).deps);
			expect(r.ok).toBe(false);
			expect(r.offenders.map((o) => o.sha)).toEqual([c.sha]);
		});

		it("names a missing user as null, never as the git name", async () => {
			const r = await checkAcceptance(
				event(),
				github([TEST], 1, INTO_MAIN, [commit("c1", null, null, [TEST])]).deps,
			);
			expect(r.offenders).toEqual([{ sha: "c1", author: null, committer: null }]);
		});

		it("takes the admin's login in any case, as GitHub does", async () => {
			const admin = { login: "SSSoto17", type: "User" };
			const r = await checkAcceptance(event(), pr([commit("c5", admin, admin, PINS)]).deps);
			expect(r.ok).toBe(true);
		});

		// REST gives a merge's files as its diff from its first parent (checked on #946's 43fe3739,
		// 14 Dec 2026: 13 files, as compare from its first parent lists, not 18 from its second), so
		// a lane merge that brings a path under the folder in is a lane commit touching it, and fails.
		it("fails a lane commit whose listed files touch the folder, as a merge's diff would", async () => {
			const merge = commit("m1", LANE, LANE, [PINS[1]]);
			const r = await checkAcceptance(event(), pr([...PR_946, merge]).deps);
			expect(r.offenders.map((o) => o.sha)).toEqual(["m1"]);
		});

		// Fail-closed: a commit list or file list GitHub cut short could hide a commit or a path.
		it("can't run when GitHub lists fewer commits than the PR has", async () => {
			const gh = pr(PR_946);
			const getPull = gh.deps.getPull;
			gh.deps.getPull = async () => ({ ...(await getPull()), commits: 251 });
			await expect(checkAcceptance(event(), gh.deps)).rejects.toThrow(
				"listed 12 of the PR's 251 commits",
			);
		});

		it("can't run when GitHub gives no commit count for the PR", async () => {
			const gh = pr(PR_946);
			const getPull = gh.deps.getPull;
			gh.deps.getPull = async () => ({ ...(await getPull()), commits: undefined });
			await expect(checkAcceptance(event(), gh.deps)).rejects.toThrow("no commit count");
		});

		it("can't run when a commit lists GitHub's most files, which may be cut short", async () => {
			const many = Array.from({ length: 3000 }, (_, i) => `src/f${i}.ts`);
			const c = commit("c6", LANE, LANE, many);
			await expect(checkAcceptance(event(), pr([c]).deps)).rejects.toThrow("3000 files");
		});

		it("can't run when GitHub gives a commit no file list", async () => {
			const gh = pr([commit("c7", LANE)]);
			gh.deps.getCommit = async (sha) => ({ sha, author: LANE, committer: LANE });
			await expect(checkAcceptance(event(), gh.deps)).rejects.toThrow("no file list");
		});

		it("doesn't list commits for a bot PR that leaves the folder alone", async () => {
			const gh = github(["README.md"]);
			expect((await checkAcceptance(event(), gh.deps)).ok).toBe(true);
			expect(gh.calls).toEqual(["pull", "files"]);
		});
	});

	// REST lists at most 3000 files, so a short list could hide a touched path: never a pass.
	it("can't run when GitHub lists fewer files than the PR changes", async () => {
		const r = checkAcceptance(event(), github(["README.md"], 3001).deps);
		await expect(r).rejects.toThrow("listed 1 of the PR's 3001");
	});

	// Without a count, a short list can't be told from a whole one: never a pass.
	it("can't run when GitHub gives no file count for the PR", async () => {
		const r = checkAcceptance(event(), github([TEST], null).deps);
		await expect(r).rejects.toThrow("no file count");
	});

	it.each([
		["no pull request", { repository: {} }],
		["no author", { pull_request: { number: 1 } }],
		["no number", { pull_request: { user: FACTORY } }],
	])("can't run on an event with %s", async (_, ev) => {
		await expect(checkAcceptance(ev, github([]).deps)).rejects.toThrow("no PR number or author");
	});
});

describe("acceptance-guard.mjs", () => {
	let dir;
	let server;
	afterEach(async () => {
		if (dir) rmSync(dir, { recursive: true, force: true });
		if (server) await new Promise((done) => server.close(done));
		dir = server = undefined;
	});

	// A fake REST API on localhost: GITHUB_API_URL points the script at it, as Actions sets it. A
	// list answers one page at a time, as REST does: `per_page` (default 30) from `page` (default 1).
	const serve = async (routes) => {
		const seen = [];
		server = createServer((req, res) => {
			seen.push(`${req.method} ${req.url}`);
			const url = new URL(req.url, "http://fake");
			let answer = routes[`${req.method} ${url.pathname}`];
			const size = Number(url.searchParams.get("per_page") ?? 30);
			const page = Number(url.searchParams.get("page") ?? 1);
			const slice = (list) => list.slice((page - 1) * size, page * size);
			// A list pages as itself; a commit pages its `files` ("Get a commit": 300 by default); a
			// function answers for the page it's given.
			if (typeof answer === "function") answer = answer(page);
			else if (Array.isArray(answer)) answer = slice(answer);
			else if (Array.isArray(answer?.files)) answer = { ...answer, files: slice(answer.files) };
			res.writeHead(answer ? 200 : 404, { "content-type": "application/json" });
			res.end(JSON.stringify(answer ?? {}));
		});
		await new Promise((done) => server.listen(0, "127.0.0.1", done));
		return { seen, url: `http://127.0.0.1:${server.address().port}` };
	};
	const P = "/repos/sssoto17/sunny-pastures";
	// By default the PR is one lane commit that changes every file, as `github` above has it.
	const routes = (files, ends = INTO_MAIN, commits = [commit("c0ffee0", LANE, LANE, files)]) => ({
		[`GET ${P}/pulls/384`]: { changed_files: files.length, commits: commits.length, ...ends },
		[`GET ${P}/pulls/384/files`]: files.map((filename) => ({ filename })),
		[`GET ${P}/pulls/384/commits`]: commits.map(listedAs),
		...Object.fromEntries(commits.map((c) => [`GET ${P}/commits/${c.sha}`, c])),
	});

	// An async child: spawnSync would block the event loop the fake server answers on.
	const run = async (ev, api = "http://127.0.0.1:9") => {
		dir = mkdtempSync(join(tmpdir(), "acceptance-guard-"));
		const path = join(dir, "event.json");
		if (ev !== undefined) writeFileSync(path, JSON.stringify(ev));
		const child = spawn(process.execPath, [SCRIPT], {
			env: {
				PATH: process.env.PATH,
				GITHUB_EVENT_PATH: path,
				GITHUB_API_URL: api,
				GITHUB_TOKEN: "test",
			},
		});
		let out = "";
		child.stdout.on("data", (c) => (out += c));
		child.stderr.on("data", (c) => (out += c));
		const status = await new Promise((done) => child.on("close", done));
		return { status, out };
	};

	it("exits 1 and names the path, JSON-quoted, for a bot PR that touches it", async () => {
		const api = await serve(routes(["tests/acceptance/farm.test.ts"]));
		const r = await run(event(), api.url);
		expect(r.status).toBe(1);
		expect(r.out).toContain("::error title=guard / acceptance::");
		expect(r.out).toContain('"tests/acceptance/farm.test.ts"');
	});

	const hundred = () => Array.from({ length: 100 }, (_, i) => `src/f${i}.ts`);
	const fileRequests = (api) => api.seen.filter((s) => s.includes("/files"));

	// #425: REST lists 100 files a page, so a PR of 101 files needs page 2, and the touched path is
	// the 101st. A loop that stops after page 1 lists 100 of 101 and exits 2; one that never moves
	// to page 2 never ends.
	it("reads every page of the file list, and fails on a path only page 2 lists", async () => {
		const files = hundred();
		const api = await serve(routes([...files, "tests/acceptance/farm.test.ts"]));
		const r = await run(event(), api.url);
		expect(r.status).toBe(1);
		expect(r.out).toContain('"tests/acceptance/farm.test.ts"');
		expect(fileRequests(api)).toEqual([
			`GET ${P}/pulls/384/files?per_page=100&page=1`,
			`GET ${P}/pulls/384/files?per_page=100&page=2`,
		]);
	});

	it("stops at the empty page after a full one, and passes 100 untouched files", async () => {
		const api = await serve(routes(hundred()));
		const r = await run(event(), api.url);
		expect(r.status).toBe(0);
		expect(fileRequests(api)).toHaveLength(2);
	});

	// #1085: #946's shape, lane commits and then the admin's pin, over the real requests.
	const PIN = "tests/acceptance/farm.test.ts";
	const lane = (n, files = ["src/a.ts"]) =>
		Array.from({ length: n }, (_, i) =>
			commit(`1a4e${String(i).padStart(4, "0")}`, LANE, LANE, files),
		);
	const commitRequests = (api) => api.seen.filter((s) => s.includes(`${P}/commits/`));
	// Serves a PR of these files and commits and runs the script against it.
	const runOn = async (files, commits) => {
		const api = await serve(routes(files, INTO_MAIN, commits));
		return { api, ...(await run(event(), api.url)) };
	};

	it("exits 0 for a bot PR whose only commit in the folder is the admin's", async () => {
		const commits = [...lane(2), commit("0f1f2532", ADMIN, ADMIN, [PIN])];
		const { api, ...r } = await runOn(["src/a.ts", PIN], commits);
		expect(r.status).toBe(0);
		expect(r.out).toContain("acceptance: pass");
		// The lane's commits have their files read; the admin's needs none.
		expect(commitRequests(api)).toEqual([
			`GET ${P}/commits/1a4e0000?per_page=100&page=1`,
			`GET ${P}/commits/1a4e0001?per_page=100&page=1`,
		]);
	});

	it("exits 1 and names the commit, JSON-quoted, when a lane commit touches the folder", async () => {
		const commits = [commit("0f1f2532", ADMIN, ADMIN, [PIN]), ...lane(1, [PIN])];
		const r = await runOn([PIN], commits);
		expect(r.status).toBe(1);
		expect(r.out).toContain('acceptance: commit "1a4e0000" author "claude" committer "claude"');
	});

	// REST lists a PR's commits 100 a page, so the lane commit only page 2 lists must be read.
	it("reads every page of the commit list, and fails on a commit only page 2 lists", async () => {
		const commits = [...lane(100), commit("b0710000", LANE, LANE, [PIN])];
		const { api, ...r } = await runOn(["src/a.ts", PIN], commits);
		expect(r.status).toBe(1);
		expect(r.out).toContain('"b0710000"');
		expect(api.seen.filter((s) => s.includes("/pulls/384/commits"))).toEqual([
			`GET ${P}/pulls/384/commits?per_page=100&page=1`,
			`GET ${P}/pulls/384/commits?per_page=100&page=2`,
		]);
	});

	// "Get a commit" pages its files too: a folder path only page 2 lists must count.
	it("reads every page of a commit's files, and fails on a path only page 2 lists", async () => {
		const commits = [commit("b0710000", LANE, LANE, [...hundred(), PIN])];
		const { api, ...r } = await runOn([PIN], commits);
		expect(r.status).toBe(1);
		expect(commitRequests(api)).toEqual([
			`GET ${P}/commits/b0710000?per_page=100&page=1`,
			`GET ${P}/commits/b0710000?per_page=100&page=2`,
		]);
	});

	// A later page of a commit's files without a list could hide a path: never a pass.
	it("exits 2 when a later page of a commit's files has no list", async () => {
		const c = commit("b0710000", LANE, LANE, hundred());
		// Page 1 is a full page of 100 files; page 2 answers without a `files` list.
		const api = await serve({
			...routes([PIN], INTO_MAIN, [c]),
			[`GET ${P}/commits/b0710000`]: (page) => (page === 1 ? c : { sha: c.sha }),
		});
		const r = await run(event(), api.url);
		expect(r.status).toBe(2);
		expect(r.out).toContain("no files on page 2 of commit b0710000");
	});

	it("exits 0 for the bot's release PR that touches it, reading only the PR", async () => {
		const api = await serve(routes(["tests/acceptance/farm.test.ts"], RELEASE_ENDS));
		const r = await run(event(FACTORY, RELEASE_ENDS), api.url);
		expect(r.status).toBe(0);
		expect(r.out).toContain("acceptance: pass");
		expect(api.seen).toEqual([`GET ${P}/pulls/384`]);
	});

	it("exits 1 for the bot's cherry-pick PR into release that touches it", async () => {
		const api = await serve(routes(["tests/acceptance/farm.test.ts"], CHERRY_PICK));
		const r = await run(event(FACTORY, CHERRY_PICK), api.url);
		expect(r.status).toBe(1);
	});

	it("exits 0 for the admin with no request at all", async () => {
		const api = await serve({});
		const r = await run(event(ADMIN), api.url);
		expect(r.status).toBe(0);
		expect(api.seen).toEqual([]);
	});

	it("exits 2, never a pass, when GitHub can't be read", async () => {
		const api = await serve({});
		const r = await run(event(), api.url);
		expect(r.status).toBe(2);
		expect(r.out).toContain("cannot run");
	});

	it("exits 2, never a pass, without an event", async () => {
		const r = await run(undefined);
		expect(r.status).toBe(2);
		expect(r.out).toContain("cannot run");
	});
});

// #384, criterion 2, and ADR-0002 (area 2): a required check reports on every PR, and the PR can't
// switch off the copy of the script that judges it.
describe("acceptance-guard.yml", () => {
	const yml = readFileSync(
		fileURLToPath(new URL("../../workflows/acceptance-guard.yml", import.meta.url)),
		"utf8",
	);
	const code = yml.replace(/^\s*#.*$/gm, "");
	const block = (key) => code.match(new RegExp(`^${key}:\\n((?:[ \\t]+.*\\n|\\n)*)`, "m"))?.[1];

	it("runs on every pull request, with no path filter", () => {
		const on = block("on");
		expect(on).toBeDefined();
		expect(on.match(/^ {2}[\w_]+:/gm)).toEqual(["  pull_request:"]);
		expect(on).not.toMatch(/paths/);
	});

	// A skipped required check reads as passing (ADR-0002, #312).
	it("never skips the job", () => {
		expect(block("jobs")).not.toMatch(/^\s+if:/m);
		expect(code).toMatch(/name: guard \/ acceptance\n/);
	});

	it("asks for read-only scopes and persists no credentials", () => {
		expect(code).not.toMatch(/:\s*write\b/);
		expect(code.match(/uses: actions\/checkout@/g)).toHaveLength(2);
		expect(code.match(/persist-credentials: false/g)).toHaveLength(2);
	});

	// #1085: the script reads ADMIN from diff.mjs, the one module the step copies beside it; a
	// module left behind makes every run exit 2. Each relative import is copied from both branches.
	it("copies every module the script imports next to it", () => {
		const script = readFileSync(SCRIPT, "utf8");
		const imports = [...script.matchAll(/^import .* from "\.\/([\w-]+\.mjs)";$/gm)].map(
			(m) => m[1],
		);
		expect(imports).toEqual(["diff.mjs"]);
		const cps = [...code.matchAll(/^\s*cp (.*) "\$dir\/"$/gm)].map((m) => m[1]);
		expect(cps).toHaveLength(2);
		for (const cp of cps)
			for (const name of ["acceptance-guard.mjs", ...imports])
				expect(cp).toContain(`.github/scripts/${name}`);
	});

	it("runs the default branch's script, with the token in env only", () => {
		expect(code).toContain("ref: ${{ github.event.repository.default_branch }}");
		expect(code).toContain('node "$RUNNER_TEMP/acceptance-guard/acceptance-guard.mjs"');
		expect(code).toMatch(/env:\n\s+GITHUB_TOKEN: \$\{\{ github\.token \}\}/);
		for (const run of code.match(/run: [\s\S]*?(?=\n\s+- |\n\s+env:|$)/g) ?? [])
			expect(run).not.toContain("${{");
	});
});

// workflow-jobs.mjs: GitHub Actions workflows as the floor guard reads them (#308, #530): the jobs
// it guards, the required checks from ADR-0002's table, and which jobs and steps back one.

export const GUARDED_JOBS = new Set([
	"floor",
	"stack",
	"stack-base",
	"code-owned",
	"acceptance-guard",
]);
// The required checks (#308): the check names in the first column of ADR-0002 area 2's check-name
// table, its one source (admin, 22 Nov). The table is a superset of ruleset `main checks`, so it
// errs towards required. Empty when the file has no such table.
export const CHECK_TABLE = "docs/adr/0002-github-platform.md";
export const requiredChecks = (lines) => {
	const start = lines.findIndex((l) => /^\|\s*Check\s*\|\s*Covers\s*\|\s*$/.test(l));
	if (start === -1) return [];
	const out = [];
	for (const l of lines.slice(start + 2)) {
		if (!l.startsWith("|")) break;
		for (const m of (l.split("|")[1] ?? "").matchAll(/`([\w-]+ \/ [\w-]+)`/g)) out.push(m[1]);
	}
	return out;
};
// A workflow's jobs under `jobs:`: each one's `name:`, the check name a ruleset matches (ADR-0002,
// area 2), and the jobs it `needs:`, inline, as a flow list or as a block list.
const unquote = (s) => s.trim().replace(/^(["'])(.*)\1$/, "$2");
const workflowJobs = (lines) => {
	const jobs = new Map();
	let inJobs = false;
	let job = null;
	let needsBlock = false;
	for (const raw of lines) {
		const l = raw.replace(/\s+#.*$/, "");
		if (/^\S/.test(l)) {
			inJobs = /^jobs:\s*$/.test(l);
			job = null;
			continue;
		}
		if (!inJobs) continue;
		const id = /^ {2}([\w-]+):\s*$/.exec(l);
		if (id) {
			job = { name: null, needs: [] };
			jobs.set(id[1], job);
			needsBlock = false;
			continue;
		}
		if (!job) continue;
		const item = needsBlock && /^ {4,}-\s*(\S+)\s*$/.exec(l);
		if (item) {
			job.needs.push(unquote(item[1]));
			continue;
		}
		needsBlock = false;
		const name = /^ {4}name:\s*(.+)$/.exec(l);
		if (name) job.name = unquote(name[1]);
		const needs = /^ {4}needs:\s*(.*)$/.exec(l);
		if (needs) {
			const list = needs[1].trim().replace(/^\[|\]$/g, "");
			job.needs.push(...list.split(",").map(unquote).filter(Boolean));
			needsBlock = !list;
		}
	}
	return jobs;
};
// Whether line `n` (1-based) of a workflow backs a required check: it sits in a job named as one,
// in a guarded job, or in a job one of those `needs:` (a skipped dependency skips the required job,
// and a skipped required job reports as passing). Errs towards yes: with no table (`required` is
// null), in a composite action (any job may use it) and outside any job. A job's `name:` at the
// merge base counts too (`baseLines`), so renaming a required job doesn't free it (review of #538).
export const backsRequired = (path, lines, required, baseLines = []) => {
	if (!required || !path.startsWith(".github/workflows/")) return () => true;
	const jobs = workflowJobs(lines);
	const wasRequired = new Set(
		[...workflowJobs(baseLines)].filter(([, j]) => required.has(j.name)).map(([id]) => id),
	);
	const backing = new Set();
	const visit = (id) => {
		if (backing.has(id) || !jobs.has(id)) return;
		backing.add(id);
		for (const n of jobs.get(id).needs) visit(n);
	};
	for (const [id, j] of jobs)
		if (GUARDED_JOBS.has(id) || required.has(j.name) || wasRequired.has(id)) visit(id);
	return (n) => {
		const id = jobOf(lines, n);
		return id === null || !jobs.has(id) || backing.has(id);
	};
};
// The id of the workflow job a line sits in (a two-space-indented key under `jobs:`), or null.
export const jobOf = (lines, n) => {
	for (let i = n - 1; i >= 0; i--) {
		const l = lines[i] ?? "";
		const m = /^ {2}([\w-]+):\s*$/.exec(l);
		if (m) return m[1];
		if (/^\S/.test(l)) return null;
	}
	return null;
};

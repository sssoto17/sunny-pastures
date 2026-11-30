import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// #659: the factory prompt says what a refused commit means and keeps every review in the
// foreground, and the run always ends with a FACTORY line.
describe(".github/factory-prompt.md (#659)", () => {
	const prompt = readFileSync(
		fileURLToPath(new URL("../../factory-prompt.md", import.meta.url)),
		"utf8",
	).replace(/\s+/g, " ");

	it("names the commit gates and says a refusal is read, fixed or a stop with its reason", () => {
		expect(prompt).toContain(".claude/hooks/fallow-gate.sh");
		expect(prompt).toMatch(/read the reason/i);
		expect(prompt).toContain("FACTORY stopped: <reason>");
		expect(prompt).toMatch(/never retry the same commit unchanged/i);
		expect(prompt).toMatch(/never bypass a gate/i);
	});

	it("forbids background agents and tasks, and ending a turn while waiting for one", () => {
		expect(prompt).toMatch(/never run an agent, a subagent or a command in the background/i);
		expect(prompt).toContain("`run_in_background`");
		expect(prompt).toMatch(/never end your turn while waiting/i);
		expect(prompt).toMatch(/reviews run in the foreground or not at all/i);
	});

	it("always ends with a FACTORY line", () => {
		expect(prompt).toMatch(/every run ends with a `FACTORY` line/i);
	});
});

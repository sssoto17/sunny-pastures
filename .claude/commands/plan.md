---
# Vendored from addyosmani/agent-skills, .claude/commands/plan.md, at commit
# aeac41d4d005999432bb7312f7ff06383a91d59d (the ref skills-lock.json pins his skills at);
# the upstream file's sha256: 91d961b2a7011209bc6771c176932e72e11b99d0c524e3f63c9f2e2a94fbc993.
# Copied unchanged below this header (admin, 28 Nov 2026, on #723; ADR-0012, D5). How /factory
# reads it in an unattended run: .claude/commands/factory.md, step 3.
description: Break work into small verifiable tasks with acceptance criteria and dependency ordering
---

Invoke the agent-skills:planning-and-task-breakdown skill.

Read the existing spec (SPEC.md or equivalent) and the relevant codebase sections. Then:

1. Enter plan mode — read only, no code changes
2. Identify the dependency graph between components
3. Slice work vertically (one complete path per task, not horizontal layers)
4. Write tasks with acceptance criteria and verification steps
5. Add checkpoints between phases
6. Present the plan for human review

Save the plan to tasks/plan.md and task list to tasks/todo.md.

If tasks/plan.md or tasks/todo.md already exists with unchecked tasks for different work, stop and ask before writing — never silently overwrite an incomplete plan.

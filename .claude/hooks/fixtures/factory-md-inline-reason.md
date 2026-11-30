<!-- Fixture for factory-md-guard.test.sh (#769): appended to a copy of factory.md, it adds four
commands that type a reason or question inline, each of which the self-edit guard refuses. -->

## A stop with an inline reason (the fixture)

```bash
scripts/factory/finish.sh stop --reason "needs `pnpm db:start`"
```

Or in prose: ``scripts/factory/finish.sh stop --reason "needs `pnpm test`"``.

Or ask inline: `scripts/factory/triage-stop.sh <N> --question "$(cat <file>)"`.

```sh
bash scripts/factory/finish.sh stop --reason "$(cat <file>)"
```

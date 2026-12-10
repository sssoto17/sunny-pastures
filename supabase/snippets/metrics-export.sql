-- The playtest metrics (MUST-19; #966) for one window, `from` inclusive to `to` exclusive, as three
-- result sets: latency per route and phase, the reconciliation rate, and the unlock curves.
--
-- Run it as the admin role (game_api may only insert). `read -s` takes the URL without echoing it,
-- so no credential reaches the terminal or the shell history:
--
--   read -rs -p 'Database URL: ' METRICS_DB_URL && echo && export METRICS_DB_URL
--   psql "$METRICS_DB_URL" -v from=2026-12-15 -v to=2026-12-18 -f supabase/snippets/metrics-export.sql
--   unset METRICS_DB_URL
--
-- Locally, `pnpm db:env` writes ADMIN_DATABASE_URL to .env: `set -a; . ./.env; set +a`, then pass
-- "$ADMIN_DATABASE_URL" instead. Add `--csv -o metrics.csv` to keep the output for the analysis.

-- MUST-19.1: p50 and p95 per route and phase, in ms, from the Server-Timing phases. A phase that
-- never ran (a 401 has no load) has no value and doesn't count.
select
	sample.route,
	phase.name as phase,
	count(*) as samples,
	round(percentile_cont(0.5) within group (order by phase.ms)::numeric, 3) as p50_ms,
	round(percentile_cont(0.95) within group (order by phase.ms)::numeric, 3) as p95_ms
from game.latency_samples as sample
cross join lateral (
	values
		(1, 'load', sample.load_ms),
		(2, 'sim', sample.sim_ms),
		(3, 'commit', sample.commit_ms),
		(4, 'total', sample.total_ms)
) as phase (position, name, ms)
where sample.at >= :'from'::timestamptz and sample.at < :'to'::timestamptz and phase.ms is not null
group by sample.route, phase.position, phase.name
order by sample.route, phase.position;

-- MUST-19.2: reconciliations ÷ predicted actions, over every batch the clients reported.
select
	count(distinct farm_id) as farms,
	count(*) as batches,
	coalesce(sum(predicted), 0) as predicted,
	coalesce(sum(reconciled), 0) as reconciled,
	round(sum(reconciled)::numeric / nullif(sum(predicted), 0), 4) as reconciliation_rate
from game.reconciliation_reports
where at >= :'from'::timestamptz and at < :'to'::timestamptz;

-- MUST-19.3: time from farm creation to each Level and facility tier, in minutes, Levels first.
select
	kind,
	reached,
	count(distinct farm_id) as farms,
	round(min(since_created_ms) / 60000.0, 1) as min_minutes,
	round((percentile_cont(0.5) within group (order by since_created_ms) / 60000.0)::numeric, 1)
		as p50_minutes,
	round((percentile_cont(0.95) within group (order by since_created_ms) / 60000.0)::numeric, 1)
		as p95_minutes,
	round(max(since_created_ms) / 60000.0, 1) as max_minutes
from game.unlock_events
where at >= :'from'::timestamptz and at < :'to'::timestamptz
group by kind, reached
order by kind, (case when kind = 'level' then reached::integer end), reached;

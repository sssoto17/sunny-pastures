-- The unattended playtest's data per participant (MUST-18): what the game already stores, read-only.
-- A participant's farm is found by the farm name they gave in form 1, which is its display name. Pass
-- only names whose player agreed there, with no space after a comma. Run it as the admin role, with
-- METRICS_DB_URL read as metrics-export.sql says:
--
--   psql "$METRICS_DB_URL" -v codes="BlueCow47,Red Hen 12" -f supabase/snippets/playtest-export.sql
--
-- It prints no email, name or account id. A name with more than one farm shows as farm 1, 2 and so on.
-- The Level comes from the metrics, so without METRICS_ENABLED it stays 1.
begin transaction read only;

\set farms 'select upper(trim(p.display_name)) as code, p.player_id as farm_id, u.created_at as opened, row_number() over (partition by upper(trim(p.display_name)) order by u.created_at, p.player_id) as farm from game.players as p join auth.users as u on u.id = p.player_id where upper(trim(p.display_name)) = any (string_to_array(upper(:\'codes\'), \',\'))'

-- One row per farm: how far it came, whether it was linked to Google, and in how many browsers.
select
	f.code,
	f.farm,
	f.opened,
	(select count(*) from game.actions as a where a.farm_id = f.farm_id) as actions,
	(select coalesce(max(e.reached::integer), 1) from game.unlock_events as e
		where e.farm_id = f.farm_id and e.kind = 'level') as level,
	(select min(i.created_at) from auth.identities as i
		where i.user_id = f.farm_id and i.provider = 'google') as google_linked,
	(select count(distinct s.user_agent) from auth.sessions as s where s.user_id = f.farm_id)
		as browsers
from (:farms) as f
order by f.code, f.farm;

-- One row per sitting: a run of actions with no gap of 30 minutes or more, and the time away before it.
with gaps as (
	select f.code, f.farm, a.farm_id, a.seq, a.at,
		a.at - lag(a.at) over (partition by a.farm_id order by a.seq) as gap
	from (:farms) as f
	join game.actions as a on a.farm_id = f.farm_id
), sittings as (
	select *, count(*) filter (where gap >= 1800000) over (partition by farm_id order by seq) + 1
		as sitting
	from gaps
)
select
	code,
	farm,
	sitting,
	to_timestamp(min(at) / 1000.0) as first_action,
	to_timestamp(max(at) / 1000.0) as last_action,
	round((max(at) - min(at)) / 60000.0, 1) as minutes,
	count(*) as actions,
	round(max(gap) filter (where gap >= 1800000) / 3600000.0, 1) as hours_away_before
from sittings
group by code, farm, farm_id, sitting
order by code, farm, sitting;

-- Every action in order: what each participant did, and when.
select f.code, f.farm, a.seq, to_timestamp(a.at / 1000.0) as at, a.action
from (:farms) as f
join game.actions as a on a.farm_id = f.farm_id
order by f.code, f.farm, a.seq;

rollback;

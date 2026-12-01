-- Rocket League-style ranks and timed practice tests.
--
-- Ranks: each local study day with at least 3 graded answers is one rated "match". Points (MMR)
-- move by how the day's average score compares to what's expected at your rank, so climbing gets
-- harder the higher you go. The first 5 matches are placement matches with bigger swings.
-- Each missed day costs 15 points while you have an exam coming up (no penalty between semesters).
-- Rank names and divisions are computed from MMR in the app (src/lib/ranks.ts).

alter table public.profiles
  add column if not exists mmr integer not null default 0,
  add column if not exists peak_mmr integer not null default 0,
  add column if not exists matches_played integer not null default 0,
  add column if not exists last_match_on date;

create table if not exists public.rank_matches (
  user_id uuid not null references auth.users (id) on delete cascade,
  played_on date not null,
  kind text not null check (kind in ('session', 'missed')),
  items integer not null default 0,
  avg_score real,
  delta integer not null,
  mmr_after integer not null,
  placement boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, played_on)
);

-- RLS: students read only their own match history. All writes go through the service role
-- (rate_today / apply_rank_decay), so nobody can award themselves points from the browser.
alter table public.rank_matches enable row level security;
create policy "Read own rank matches" on public.rank_matches
  for select to authenticated using (user_id = (select auth.uid()));

-- Missed days since the last match cost 15 points each, but only for placed players with an exam coming up.
create or replace function public.apply_rank_decay(p_user uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_tz text; v_today date; v_last date; v_matches int; v_mmr int; v_d date; v_lost int := 0; v_new int;
begin
  select coalesce(timezone, 'America/New_York'), last_match_on, matches_played, mmr
    into v_tz, v_last, v_matches, v_mmr
    from public.profiles where id = p_user for update;
  if not found or v_last is null or v_matches < 5 then return 0; end if;
  v_today := (now() at time zone v_tz)::date;

  v_d := greatest(v_last + 1, v_today - 14);
  while v_d < v_today loop
    if exists (select 1 from public.exams e where e.user_id = p_user and e.exam_date >= v_d and e.created_at::date <= v_d)
       and not exists (select 1 from public.rank_matches m where m.user_id = p_user and m.played_on = v_d) then
      v_new := greatest(0, v_mmr - 15);
      insert into public.rank_matches (user_id, played_on, kind, items, delta, mmr_after)
        values (p_user, v_d, 'missed', 0, v_new - v_mmr, v_new);
      v_lost := v_lost + (v_mmr - v_new);
      v_mmr := v_new;
    end if;
    v_d := v_d + 1;
  end loop;

  if v_lost > 0 then
    update public.profiles set mmr = v_mmr where id = p_user;
  end if;
  return v_lost;
end $$;

-- Rates today's session as a match. Safe to call repeatedly: a second session the same day
-- re-rates the whole day instead of adding another match.
create or replace function public.rate_today(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_tz text; v_today date; v_items int; v_avg real; v_mmr int; v_matches int; v_peak int;
  v_existing public.rank_matches%rowtype; v_has_existing boolean;
  v_before int; v_placement boolean; v_k int; v_expected real; v_delta int; v_after int;
begin
  perform public.apply_rank_decay(p_user);

  select coalesce(timezone, 'America/New_York'), mmr, matches_played, peak_mmr
    into v_tz, v_mmr, v_matches, v_peak
    from public.profiles where id = p_user for update;
  if not found then return jsonb_build_object('recorded', false, 'items', 0, 'needed', 3); end if;
  v_today := (now() at time zone v_tz)::date;

  select count(*), avg(score) into v_items, v_avg
    from public.attempts
    where user_id = p_user and mode <> 'reexplain' and score is not null
      and (created_at at time zone v_tz)::date = v_today;
  if v_items < 3 then
    return jsonb_build_object('recorded', false, 'items', v_items, 'needed', 3);
  end if;

  select * into v_existing from public.rank_matches
    where user_id = p_user and played_on = v_today and kind = 'session';
  v_has_existing := found;

  if v_has_existing then
    v_before := v_existing.mmr_after - v_existing.delta;
    v_placement := v_existing.placement;
  else
    v_placement := v_matches < 5;
    v_before := case when v_matches = 0 then 400 else v_mmr end; -- first placement starts mid-Silver
  end if;

  v_k := case when v_placement then 75 else 30 end;
  v_expected := least(4.6, 2.5 + 2.0 * v_before / 1650.0);
  v_delta := greatest(-v_k, least(v_k, round(v_k * (v_avg - v_expected) / 2.5)::int));
  v_after := greatest(0, v_before + v_delta);
  v_delta := v_after - v_before;

  insert into public.rank_matches (user_id, played_on, kind, items, avg_score, delta, mmr_after, placement)
    values (p_user, v_today, 'session', v_items, v_avg, v_delta, v_after, v_placement)
    on conflict (user_id, played_on) do update
      set kind = 'session', items = excluded.items, avg_score = excluded.avg_score,
          delta = excluded.delta, mmr_after = excluded.mmr_after, placement = excluded.placement,
          created_at = now();

  update public.profiles set
    mmr = v_after,
    peak_mmr = greatest(v_peak, case when v_placement and v_matches + (case when v_has_existing then 0 else 1 end) < 5 then 0 else v_after end),
    matches_played = v_matches + (case when v_has_existing then 0 else 1 end),
    last_match_on = v_today
  where id = p_user;

  return jsonb_build_object(
    'recorded', true, 'items', v_items, 'avg', round(v_avg::numeric, 2),
    'delta', v_delta, 'mmr', v_after, 'placement', v_placement,
    'matches_played', v_matches + (case when v_has_existing then 0 else 1 end),
    'rerated', v_has_existing
  );
end $$;

revoke all on function public.apply_rank_decay(uuid) from public, anon, authenticated;
revoke all on function public.rate_today(uuid) from public, anon, authenticated;
grant execute on function public.apply_rank_decay(uuid) to service_role;
grant execute on function public.rate_today(uuid) to service_role;

-- Leaderboard: everyone who finished placement, ordered by MMR.
drop function if exists public.get_leaderboard(integer);
create function public.get_leaderboard(p_limit integer default 50)
returns table (place bigint, display_name text, school text, mmr integer, streak_days integer, is_me boolean)
language sql
stable
security definer
set search_path to ''
as $$
  select rank() over (order by p.mmr desc) as place,
         p.display_name, p.school, p.mmr, p.streak_days,
         p.id = auth.uid() as is_me
  from public.profiles p
  where p.matches_played >= 5
  order by p.mmr desc
  limit least(p_limit, 100);
$$;

create or replace function public.my_place()
returns bigint
language sql
stable
security definer
set search_path to ''
as $$
  select place from (
    select id, rank() over (order by mmr desc) as place
    from public.profiles where matches_played >= 5
  ) r where id = auth.uid();
$$;

revoke all on function public.get_leaderboard(integer) from public, anon;
revoke all on function public.my_place() from public, anon;
grant execute on function public.get_leaderboard(integer) to authenticated;
grant execute on function public.my_place() to authenticated;

-- Timed practice tests: generated problems from one exam, graded one by one.
create table if not exists public.practice_tests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exam_id uuid not null references public.exams (id) on delete cascade,
  minutes smallint not null check (minutes between 5 and 180),
  problems jsonb not null,                 -- [{ concept_id, title, problem }]
  results jsonb not null default '[]'::jsonb, -- per problem: grade or null
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  score_percent real
);
create index if not exists practice_tests_user_idx on public.practice_tests (user_id, started_at desc);

-- RLS: students read only their own tests. Creating, grading, and finishing go through the service role.
alter table public.practice_tests enable row level security;
create policy "Read own practice tests" on public.practice_tests
  for select to authenticated using (user_id = (select auth.uid()));

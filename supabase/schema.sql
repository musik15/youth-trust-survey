-- Survey backend for Supabase (PostgreSQL).
-- Run once: Supabase dashboard > SQL Editor > New query > paste this file > Run.
-- It is safe to run again: everything uses "if not exists" / "create or replace".
--
-- What it sets up
--   public.responses        one row per completed survey (the table you analyse)
--   comment filter          a trigger that drops a bad comment but keeps the rest of the answers
--   public.get_aggregate()  anonymous counts and histograms for the results page (only from 10 answers)
--   public.responses_scored a view with the trust / engagement scores for analysis (owner only)
--
-- Security model
--   The browser uses the public "anon" key. It may INSERT a row and call get_aggregate(). Nothing else:
--   it cannot read, change or delete rows, so nobody can download other people's answers or comments.
--   You read the data in the dashboard (Table Editor / SQL Editor), where you act as the owner.

create schema if not exists survey_private;
revoke all on schema survey_private from public;

/* ---------- Table ---------- */

create table if not exists public.responses (
  id             bigint generated always as identity primary key,
  created_at     timestamptz not null default now(),
  question_order text check (char_length(question_order) <= 100),

  -- Likert answers 1 (strongly disagree) .. 5 (strongly agree). Q3 is worded as cynicism and is reversed in the score.
  q1  smallint not null check (q1  between 1 and 5),
  q2  smallint not null check (q2  between 1 and 5),
  q3  smallint not null check (q3  between 1 and 5),
  q4  smallint not null check (q4  between 1 and 5),
  q5  smallint not null check (q5  between 1 and 5),
  q6  smallint not null check (q6  between 1 and 5),
  q7  smallint not null check (q7  between 1 and 5),
  q8  smallint not null check (q8  between 1 and 5),
  q9  smallint not null check (q9  between 1 and 5),
  q10 smallint not null check (q10 between 1 and 5),
  q11 smallint not null check (q11 between 1 and 5),

  -- Demographics. The values must match src/data/survey.js (always English, whatever language the person used).
  age       text check (age       in ('18-20', '21-23', '24-26', '27+')),
  gender    text check (gender    in ('Female', 'Male', 'Other', 'Prefer not to say')),
  region    text check (region    in ('Urban area', 'Rural area')),
  education text check (education in ('Secondary', 'Currently in university', 'Bachelor''s', 'Master''s or higher')),
  news      text check (news      in ('TV', 'Social media', 'News websites', 'Friends and family', 'Other')),

  comment      text check (comment is null or char_length(comment) <= 1000),
  comment_flag text,   -- why a comment was dropped: offensive / length / link / gibberish / repeated
  lang         text check (lang in ('en', 'ru', 'kk'))
);

comment on table public.responses is 'One row per completed survey response.';

/* ---------- Comment filter (same rules as src/lib/commentFilter.js and server/Code.gs) ---------- */

create or replace function survey_private.comment_problem(raw text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  -- Letters of the alphabets the survey is used in (Latin, Cyrillic, Kazakh). Written out so the result does not
  -- depend on the database locale.
  l       constant text := 'a-zа-яёәғқңөұүһі';
  bad_en  constant text :=
    '(?<![' || l || '])(?:mother|bull|dip|horse)?(?:f+u+c+k|sh+i+t|b+i+t+c+h|c+u+n+t|nigg|wh+o+r+e|sl+u+t|fagg)'
    || '|(?<![' || l || '])(?:ass|asshole|arse|dick|cock|prick|retard|retarded)(?![' || l || '])';
  bad_ru  constant text :=
    '(?<![' || l || '])(?:(?:за|на|по|вы|от|до|раз|под|при|про|об)?'
    || '(?:пизд|хуй|хуе|хуя|хуи|ебан|ебал|ебат|ебл|ебу|ебн|говн|дерьм|мудак|мудил|пидор|пидар|шлюх|залуп|долбоеб|гандон|бляд|блят)'
    || '|(?:сука|суки|суку|сукой|хер|пох|нахер|похер)(?![' || l || ']))';

  t       text := btrim(coalesce(raw, ''));
  low     text;
  norm    text;
  w       text;
  run     text := '';
  words   text[];
  lw      text;
  lw_cnt  int := 0;
  mash    int := 0;
  vowels  int;
  letters int;
  total   int;
begin
  if t = '' then return ''; end if;

  -- 1. Offensive words. Lower case, "ё" = "е", letters repeated 3+ times shortened to 2, then a leetspeak copy.
  low  := regexp_replace(replace(lower(t), 'ё', 'е'), '([' || l || '])\1{2,}', '\1\1', 'g');
  norm := translate(low, '103$@', 'ioesa');
  if low ~ bad_en or low ~ bad_ru or norm ~ bad_en or norm ~ bad_ru then return 'offensive'; end if;
  -- "f u c k" / "f.u.c.k": a run of single letters is joined back into one word.
  foreach w in array regexp_split_to_array(norm, '[\s._*-]+') || array[''] loop
    if char_length(w) = 1 and w ~ ('[' || l || ']') then
      run := run || w;
    else
      if char_length(run) >= 3 and (run ~ bad_en or run ~ bad_ru) then return 'offensive'; end if;
      run := '';
    end if;
  end loop;

  words := regexp_split_to_array(t, '\s+');

  -- 2. Length: 15..1000 characters and at least 3 words.
  if char_length(t) < 15 or char_length(t) > 1000 or array_length(words, 1) < 3 then return 'length'; end if;

  -- 3. Links, e-mail addresses, Telegram links.
  if t ~* '(https?://|www\.|[a-z0-9_.-]+@[a-z0-9_.-]+\.[a-z0-9_]+|t\.me/)' then return 'link'; end if;

  -- 4. Keyboard mashing: one character 5+ times in a row, very long "words", too few letters, no vowels.
  if t ~ '(.)\1{4,}' then return 'gibberish'; end if;
  foreach w in array words loop
    if char_length(w) > 25 then return 'gibberish'; end if;
  end loop;
  letters := char_length(regexp_replace(t, '[^a-zA-Zа-яА-ЯёЁәғқңөұүһіӘҒҚҢӨҰҮҺІ]', '', 'g'));
  total   := char_length(regexp_replace(t, '\s', '', 'g'));
  if total = 0 or letters::numeric / total < 0.7 then return 'gibberish'; end if;
  foreach w in array words loop
    lw := regexp_replace(lower(w), '[^' || l || ']', '', 'g');
    if char_length(lw) >= 5 then
      lw_cnt := lw_cnt + 1;
      vowels := char_length(lw) - char_length(regexp_replace(lw, '[aeiouyаеёиоуыэюяәіөүұ]', '', 'g'));
      if vowels::numeric / char_length(lw) < 0.15 then mash := mash + 1; end if;
    end if;
  end loop;
  if lw_cnt > 0 and mash::numeric / lw_cnt > 0.4 then return 'gibberish'; end if;

  -- 5. The same few words over and over.
  if array_length(words, 1) >= 6 then
    select count(distinct lower(x)) into total from unnest(words) as x;
    if total::numeric / array_length(words, 1) < 0.5 then return 'repeated'; end if;
  end if;

  return '';
end;
$$;

-- A bad comment never blocks the rest of the answers: it is dropped and the reason goes to comment_flag.
create or replace function survey_private.responses_moderate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  problem text;
begin
  new.comment := nullif(btrim(new.comment), '');
  problem := survey_private.comment_problem(new.comment);
  if problem <> '' then
    new.comment := null;
    new.comment_flag := problem;
  else
    new.comment_flag := null;
  end if;
  return new;
end;
$$;

drop trigger if exists responses_moderate on public.responses;
create trigger responses_moderate
  before insert on public.responses
  for each row execute function survey_private.responses_moderate();

/* ---------- Who may do what ---------- */

alter table public.responses enable row level security;

revoke all on public.responses from anon, authenticated;
-- The browser may set only these columns. id, created_at and comment_flag are filled in by the database.
grant insert (question_order, q1, q2, q3, q4, q5, q6, q7, q8, q9, q10, q11,
              age, gender, region, education, news, comment, lang)
  on public.responses to anon;

drop policy if exists "anyone can submit a response" on public.responses;
create policy "anyone can submit a response"
  on public.responses for insert to anon with check (true);
-- There is deliberately no select / update / delete policy for anon.

/* ---------- Anonymous aggregates for the results page ---------- */

-- Returns only counts and histograms, and only when at least 10 responses exist, so nobody can work out a single
-- person's answers from a tiny group. Same JSON shape as the Google Apps Script backend (server/Code.gs).
create or replace function public.get_aggregate()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  min_n constant int := 10;
  n int;
  result jsonb;
begin
  select count(*) into n from public.responses;
  if n < min_n then
    return jsonb_build_object('ok', true, 'n', n, 'ready', false, 'minN', min_n);
  end if;

  with s as (
    select (q1 + q2 + (6 - q3) + q4) / 4.0 as trust,
           (q10 + q11) / 2.0               as engagement
    from public.responses
  ),
  tb as (select least(15, floor((trust - 1) / 0.25))::int as b, count(*) as c from s group by 1),
  eb as (select least(15, floor((engagement - 1) / 0.25))::int as b, count(*) as c from s group by 1),
  long as (
    select x.q, x.v
    from public.responses r
    cross join lateral (values
      ('Q1', r.q1), ('Q2', r.q2), ('Q3', r.q3), ('Q4', r.q4), ('Q5', r.q5), ('Q6', r.q6),
      ('Q7', r.q7), ('Q8', r.q8), ('Q9', r.q9), ('Q10', r.q10), ('Q11', r.q11)
    ) as x(q, v)
  ),
  counts as (select q, v, count(*) as c from long group by q, v),
  per_item as (
    select 'Q' || items.n as q,
           jsonb_agg(coalesce(counts.c, 0) order by answers.v) as arr
    from generate_series(1, 11) as items(n)
    cross join generate_series(1, 5) as answers(v)
    left join counts on counts.q = 'Q' || items.n and counts.v = answers.v
    group by items.n
  )
  select jsonb_build_object(
    'ok', true, 'n', n, 'ready', true, 'minN', min_n,
    'trust', jsonb_build_object(
      'mean', (select round(avg(trust), 2) from s),
      'bins', (select jsonb_agg(coalesce(tb.c, 0) order by g) from generate_series(0, 15) g left join tb on tb.b = g)),
    'engagement', jsonb_build_object(
      'mean', (select round(avg(engagement), 2) from s),
      'bins', (select jsonb_agg(coalesce(eb.c, 0) order by g) from generate_series(0, 15) g left join eb on eb.b = g)),
    'items', (select jsonb_object_agg(q, arr) from per_item)
  ) into result;

  return result;
end;
$$;

revoke all on function public.get_aggregate() from public;
grant execute on function public.get_aggregate() to anon, authenticated;

/* ---------- View for your analysis ---------- */

-- Every response with its two scores. Use it in the SQL Editor (see analysis.sql).
-- security_invoker + revoke keep it invisible to the public API key.
create or replace view public.responses_scored
with (security_invoker = true) as
select
  r.*,
  round((q1 + q2 + (6 - q3) + q4) / 4.0, 2) as trust,
  round((q10 + q11) / 2.0, 2)               as engagement,
  case
    when (q1 + q2 + (6 - q3) + q4) / 4.0 < 2.5 then 'low'
    when (q1 + q2 + (6 - q3) + q4) / 4.0 > 3.5 then 'high'
    else 'medium'
  end as trust_level
from public.responses r;

revoke all on public.responses_scored from anon, authenticated;

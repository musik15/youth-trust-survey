-- Survey platform for Supabase (PostgreSQL): people sign up, create their own surveys, share a link, see results.
-- Run once AFTER schema.sql: Supabase dashboard > SQL Editor > New query > paste this file > Run.
-- Safe to run again.
--
-- Design
--   Three tables (surveys, survey_questions, survey_responses). The browser never touches them directly: every table
--   is closed to the public API keys, and the website talks to the database only through the functions below.
--   Each function checks who is calling (auth.uid() is the signed-in user, null for visitors) and what they may do.
--
--   visitors (no account)   get_survey_public, submit_response, survey_results (only public surveys, from 5 answers)
--   signed-in creators      save_survey, update_survey_settings, my_surveys, get_my_survey, survey_export,
--                           delete_survey, and survey_results for their own surveys
--
-- Answers are stored without any user id, so a response cannot be traced to a person.

create schema if not exists survey_private;
revoke all on schema survey_private from public, anon, authenticated;

/* ---------- Tables ---------- */

create table if not exists public.surveys (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid not null references auth.users (id) on delete cascade,
  slug           text not null unique,
  title          text not null check (char_length(title) between 3 and 120),
  description    text check (description is null or char_length(description) <= 1000),
  status         text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  public_results boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists surveys_owner_idx on public.surveys (owner_id, created_at desc);

create table if not exists public.survey_questions (
  id        uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys (id) on delete cascade,
  position  int  not null,
  type      text not null check (type in ('scale', 'single', 'multi')),   -- scale = 1..5 agree/disagree
  text      text not null check (char_length(text) between 3 and 300),
  options   jsonb check (options is null or jsonb_typeof(options) = 'array'),
  required  boolean not null default true,
  unique (survey_id, position)
);

create table if not exists public.survey_responses (
  id         bigint generated always as identity primary key,
  survey_id  uuid not null references public.surveys (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- { "<question id>": 4 }  or  { "<question id>": "Option" }  or  { "<question id>": ["Option A", "Option B"] }
  answers    jsonb not null check (jsonb_typeof(answers) = 'object')
);
create index if not exists survey_responses_survey_idx on public.survey_responses (survey_id);

-- Closed to the public API keys. Row level security with no policies is a second lock.
alter table public.surveys          enable row level security;
alter table public.survey_questions enable row level security;
alter table public.survey_responses enable row level security;
revoke all on public.surveys, public.survey_questions, public.survey_responses from public, anon, authenticated;

/* ---------- Helpers (not reachable from the public API) ---------- */

-- A short public id for the survey link. It is not a secret: anyone with the link may answer.
create or replace function survey_private.new_slug()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  s text;
begin
  loop
    s := substr(md5(random()::text || clock_timestamp()::text), 1, 8);
    exit when not exists (select 1 from public.surveys where slug = s);
  end loop;
  return s;
end;
$$;

create or replace function survey_private.survey_json(s public.surveys)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'slug', s.slug, 'title', s.title, 'description', s.description,
    'status', s.status, 'public_results', s.public_results, 'created_at', s.created_at);
$$;

create or replace function survey_private.questions_json(p_survey uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', q.id, 'type', q.type, 'text', q.text, 'options', q.options, 'required', q.required
         ) order by q.position), '[]'::jsonb)
  from public.survey_questions q
  where q.survey_id = p_survey;
$$;

-- Checks a list of questions from the browser and returns it cleaned up. Raises an error code on bad input.
create or replace function survey_private.normalize_questions(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  e    jsonb;
  o    jsonb;
  t    text;
  q    text;
  s    text;
  opts jsonb;
  seen text[];
  res  jsonb := '[]'::jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' then raise exception 'invalid_questions'; end if;
  if jsonb_array_length(p) > 30 then raise exception 'too_many_questions'; end if;

  for e in select value from jsonb_array_elements(p) loop
    t := e ->> 'type';
    q := btrim(coalesce(e ->> 'text', ''));
    if t is null or t not in ('scale', 'single', 'multi') then raise exception 'invalid_question_type'; end if;
    if char_length(q) < 3 or char_length(q) > 300 then raise exception 'invalid_question_text'; end if;

    if t = 'scale' then
      opts := 'null'::jsonb;
    else
      if jsonb_typeof(e -> 'options') is distinct from 'array' then raise exception 'invalid_options'; end if;
      opts := '[]'::jsonb;
      seen := '{}';
      for o in select value from jsonb_array_elements(e -> 'options') loop
        if jsonb_typeof(o) <> 'string' then raise exception 'invalid_options'; end if;
        s := btrim(o #>> '{}');
        if char_length(s) < 1 or char_length(s) > 80 then raise exception 'invalid_options'; end if;
        if s = any (seen) then raise exception 'duplicate_options'; end if;
        seen := seen || s;
        opts := opts || to_jsonb(s);
      end loop;
      if jsonb_array_length(opts) < 2 or jsonb_array_length(opts) > 12 then raise exception 'invalid_options'; end if;
    end if;

    res := res || jsonb_build_array(jsonb_build_object(
      'type', t, 'text', q, 'options', opts, 'required', coalesce((e ->> 'required')::boolean, true)));
  end loop;
  return res;
end;
$$;

/* ---------- Creators: manage their own surveys ---------- */

-- Creates a survey (p_id null) or updates one of yours. Once a survey has answers its questions are locked,
-- because the answers refer to them; title and description can still change.
create or replace function public.save_survey(p_id uuid, p_title text, p_description text, p_questions jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid      uuid := auth.uid();
  s        public.surveys;
  norm     jsonb;
  existing jsonb;
  has_resp boolean := false;
begin
  if uid is null then raise exception 'not_authenticated'; end if;

  p_title := btrim(coalesce(p_title, ''));
  p_description := nullif(btrim(coalesce(p_description, '')), '');
  if char_length(p_title) < 3 or char_length(p_title) > 120 then raise exception 'invalid_title'; end if;
  if char_length(coalesce(p_description, '')) > 1000 then raise exception 'invalid_description'; end if;
  norm := survey_private.normalize_questions(p_questions);

  if p_id is null then
    if (select count(*) from public.surveys where owner_id = uid) >= 20 then raise exception 'too_many_surveys'; end if;
    insert into public.surveys (owner_id, slug, title, description)
    values (uid, survey_private.new_slug(), p_title, p_description)
    returning * into s;
  else
    select * into s from public.surveys where id = p_id and owner_id = uid for update;
    if not found then raise exception 'not_found'; end if;
    select exists (select 1 from public.survey_responses where survey_id = s.id) into has_resp;
    select coalesce(jsonb_agg(jsonb_build_object(
             'type', q.type, 'text', q.text, 'options', q.options, 'required', q.required
           ) order by q.position), '[]'::jsonb)
      into existing
      from public.survey_questions q where q.survey_id = s.id;
    if has_resp and existing is distinct from norm then raise exception 'questions_locked'; end if;
    update public.surveys set title = p_title, description = p_description, updated_at = now()
     where id = s.id returning * into s;
  end if;

  if not has_resp then
    delete from public.survey_questions where survey_id = s.id;
    insert into public.survey_questions (survey_id, position, type, text, options, required)
    select s.id, x.ord, x.e ->> 'type', x.e ->> 'text',
           case when jsonb_typeof(x.e -> 'options') = 'array' then x.e -> 'options' end,
           (x.e ->> 'required')::boolean
    from jsonb_array_elements(norm) with ordinality as x (e, ord);
  end if;

  if s.status = 'open' and jsonb_array_length(norm) = 0 then raise exception 'no_questions'; end if;
  return survey_private.survey_json(s);
end;
$$;

-- Opens or closes a survey and switches the public results page on or off.
create or replace function public.update_survey_settings(p_id uuid, p_status text, p_public_results boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  s   public.surveys;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_status is null or p_status not in ('draft', 'open', 'closed') then raise exception 'invalid_status'; end if;
  select * into s from public.surveys where id = p_id and owner_id = uid for update;
  if not found then raise exception 'not_found'; end if;
  if p_status = 'open' and not exists (select 1 from public.survey_questions where survey_id = s.id) then
    raise exception 'no_questions';
  end if;
  update public.surveys
     set status = p_status, public_results = coalesce(p_public_results, public_results), updated_at = now()
   where id = s.id returning * into s;
  return survey_private.survey_json(s);
end;
$$;

create or replace function public.my_surveys()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return (
    select coalesce(jsonb_agg(
             survey_private.survey_json(s)
             || jsonb_build_object('responses', (select count(*) from public.survey_responses r where r.survey_id = s.id))
             order by s.created_at desc), '[]'::jsonb)
    from public.surveys s where s.owner_id = uid);
end;
$$;

-- One of your surveys with its questions (for the editor).
create or replace function public.get_my_survey(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  s   public.surveys;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into s from public.surveys where id = p_id and owner_id = uid;
  if not found then raise exception 'not_found'; end if;
  return survey_private.survey_json(s) || jsonb_build_object(
    'questions', survey_private.questions_json(s.id),
    'responses', (select count(*) from public.survey_responses r where r.survey_id = s.id));
end;
$$;

create or replace function public.delete_survey(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  delete from public.surveys where id = p_id and owner_id = uid;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Every answer of one of your surveys, for comparing groups on the results page (the newest 10000).
create or replace function public.survey_export(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  s   public.surveys;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into s from public.surveys where slug = p_slug and owner_id = uid;
  if not found then raise exception 'not_found'; end if;
  return jsonb_build_object(
    'survey', survey_private.survey_json(s),
    'questions', survey_private.questions_json(s.id),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'created_at', r.created_at, 'answers', r.answers)
                                       order by r.id), '[]'::jsonb)
             from (select * from public.survey_responses where survey_id = s.id order by id desc limit 10000) r));
end;
$$;

/* ---------- Visitors: answer a survey ---------- */

-- The survey a visitor opens from a link. Drafts are not visible.
create or replace function public.get_survey_public(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.surveys;
begin
  select * into s from public.surveys where slug = p_slug;
  if not found or s.status = 'draft' then raise exception 'not_found'; end if;
  return survey_private.survey_json(s) || jsonb_build_object('questions', survey_private.questions_json(s.id));
end;
$$;

-- Saves one response after checking every answer against its question.
create or replace function public.submit_response(p_slug text, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.surveys;
  q public.survey_questions;
  v jsonb;
begin
  select * into s from public.surveys where slug = p_slug;
  if not found or s.status = 'draft' then raise exception 'not_found'; end if;
  if s.status <> 'open' then raise exception 'survey_closed'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then raise exception 'invalid_answers'; end if;

  -- only answers to questions of this survey
  if exists (select 1 from jsonb_object_keys(p_answers) as k
             where k not in (select id::text from public.survey_questions where survey_id = s.id)) then
    raise exception 'invalid_answers';
  end if;

  for q in select * from public.survey_questions where survey_id = s.id order by position loop
    v := p_answers -> q.id::text;
    if v is null or v = 'null'::jsonb or v = '[]'::jsonb then
      if q.required then raise exception 'answer_required'; end if;
      continue;
    end if;

    if q.type = 'scale' then
      if jsonb_typeof(v) <> 'number' or v::text !~ '^[1-5]$' then raise exception 'invalid_answer'; end if;
    elsif q.type = 'single' then
      if jsonb_typeof(v) <> 'string' or not (q.options @> jsonb_build_array(v)) then raise exception 'invalid_answer'; end if;
    else
      if jsonb_typeof(v) <> 'array'
         or not (q.options @> v)
         or jsonb_array_length(v) <> (select count(distinct x) from jsonb_array_elements(v) as x) then
        raise exception 'invalid_answer';
      end if;
    end if;
  end loop;

  -- skipped questions (null or an empty list) are not stored at all
  insert into public.survey_responses (survey_id, answers)
  values (s.id, (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
                 from jsonb_each(p_answers) as e
                 where e.value <> 'null'::jsonb and e.value <> '[]'::jsonb));
  return jsonb_build_object('ok', true);
end;
$$;

/* ---------- Results ---------- */

-- Counts per question. The owner always sees them. Everyone else only sees a survey whose owner switched on
-- public results, and only once at least 5 people have answered, so nobody can pick out one person.
create or replace function public.survey_results(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  min_n constant int := 5;
  uid      uuid := auth.uid();
  s        public.surveys;
  q        public.survey_questions;
  is_owner boolean;
  n        int;
  counts   jsonb;
  mean     numeric;
  answered int;
  out_q    jsonb := '[]'::jsonb;
  head     jsonb;
begin
  select * into s from public.surveys where slug = p_slug;
  if not found then raise exception 'not_found'; end if;
  is_owner := uid is not null and s.owner_id = uid;
  if not is_owner and not (s.public_results and s.status in ('open', 'closed')) then raise exception 'forbidden'; end if;

  select count(*) into n from public.survey_responses where survey_id = s.id;
  head := jsonb_build_object('title', s.title, 'description', s.description, 'status', s.status, 'slug', s.slug,
                             'owner', is_owner, 'n', n, 'minN', min_n);
  if not is_owner and n < min_n then
    return head || jsonb_build_object('ok', true, 'ready', false);
  end if;

  for q in select * from public.survey_questions where survey_id = s.id order by position loop
    select count(*) into answered
      from public.survey_responses a where a.survey_id = s.id and a.answers -> q.id::text is not null;
    mean := null;

    if q.type = 'scale' then
      select jsonb_agg((select count(*) from public.survey_responses a
                         where a.survey_id = s.id and a.answers ->> q.id::text = k::text) order by k)
        into counts from generate_series(1, 5) as k;
      select round(avg((a.answers ->> q.id::text)::numeric), 2) into mean
        from public.survey_responses a where a.survey_id = s.id and a.answers ->> q.id::text is not null;
    elsif q.type = 'single' then
      select jsonb_agg((select count(*) from public.survey_responses a
                         where a.survey_id = s.id and a.answers ->> q.id::text = q.options ->> i) order by i)
        into counts from generate_series(0, jsonb_array_length(q.options) - 1) as i;
    else
      select jsonb_agg((select count(*) from public.survey_responses a
                         where a.survey_id = s.id
                           and jsonb_typeof(a.answers -> q.id::text) = 'array'
                           and jsonb_exists(a.answers -> q.id::text, q.options ->> i)) order by i)
        into counts from generate_series(0, jsonb_array_length(q.options) - 1) as i;
    end if;

    out_q := out_q || jsonb_build_array(jsonb_build_object(
      'id', q.id, 'type', q.type, 'text', q.text, 'options', q.options,
      'answered', answered, 'counts', counts, 'mean', mean));
  end loop;

  return head || jsonb_build_object('ok', true, 'ready', true, 'questions', out_q);
end;
$$;

/* ---------- Who may call what ---------- */
-- Supabase gives new functions to anon and authenticated by default, so take everything away first.

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.save_survey(uuid, text, text, jsonb)',
    'public.update_survey_settings(uuid, text, boolean)',
    'public.my_surveys()',
    'public.get_my_survey(uuid)',
    'public.delete_survey(uuid)',
    'public.survey_export(text)',
    'public.get_survey_public(text)',
    'public.submit_response(text, jsonb)',
    'public.survey_results(text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;

-- signed-in creators
grant execute on function public.save_survey(uuid, text, text, jsonb)       to authenticated;
grant execute on function public.update_survey_settings(uuid, text, boolean) to authenticated;
grant execute on function public.my_surveys()                                to authenticated;
grant execute on function public.get_my_survey(uuid)                         to authenticated;
grant execute on function public.delete_survey(uuid)                         to authenticated;
grant execute on function public.survey_export(text)                         to authenticated;
-- everybody with the link
grant execute on function public.get_survey_public(text)  to anon, authenticated;
grant execute on function public.submit_response(text, jsonb) to anon, authenticated;
grant execute on function public.survey_results(text)     to anon, authenticated;

-- Ready-made queries for analysing the survey. Run them one at a time in the Supabase dashboard:
-- SQL Editor > New query > paste one query > Run. Under the result table there is a button to download it as CSV,
-- which opens in Excel / Google Sheets. (Select the query you want to run first, or run each on its own.)
--
-- They use public.responses_scored: every response plus
--   trust       1-5  mean of Q1, Q2, Q4 and reversed Q3 (6 - Q3)
--   engagement  1-5  mean of Q10 and Q11
--   trust_level low (< 2.5) / medium / high (> 3.5)
-- Q5-Q9 are value statements and are not combined into a score: look at them one by one.
-- Small groups (n below about 10) are noisy. Say so in the report instead of drawing conclusions from them.


-- 1. Overview ---------------------------------------------------------------------------------------------------
select
  count(*)                                   as responses,
  round(avg(trust), 2)                       as mean_trust,
  round(stddev_samp(trust), 2)               as sd_trust,
  round(avg(engagement), 2)                  as mean_engagement,
  round(stddev_samp(engagement), 2)          as sd_engagement,
  round(corr(trust, engagement)::numeric, 2) as corr_trust_engagement,
  count(comment)                             as comments_kept,
  count(comment_flag)                        as comments_rejected,
  min(created_at)::date                      as first_response,
  max(created_at)::date                      as last_response
from public.responses_scored;


-- 2. Scores by group (age, gender, region, education, news source, language) -----------------------------------------
select
  x.variable,
  x.category,
  count(*)                          as n,
  round(avg(r.trust), 2)            as mean_trust,
  round(stddev_samp(r.trust), 2)    as sd_trust,
  round(avg(r.engagement), 2)       as mean_engagement
from public.responses_scored r
cross join lateral (values
  ('age', r.age), ('gender', r.gender), ('region', r.region),
  ('education', r.education), ('news', r.news), ('lang', r.lang)
) as x(variable, category)
where x.category is not null
group by x.variable, x.category
order by x.variable, x.category;


-- 3. Every statement: mean, answer counts and % disagree / neutral / agree ---------------------------------------
-- Q3 is worded as cynicism, so a high mean there means LOW trust.
select
  x.item,
  x.label,
  count(*)                                                          as n,
  round(avg(x.score), 2)                                            as mean,
  count(*) filter (where x.score = 1)                               as a1_strongly_disagree,
  count(*) filter (where x.score = 2)                               as a2_disagree,
  count(*) filter (where x.score = 3)                               as a3_neutral,
  count(*) filter (where x.score = 4)                               as a4_agree,
  count(*) filter (where x.score = 5)                               as a5_strongly_agree,
  round(100.0 * count(*) filter (where x.score <= 2) / count(*), 0) as pct_disagree,
  round(100.0 * count(*) filter (where x.score = 3)  / count(*), 0) as pct_neutral,
  round(100.0 * count(*) filter (where x.score >= 4) / count(*), 0) as pct_agree
from public.responses r
cross join lateral (values
  ('Q1',  'Government considers young people',        r.q1),
  ('Q2',  'Reporting misconduct has consequences',     r.q2),
  ('Q3',  'Politicians act for personal gain',         r.q3),
  ('Q4',  'News is enough to see what authorities do', r.q4),
  ('Q5',  'Smaller gap between rich and poor',         r.q5),
  ('Q6',  'One strong leader in a crisis',             r.q6),
  ('Q7',  'Free speech over protection from offence',  r.q7),
  ('Q8',  'Citizens first, even if it limits help',    r.q8),
  ('Q9',  'Tradition over change',                     r.q9),
  ('Q10', 'My vote can influence the result',          r.q10),
  ('Q11', 'I would vote tomorrow',                     r.q11)
) as x(item, label, score)
group by x.item, x.label
order by length(x.item), x.item;


-- 4. Do the value statements go together with trust and engagement? (Pearson correlation, -1 .. 1) -----------------
select
  x.item,
  x.label,
  count(*)                                         as n,
  round(corr(x.score, r.trust)::numeric, 2)        as r_with_trust,
  round(corr(x.score, r.engagement)::numeric, 2)   as r_with_engagement
from public.responses_scored r
cross join lateral (values
  ('Q5', 'Smaller gap between rich and poor',        r.q5),
  ('Q6', 'One strong leader in a crisis',            r.q6),
  ('Q7', 'Free speech over protection from offence', r.q7),
  ('Q8', 'Citizens first, even if it limits help',   r.q8),
  ('Q9', 'Tradition over change',                    r.q9)
) as x(item, label, score)
group by x.item, x.label
order by x.item;


-- 5. News source x trust level (counts and % of each row) -----------------------------------------------------------
select
  news,
  count(*)                                                                         as n,
  count(*) filter (where trust_level = 'low')                                      as low,
  count(*) filter (where trust_level = 'medium')                                   as medium,
  count(*) filter (where trust_level = 'high')                                     as high,
  round(100.0 * count(*) filter (where trust_level = 'low')    / count(*), 0)      as pct_low,
  round(100.0 * count(*) filter (where trust_level = 'medium') / count(*), 0)      as pct_medium,
  round(100.0 * count(*) filter (where trust_level = 'high')   / count(*), 0)      as pct_high
from public.responses_scored
where news is not null
group by news
order by n desc;


-- 6. Mean trust by age and region (a cross table) ---------------------------------------------------------------------
select
  age,
  count(*)                                                       as n,
  round(avg(trust) filter (where region = 'Urban area'), 2)      as urban,
  round(avg(trust) filter (where region = 'Rural area'), 2)      as rural,
  round(avg(trust), 2)                                           as all_regions
from public.responses_scored
where age is not null
group by age
order by age;


-- 7. Distribution of the trust score in steps of 0.5 (for a bar chart) -----------------------------------------------
select
  1 + 0.5 * b                               as from_score,
  case when b = 7 then 5.0 else 1.5 + 0.5 * b end as to_score,
  count(*)                                  as responses,
  round(100.0 * count(*) / sum(count(*)) over (), 0) as percent
from (select least(7, floor((trust - 1) / 0.5))::int as b from public.responses_scored) s
group by b
order by b;


-- 8. Comments (only the ones that passed the filter) with who wrote them ------------------------------------------------
select created_at::date as day, lang, age, region, trust, engagement, comment
from public.responses_scored
where comment is not null
order by created_at;


-- 9. Why comments were rejected --------------------------------------------------------------------------------------
select comment_flag, count(*) as responses
from public.responses
where comment_flag is not null
group by comment_flag
order by responses desc;


-- 10. Responses per day -------------------------------------------------------------------------------------------------
select created_at::date as day, count(*) as responses, sum(count(*)) over (order by created_at::date) as total
from public.responses
group by created_at::date
order by day;

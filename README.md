# Surveys: a small survey platform

Anyone can sign up, build a survey (scale 1-5, one choice, several choices), share a link and watch the answers come in
as charts and comparisons between groups (for example by age or gender). Respondents need no account and answers are anonymous. Built with React, Vite and
**Supabase (PostgreSQL)**, in English / Russian / Kazakh. See "Survey platform" below.

The repository also contains the political science course survey that the platform grew out of. It is an ordinary
questionnaire with its own results page, kept at `#/youth-trust` and not linked from the home page.

## The course survey (`#/youth-trust`): what respondents get

- **Results page** after the last question: a trust-in-institutions score and a civic-engagement score (1-5),
  a histogram with their position, "about X% of respondents scored lower", and for each value statement
  a bar showing how everybody answered with their own answer highlighted. No ideology labels.
- **Share image** (1080x1920, story format) drawn in the browser. It contains only the two scores and the percentages,
  never the answers to the value statements. Uses the native share sheet on phones, downloads a PNG elsewhere.
- **Live counter** on the first screen ("Answers so far: N").
- Three languages (EN / RU / KZ). Answers are always saved with English values, and the language goes to the `lang` column,
  so all responses can be analysed together.

Scores: trust = mean of Q1, Q2, Q4 and reversed Q3. Engagement = mean of Q10 and Q11. The same formulas run in
`src/lib/scores.js`, `supabase/schema.sql` and `server/Code.gs` (tests keep them identical).

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # filter, scores, translations, the SQL schema (on a real PostgreSQL engine) and the Apps Script backend
npm run build      # production build in dist/
```

Without configuration the app runs in **test mode**: answers are printed to the browser console, nothing is saved,
and the results page compares you with made-up demo data (clearly labelled). This is handy for a portfolio demo.

## Save answers to Supabase (recommended)

1. Create a free project at [supabase.com](https://supabase.com). Choose a region close to your respondents.
2. **SQL Editor > New query**, paste all of `supabase/schema.sql`, press **Run**. This creates the `responses` table, the
   permissions, the comment filter, the function behind the results page and the `responses_scored` view.
3. **Project Settings > API**: copy the *Project URL* and the public key (*anon* key, or the *publishable* key in newer
   projects). **Never use the `service_role` / secret key**: everything in `.env` ends up in the page that visitors download.
4. Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Restart `npm run dev`.
5. Submit one test response. It appears in **Table Editor > responses**. Delete the test rows before you share the link
   (Table Editor, select rows, delete).

### What the public key can and cannot do

- It can **add** a row to `responses` (only the answer columns; `id`, `created_at` and `comment_flag` are set by the database)
  and call `get_aggregate()`.
- It **cannot read, change or delete** anything: there is no select/update/delete permission and no policy for it. Nobody can
  download the answers or comments through the API. You read the data in the dashboard, where you are the owner.
- The database rejects bad values by itself: Likert answers must be whole numbers 1-5, demographic answers must be known
  options. A bad comment is dropped and the reason is saved in `comment_flag`; the rest of the answers are kept.
- `get_aggregate()` returns only counts and histograms, and only when at least 10 responses exist.
- Because the key is public, someone could still send fake rows straight to the API. Rows are checked, but not
  rate-limited. For a course survey this is acceptable; if you see junk, filter it in your analysis by `created_at`.

## From answers to tables

Three ways, from quick to thorough. All use the same scores (trust and engagement, 1-5).

1. **CSV**: **Table Editor > responses > export to CSV**. Opens in Excel, Google Sheets, pandas, SPSS.
2. **SQL**: `supabase/analysis.sql` has ten queries (overview, scores by age / gender / region / education / news source,
   every statement with answer counts and % agree, correlations of the value statements with trust and engagement,
   news source x trust level, age x region, trust histogram, comments, rejected comments, responses per day).
   Run one at a time in the SQL Editor and use the download-CSV button under the result.
3. **Excel workbook**: export the CSV, then
   ```bash
   pip install -r analysis/requirements.txt
   python analysis/make_tables.py responses.csv        # writes survey_tables.xlsx
   python analysis/make_tables.py --demo 120 -o demo.xlsx   # try it with made-up data
   ```
   Sheets: Overview, By group, Statements, Value statements, News x trust, Age x region, Comments. The numbers match the
   SQL queries exactly (checked on the same data).

Remarks for the methodology section: Q5-Q9 are value statements and are reported one by one, not as an ideology score;
Q3 is reversed in the trust score; small groups (n below about 10) should be described as tentative; the questionnaire
was translated into Russian and Kazakh and the language is saved in `lang`.

Back up the data now and then (export the CSV). On Supabase's free plan a project with no activity for a week may be
paused; your data stays, and you resume it from the dashboard.

## Survey platform: anyone can make their own survey

The home page is the survey platform. People sign up with e-mail and password,
build a survey from three question types (scale 1-5, one choice, several choices), share the link and watch the answers.

| Address (after `#`) | Who | What |
|---|---|---|
| (empty) | everyone | the landing page |
| `/youth-trust` | anyone with the link | the political science course survey (not linked from the home page) |
| `/login`, `/signup` | everyone | sign in / create an account |
| `/my` | signed in | your surveys |
| `/my/new`, `/my/<id>/edit` | signed in | the survey builder |
| `/my/<id>` | the owner | link, publish/close, public results switch, charts per question, comparison of groups, delete |
| `/s/<code>` | anyone with the link | answer the survey (no account needed) |
| `/s/<code>/results` | anyone, if the owner allows | public totals |

### The landing page

The home page explains the product (hero, three steps, why it is safe for respondents, a call to action) and ends with a short
"Built by" block whose links are in `src/data/portfolio.js`. Texts are in `src/i18n/*.js` under `land`.
Links to surveys (`#/s/<code>`) open the survey directly.

### Set it up (once, in addition to the steps above)

1. Supabase > SQL Editor: run `supabase/schema.sql`, then **`supabase/platform.sql`** (the order matters).
2. Supabase > Authentication > Sign In / Providers > Email: switch **Confirm email off** (otherwise every new user needs a
   mail, and Supabase's built-in mail sender allows only a few per hour). Without a mail service there is no password reset.
3. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` (or the host's settings), as before.

### Try it without Supabase

```bash
npm run dev:local
```

Starts the site plus a stand-in for Supabase on your computer (the real SQL files run on PostgreSQL in memory).
Sign in as `demo@example.com` / `demo1234` to see a survey with 14 answers, or create your own account.
Everything is lost when you stop it.

### Rules and privacy

- All access goes through database functions; the tables themselves are closed to the public key. Answers are saved **without
  the user id and without any IP address**; the owner sees only totals and group comparisons. There is no file download.
- Questions are locked after the first answer (otherwise the answers would no longer match the questions).
  The title and description can still be changed.
- Public results show only when the owner allows it, the survey is open or closed (not a draft) and at least 5 people answered.
- Limits: 20 surveys per account, 30 questions per survey, 2-12 options per list question, group comparisons use the newest 10 000 answers.
- Tables on the results page: "Who answered" (people and share per option of every single-choice question) and a cross table of two such questions, for example age x gender, with totals. Counts are shown as they are.
- Chart maker: any question as a column, bar or pie chart or a table, for everyone or for the groups, saved as a PNG for slides. The picture carries the number of answers, the survey title and the date.
- Group comparison: the owner links up to three single-choice questions (gender, age, ...), builds up to four groups from their answers (for example women 18-20 and women 21 or older) and sees every other question as a chart with the groups side by side. A group with fewer than 5 people is hidden. It is computed in the browser from `survey_export`, so no extra SQL is needed.

## Save answers to Google Sheets (alternative)

Used only when the Supabase variables are empty and `VITE_ENDPOINT` is set.

1. Create a Google Sheet. Open **Extensions > Apps Script** from that sheet and paste `server/Code.gs`.
2. **Deploy > New deployment > Web app**. Execute as: *Me*. Who has access: *Anyone*. Copy the URL that ends with `/exec`.
3. Copy `.env.example` to `.env` and set `VITE_ENDPOINT=<that URL>`. Restart `npm run dev`.
4. Submit one test response. A header row and your answers should appear in the first sheet.

After every change to `Code.gs` use **Deploy > Manage deployments > Edit > New version**, otherwise the old script keeps running.

Columns: `timestamp`, `question_order`, `Q1`-`Q11` (1-5), `age`, `gender`, `region`, `education`, `news`,
`comment`, `comment_flag`, `lang`. If your sheet already has a header row from an earlier version, add `lang` at the end.
The same privacy rules apply (`doGet` returns only aggregates, minimum group size 10, server-side validation, formula escaping).

## Hosting

The site is static: `npm run build`, then upload `dist/` to Netlify, Vercel or GitHub Pages (or connect the repository).
Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the host's environment settings. They are read **at build time**,
so rebuild after changing them.

## Structure

```
src/
  App.jsx                  step flow, answers, submit, share
  data/survey.js           ids and canonical values (texts are in i18n)
  i18n/                    en.js, ru.js, kk.js + provider (a test checks that all three match)
  lib/scores.js            indexes, histogram bins, percentiles
  lib/api.js               course survey: saves answers and reads aggregates (Supabase, Apps Script or demo data)
  lib/platform.js, auth.js, router.js, breakdown.js   survey platform: RPC calls, sign-in, hash routes, group comparison
  pages/                   Landing, AuthPage, Dashboard, Editor, Manage, ResultsPage, Take
  Root.jsx                 chooses the page from the address
  data/portfolio.js        projects shown on the landing page
  lib/shareCard.js         canvas drawing of the share image
  lib/commentFilter.js     open-comment filter (+ tests)
  components/              Results, ScrambleText, Typewriter, Deck, LikertScale, ChoiceList, LangSwitch, ThemeToggle
supabase/
  schema.sql               table, permissions, comment filter, get_aggregate(), analysis view: run once in Supabase
  analysis.sql             ten ready-made queries for tables and statistics
  platform.sql             survey platform: tables, permissions and functions (run after schema.sql)
  schema.test.js, platform.test.js   run the SQL on PostgreSQL (PGlite) with the public/signed-in roles and check the rules
  local-server.mjs         `npm run dev:local`: local stand-in for Supabase with demo data
analysis/
  make_tables.py           CSV from Supabase -> Excel workbook with the tables
server/
  Code.gs                  Google Apps Script backend (alternative)
  Code.test.js             runs Code.gs in a VM with a fake sheet
```

## Notes

- The Russian and Kazakh texts of the platform are machine translations: have a native speaker read them.
- The platform was tested in a browser (Playwright) against the local stand-in, not against supabase.com. After setup, create an
  account and one survey there and answer it once.
- The Supabase part was tested against PostgreSQL itself (PGlite runs the real engine in Node) with the public role, and the
  website was run in a browser against a local stand-in for Supabase's REST API on top of that database. It was not tested
  against supabase.com: do one real test submission after setting it up.
- "We do not collect IP addresses": the survey table has no such column and the page has no analytics. Hosting and Supabase
  keep ordinary server logs, like any website. If your course needs a precise statement, say "we do not store IP
  addresses with your answers".
- With Google Sheets (`mode: "no-cors"`) the browser cannot read the server's reply, so a server-side failure is not shown;
  Supabase answers normally, so a failed save shows an error.
- Russian and Kazakh texts are machine-written translations. Ask a native speaker to read them, and if you compare
  languages in your analysis, mention in the methodology that the instrument was translated.
- Keep real responses out of the repository and use the demo mode for portfolio screenshots.

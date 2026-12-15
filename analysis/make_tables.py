#!/usr/bin/env python3
"""Turns the survey data exported from Supabase into an Excel workbook with ready-made tables.

How to get the data: Supabase dashboard > Table Editor > responses > export as CSV
(or run a query in the SQL Editor and download its result as CSV).

    pip install pandas openpyxl
    python analysis/make_tables.py responses.csv                 # writes survey_tables.xlsx
    python analysis/make_tables.py responses.csv -o report.xlsx
    python analysis/make_tables.py --demo 120 -o demo.xlsx       # made-up data, to try it out

Sheets: Overview, By group, Statements, Value statements, News x trust, Age x region, Comments.
The numbers are the same as in supabase/analysis.sql.
"""
import argparse
import sys
from decimal import ROUND_HALF_UP, Decimal

import numpy as np
import pandas as pd

ITEMS = {
    "Q1": "Government considers young people",
    "Q2": "Reporting misconduct has consequences",
    "Q3": "Politicians act for personal gain (reversed in the trust score)",
    "Q4": "News is enough to see what authorities do",
    "Q5": "Smaller gap between rich and poor",
    "Q6": "One strong leader in a crisis",
    "Q7": "Free speech over protection from offence",
    "Q8": "Citizens first, even if it limits help",
    "Q9": "Tradition over change",
    "Q10": "My vote can influence the result",
    "Q11": "I would vote tomorrow",
}
VALUE_ITEMS = ["Q5", "Q6", "Q7", "Q8", "Q9"]
GROUPS = ["age", "gender", "region", "education", "news", "lang"]
AGE_ORDER = ["18-20", "21-23", "24-26", "27+"]


def demo_data(n, seed=7):
    """Made-up responses with the same columns as the real table."""
    rng = np.random.default_rng(seed)
    mood = rng.normal(0, 1, n)  # a shared "trust" mood so the demo has some structure
    def likert(center, spread=1.0):
        return np.clip(np.rint(center + rng.normal(0, spread, n)), 1, 5).astype(int)
    df = pd.DataFrame({
        "id": np.arange(1, n + 1),
        "created_at": pd.date_range("2026-12-01", periods=n, freq="37min"),
        "q1": likert(2.8 + 0.6 * mood), "q2": likert(2.7 + 0.6 * mood), "q3": likert(3.6 - 0.6 * mood),
        "q4": likert(3.0 + 0.4 * mood), "q5": likert(3.8), "q6": likert(2.6), "q7": likert(3.9),
        "q8": likert(3.2), "q9": likert(2.9), "q10": likert(3.1 + 0.5 * mood), "q11": likert(4.0 + 0.3 * mood),
        "age": rng.choice(AGE_ORDER, n, p=[.3, .4, .2, .1]),
        "gender": rng.choice(["Female", "Male", "Other", "Prefer not to say"], n, p=[.5, .42, .04, .04]),
        "region": rng.choice(["Urban area", "Rural area"], n, p=[.7, .3]),
        "education": rng.choice(["Secondary", "Currently in university", "Bachelor's", "Master's or higher"], n, p=[.1, .6, .22, .08]),
        "news": rng.choice(["TV", "Social media", "News websites", "Friends and family", "Other"], n, p=[.1, .5, .2, .15, .05]),
        "lang": rng.choice(["en", "ru", "kk"], n, p=[.2, .5, .3]),
    })
    df["comment"] = None
    df.loc[df.index % 9 == 0, "comment"] = "Больше прозрачности и обратная связь от чиновников"
    df["comment_flag"] = None
    return df


def load(path):
    df = pd.read_csv(path)
    df.columns = [c.strip().lower() for c in df.columns]
    missing = [q.lower() for q in ITEMS if q.lower() not in df.columns]
    if missing:
        sys.exit(f"Columns not found in {path}: {', '.join(missing)}. Export the whole 'responses' table.")
    for c in (q.lower() for q in ITEMS):
        df[c] = pd.to_numeric(df[c], errors="coerce")
    return df.dropna(subset=[q.lower() for q in ITEMS]).copy()


def add_scores(df):
    df["trust"] = (df.q1 + df.q2 + (6 - df.q3) + df.q4) / 4
    df["engagement"] = (df.q10 + df.q11) / 2
    df["trust_level"] = np.where(df.trust < 2.5, "low", np.where(df.trust > 3.5, "high", "medium"))
    return df


def r2(x):
    # Round half up, like the SQL queries and the website (Python's round() would turn 3.425 into 3.42).
    return float(Decimal(str(float(x))).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)) if pd.notna(x) else None


def pct(x):
    return int(Decimal(str(float(x))).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def build_tables(df):
    n = len(df)
    comments = df["comment"] if "comment" in df.columns else pd.Series(dtype=object)
    flags = df["comment_flag"] if "comment_flag" in df.columns else pd.Series(dtype=object)
    overview = pd.DataFrame({
        "metric": ["responses", "mean trust (1-5)", "sd trust", "mean engagement (1-5)", "sd engagement",
                   "correlation trust-engagement", "comments kept", "comments rejected"],
        "value": [n, r2(df.trust.mean()), r2(df.trust.std()), r2(df.engagement.mean()), r2(df.engagement.std()),
                  r2(df.trust.corr(df.engagement)), int(comments.notna().sum()), int(flags.notna().sum())],
    })

    rows = []
    for g in GROUPS:
        if g not in df.columns:
            continue
        for cat, part in df.dropna(subset=[g]).groupby(g):
            rows.append({"variable": g, "category": cat, "n": len(part), "mean_trust": r2(part.trust.mean()),
                         "sd_trust": r2(part.trust.std()), "mean_engagement": r2(part.engagement.mean())})
    by_group = pd.DataFrame(rows)

    rows = []
    for q, label in ITEMS.items():
        s = df[q.lower()]
        row = {"item": q, "statement": label, "n": len(s), "mean": r2(s.mean())}
        for k in range(1, 6):
            row[f"a{k}"] = int((s == k).sum())
        row["pct_disagree"] = pct(100 * (s <= 2).mean())
        row["pct_neutral"] = pct(100 * (s == 3).mean())
        row["pct_agree"] = pct(100 * (s >= 4).mean())
        rows.append(row)
    statements = pd.DataFrame(rows)

    value = pd.DataFrame([{"item": q, "statement": ITEMS[q], "n": n,
                           "r_with_trust": r2(df[q.lower()].corr(df.trust)),
                           "r_with_engagement": r2(df[q.lower()].corr(df.engagement))} for q in VALUE_ITEMS])

    news = pd.DataFrame()
    if "news" in df.columns:
        d = df.dropna(subset=["news"])
        news = (d.groupby("news").trust_level.value_counts().unstack(fill_value=0)
                .reindex(columns=["low", "medium", "high"], fill_value=0))
        news.insert(0, "n", news.sum(axis=1))
        for lvl in ["low", "medium", "high"]:
            news[f"pct_{lvl}"] = (100 * news[lvl] / news["n"]).map(pct)
        news = news.sort_values("n", ascending=False).reset_index()

    age_region = pd.DataFrame()
    if {"age", "region"} <= set(df.columns):
        d = df.dropna(subset=["age"])
        age_region = d.groupby("age").apply(lambda p: pd.Series({
            "n": len(p),
            "urban": r2(p.loc[p.region == "Urban area", "trust"].mean()),
            "rural": r2(p.loc[p.region == "Rural area", "trust"].mean()),
            "all_regions": r2(p.trust.mean())}), include_groups=False).reset_index()

    cm = pd.DataFrame()
    if "comment" in df.columns:
        keep = [c for c in ["created_at", "lang", "age", "region", "trust", "engagement", "comment"] if c in df.columns]
        cm = df[df.comment.notna()][keep].copy()
        cm["trust"] = cm.trust.map(r2)
        cm["engagement"] = cm.engagement.map(r2)

    return {"Overview": overview, "By group": by_group, "Statements": statements, "Value statements": value,
            "News x trust": news, "Age x region": age_region, "Comments": cm}


def write_excel(tables, path):
    with pd.ExcelWriter(path, engine="openpyxl") as xw:
        for name, t in tables.items():
            t.to_excel(xw, sheet_name=name, index=False)
            ws = xw.sheets[name]
            ws.freeze_panes = "A2"
            for i, col in enumerate(t.columns, start=1):
                width = max([len(str(col))] + [len(str(v)) for v in t[col].head(200)]) + 2
                ws.column_dimensions[ws.cell(row=1, column=i).column_letter].width = min(width, 70)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv", nargs="?", help="CSV exported from the Supabase 'responses' table")
    ap.add_argument("-o", "--out", default="survey_tables.xlsx", help="output workbook (default: survey_tables.xlsx)")
    ap.add_argument("--demo", type=int, metavar="N", help="use N made-up responses instead of a CSV")
    a = ap.parse_args()
    if a.demo:
        df = demo_data(a.demo)
    elif a.csv:
        df = load(a.csv)
    else:
        ap.error("give a CSV file or use --demo N")
    if df.empty:
        sys.exit("No complete responses in the file.")
    tables = build_tables(add_scores(df))
    write_excel(tables, a.out)
    print(f"{len(df)} responses -> {a.out} ({', '.join(tables)})")


if __name__ == "__main__":
    main()

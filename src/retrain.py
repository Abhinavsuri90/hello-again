"""Retrain the model on your own donors. It is saved only if it beats the model in use.

    python src/retrain.py gifts.csv --asked 2026-06-01 --out docs/model.json

gifts.csv needs a header and three columns: date (2026-05-31), donor (a name or any code) and amount.
--asked is the day a round of messages went out. The model learns from gifts before that day who gave in the --days after it.
Only people who had been quiet for a year or more are used, as in the app. If only some of them were messaged,
pass --list with one donor per line. Nobody else is counted as having said no.
"""
import argparse, json, os
import numpy as np, pandas as pd
from sklearn.model_selection import StratifiedKFold
from ship_model import F, fit, predict, top

def table(g, asked):
    """The same 14 inputs as docs/model.js, one row per donor."""
    g = g.sort_values(["donor", "date"], kind="stable"); k = g.donor; now = asked.year * 12 + asked.month
    ago = now - (g.date.dt.year * 12 + g.date.dt.month); by = g.assign(ago=ago, near=g.amount.where(ago <= 36, 0), r=ago <= 36).groupby("donor", sort=True)
    n, total, first, last, amt = by.size(), by.amount.sum(), by.ago.first(), by.ago.last(), by.amount
    second = ago[k.groupby(k).cumcount() == 1].set_axis(k[k.groupby(k).cumcount() == 1])
    return pd.DataFrame({"months_since_last": last, "months_since_first": first, "gifts": n, "total": total, "average": total / n, "last_amount": amt.last(), "largest": amt.max(), "smallest": amt.min(),
        "last_vs_average": amt.last() / (total / n).clip(lower=.5), "gifts_per_year": n / (first - last + 12).clip(lower=12) * 12, "gap_first_second": (first - second.reindex(n.index)).fillna(-1),
        "gifts_recent": by.r.sum(), "recent_total": by.near.sum(), "overdue": last / ((first - last) / (n - 1).clip(lower=1)).clip(lower=1)}).astype(float)

def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("gifts"); p.add_argument("--asked", required=True, type=pd.Timestamp); p.add_argument("--days", type=int, default=90); p.add_argument("--list"); p.add_argument("--now", default="docs/model.json", help="the model in use"); p.add_argument("--out", required=True); a = p.parse_args()
    g = pd.read_csv(a.gifts); g.columns = g.columns.str.strip().str.lower(); g["date"] = pd.to_datetime(g.date); g = g[g.amount > 0]; g["donor"] = g.donor.astype(str).str.strip()
    end = a.asked + pd.Timedelta(days=a.days); after = g[(g.date >= a.asked) & (g.date < end)].groupby("donor").amount.sum(); d = table(g[g.date < a.asked], a.asked); d = d[d.months_since_last >= 12]
    if a.list: d = d[d.index.isin({x.strip() for x in open(a.list, encoding="utf-8")})]
    d["gift"] = after.reindex(d.index).fillna(0.); d["gave"] = (d.gift > 0).astype(int); d = d.reset_index(drop=True); print(f"{len(d):,} quiet donors, {d.gave.sum():,} gave within {a.days} days")
    if d.gave.sum() < 200: raise SystemExit("Too few gifts to learn from. Keep the model in use until at least 200 quiet donors have given again.")
    old, money = json.load(open(a.now)), ["total", "average", "last_amount", "largest", "smallest", "recent_total"]; o = d.copy(); o[money] *= old["median_last_gift"] / d.last_amount.median()
    rows = []
    for s in range(3):
        for tr, te in StratifiedKFold(5, shuffle=True, random_state=s).split(d, d.gave):
            t = d.iloc[te]; rows.append([t.gift.mean() * 1000, top(t.gift.values, t.last_amount.values), top(t.gift.values, predict(old, o.iloc[te])[2]), top(t.gift.values, predict(fit(d.iloc[tr]), t)[2])])
    r = pd.DataFrame(rows, columns=["everyone", "largest last gift", "model in use", "new model"]); print("\nMoney given per 1,000 messages, top 20%, on donors held out of training (5 folds, 3 times)"); print(r.agg(["mean", "std"]).T.round(1).to_string())
    gap = r["new model"] - r["model in use"]; print(f"\nNew model against the model in use: {gap.mean():+.1f}, better in {(gap > 0).sum()} of {len(gap)} folds")
    if gap.mean() <= 0 or (gap > 0).mean() < .7: raise SystemExit("Not clearly better. The model in use was kept.")
    json.dump(fit(d), open(a.out + ".part", "w"), separators=(",", ":")); os.replace(a.out + ".part", a.out); print("Saved", a.out)

if __name__ == "__main__": main()

"""Builds notebook/hello-again.ipynb. The notebook is self-contained and runs top to bottom on a CPU."""
import nbformat as nbf
C = []
md = lambda s: C.append(nbf.v4.new_markdown_cell(s.strip()))
py = lambda s: C.append(nbf.v4.new_code_cell(s.strip()))

md("""
# Hello Again: which past donors should a rescuer message today?

**PetFinder.my AI Fur Good.** [Live demo](https://abhinavsuri90.github.io/hello-again/) · [Code](https://github.com/Abhinavsuri90/hello-again)

Many rescuers owe a clinic money and already know people who helped before. They have time for a few messages a day.
Hello Again decides **who to message first** and **what amount to suggest**.

This notebook trains the model behind the app and tests it on **real donations**: 191,779 people who once gave to a
charity, went quiet, and were asked again.

| Question | Section |
|---|---|
| What is the data, and what can a rescuer know? | 1, 2 |
| Does the model beat simple rules? | 3, 4 |
| Do the percentages mean what they say? | 5 |
| Where does it fail? | 6, 7 |
| Is the suggested amount sensible? | 8 |
| Which facts matter? | 9 |
| Is this the model in the app? | 10 |
| What does it cost, and what could it raise? | 11 |
""")
md("""
## 1. Real donors who went quiet

The data is [KDD Cup 1998](https://doi.org/10.24432/C5401H) (Parsa, I., UCI Machine Learning Repository, CC BY 4.0).
Each row is a person who had given before, had given nothing for about a year, and was sent an appeal by post in June 1997. We know who
gave and how much. The organisers split it into 95,412 learning rows and 96,367 validation rows. We train only on the
first and use the second only for testing.

PetFinder.my's starter data has no donations in it, so it cannot answer this question.
""")
py("""
import json, os, urllib.request, warnings, zipfile
import numpy as np, pandas as pd, matplotlib.pyplot as plt
from scipy.stats import norm
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import StratifiedKFold
import lightgbm as lgb
warnings.filterwarnings("ignore")

BASE, D = "https://kdd.ics.uci.edu/databases/kddcup98/epsilon_mirror/", os.environ.get("KDD98_DIR", "kdd98")
os.makedirs(D, exist_ok=True)
for f in ("cup98lrn.zip", "cup98val.zip", "valtargt.txt"):
    if not os.path.exists(f"{D}/{f}"):
        for attempt in range(4):
            try:
                urllib.request.urlretrieve(BASE + f, f"{D}/{f}"); break
            except OSError as e:
                print("retrying", f, e)
print({f: os.path.getsize(f"{D}/{f}") for f in ("cup98lrn.zip", "cup98val.zip", "valtargt.txt")})
""")
md("""
## 2. Only what a rescuer can know

The original file has 481 columns, including census data about each neighbourhood. A rescuer has none of that. We keep
**gift dates and amounts**, which appear on any bank or e-wallet statement, and turn them into 14 numbers.
""")
py("""
ASK, R = 97 * 12 + 6, range(3, 25)      # the appeal went out in June 1997
F = ["months_since_last", "months_since_first", "gifts", "total", "average", "last_amount", "largest", "smallest",
     "last_vs_average", "gifts_per_year", "gap_first_second", "gifts_recent", "recent_total", "overdue"]
COLS = ["CONTROLN", "RAMNTALL", "NGIFTALL", "MINRAMNT", "MAXRAMNT", "LASTGIFT", "LASTDATE", "FISTDATE", "NEXTDATE"]
COLS += [f"RDATE_{i}" for i in R] + [f"RAMNT_{i}" for i in R]

def months_before(yymm):
    v = pd.to_numeric(yymm, errors="coerce").where(lambda x: x > 0)
    return ASK - ((v // 100) * 12 + v % 100)

def features(d):
    n, total = d.NGIFTALL.clip(lower=1), d.RAMNTALL
    since = pd.concat([months_before(d[f"RDATE_{i}"]) for i in R], axis=1)
    amount = d[[f"RAMNT_{i}" for i in R]].apply(pd.to_numeric, errors="coerce")
    first, last, second = (months_before(d[c]) for c in ("FISTDATE", "LASTDATE", "NEXTDATE"))
    f = pd.DataFrame({"months_since_last": last, "months_since_first": first, "gifts": n, "total": total, "average": total / n,
        "last_amount": d.LASTGIFT, "largest": d.MAXRAMNT, "smallest": d.MINRAMNT, "last_vs_average": d.LASTGIFT / (total / n).clip(lower=0.5),
        "gifts_per_year": n / (first - last + 12).clip(lower=12) * 12, "gap_first_second": first - second,
        "gifts_recent": since.notna().sum(axis=1), "recent_total": amount.sum(axis=1),
        "overdue": last / ((first - last) / (n - 1).clip(lower=1)).clip(lower=1)})
    return f.replace([np.inf, -np.inf], np.nan).astype("float32")

def load(zip_name, txt, targets=None):
    with zipfile.ZipFile(f"{D}/{zip_name}") as z, z.open(txt) as h:
        d = pd.read_csv(h, usecols=COLS + ([] if targets else ["TARGET_B", "TARGET_D"]), low_memory=False)
    if targets: d = d.merge(pd.read_csv(f"{D}/{targets}"), on="CONTROLN", validate="one_to_one")
    return features(d).assign(gave=d.TARGET_B.astype(int).values, gift=d.TARGET_D.astype(float).values)

learn, test = load("cup98lrn.zip", "cup98LRN.txt"), load("cup98val.zip", "cup98VAL.txt", "valtargt.txt")
for n, d in (("learning", learn), ("test", test)):
    print(f"{n:9s} {len(d):6d} people | gave {d.gave.mean():.2%} | average gift ${d.gift[d.gave == 1].mean():.2f} | raised per 1,000 asked ${d.gift.mean() * 1000:.0f}")
""")
md("""
## 3. The model, and what it has to beat

**Model.** Two linear models on the same 14 inputs: the chance of a gift, and its size if there is one. Multiplying them
gives the expected gift, which sets the order. Each input is first mapped to a normal score through 41 stored points, so
the whole model fits in 6 KB and gives the same answer in Python and JavaScript.

**Rules to beat.** Each needs no model: most recent gift, most gifts, largest last gift, and combinations.

**Measure.** A rescuer cannot message everyone, so we contact the top 20% and count **money raised per 1,000 messages**.
We fixed this measure before looking at results.
""")
py("""
Q = np.r_[0.002, np.linspace(0.025, 0.975, 39), 0.998]

def fit(d, cols=F):
    X, g, grid = d[cols].fillna(-1).astype(float), d.gave.values == 1, {}
    for c in cols:
        xs = np.round(np.quantile(X[c], Q), 4); u = np.unique(xs)
        grid[c] = [u.tolist(), [round(float(norm.ppf(Q[xs == v].mean())), 4) for v in u]]
    m = {"features": list(cols), "grid": grid}; Z = scores(m, d)
    a, b = LogisticRegression(C=0.05, max_iter=500).fit(Z, d.gave), Ridge(30).fit(Z[g], np.log(d.gift[g]))
    m["give"] = [round(float(v), 5) for v in np.r_[a.intercept_, a.coef_[0]]]
    m["size"] = [round(float(v), 5) for v in np.r_[b.intercept_, b.coef_]]
    m["smear"] = round(float(np.exp(np.log(d.gift[g]) - b.predict(Z[g])).mean()), 5)
    m["median_last_gift"] = float(d.last_amount.median())
    return m

def scores(m, d):
    X = d[m["features"]].fillna(-1).astype(float)
    return np.column_stack([np.interp(X[c], *m["grid"][c]) for c in m["features"]])

def predict(m, d):
    Z = scores(m, d)
    p = 1 / (1 + np.exp(-(m["give"][0] + Z @ np.array(m["give"][1:]))))
    typical = np.exp(m["size"][0] + Z @ np.array(m["size"][1:]))
    return p, typical, p * typical * m["smear"]

def trees(a, b):
    P = dict(n_estimators=300, learning_rate=0.03, num_leaves=8, min_child_samples=400, subsample=0.7, subsample_freq=1,
             colsample_bytree=0.6, reg_lambda=20, verbose=-1, random_state=0)
    A, B, g = a[F].fillna(-1), b[F].fillna(-1), a.gave.values == 1
    p = lgb.LGBMClassifier(**P).fit(A, a.gave).predict_proba(B)[:, 1]
    s = lgb.LGBMRegressor(**{**P, "min_child_samples": 60, "n_estimators": 200}).fit(A[g], np.log(a.gift[g]))
    return p * np.exp(s.predict(B)) * np.exp(np.log(a.gift[g]) - s.predict(A[g])).mean()

pct = lambda s: s.rank(pct=True).values
def rules(d):
    return {"Most recent gift": -d.months_since_last.values + 1e-6 * d.gifts.values, "Most gifts": d.gifts.values.astype(float),
            "Largest last gift": d.last_amount.values.astype(float), "Recent and often": pct(d.gifts) + pct(-d.months_since_last),
            "Recent, often and large": pct(d.gifts) + pct(-d.months_since_last) + pct(d.average)}

def raised(gift, s, cap=0.2):
    return gift[np.argsort(-np.asarray(s), kind="stable")[:int(round(cap * len(gift)))]].mean() * 1000

rows, once = [], []
for k, (tr, te) in enumerate(StratifiedKFold(5, shuffle=True, random_state=7).split(learn, learn.gave)):
    a, b = learn.iloc[tr], learn.iloc[te]; g = b.gift.values
    r = {"Everyone": g.mean() * 1000, **{n: raised(g, s) for n, s in rules(b).items()}, "Hello Again (linear)": raised(g, (v := predict(fit(a), b)[2])), "Boosted trees": raised(g, trees(a, b))}
    o = b.gifts.values == 1; once.append((raised(g[o], v[o]), raised(g[o], b.last_amount.values[o].astype(float)), g[o].mean() * 1000)); rows.append(r)
cv = pd.DataFrame(rows).agg(["mean", "std"]).T.sort_values("mean")
print("Five folds on the learning rows: US$ per 1,000 messages, top 20%"); print(cv.round(0).astype(int).to_string())
print("\\nOnly people who gave once: model %.0f | largest last gift %.0f | everyone %.0f" % tuple(np.mean(once, axis=0)))
""")
md("""
The linear model and the boosted trees are level, so we ship the linear one: smaller, and easier to explain to a donor
or a rescuer. That choice was made here, before the test rows were scored.

## 4. The test on people the model never saw
""")
py("""
model = fit(learn); p, typical, value = predict(model, test); gift = test.gift.values
table = {"Everyone": np.zeros(len(test)), **rules(test), "Hello Again": value}
caps = (0.05, 0.1, 0.2, 0.3, 0.5)
res = pd.DataFrame({n: [gift.mean() * 1000 if n == "Everyone" else raised(gift, s, c) for c in caps] for n, s in table.items()}, index=[f"top {int(c * 100)}%" for c in caps]).T
print("US$ raised per 1,000 messages"); print(res.round(0).astype(int).to_string())

def gap(s1, s2, cap=0.2, n=1000, seed=1):
    k, N, r = int(round(cap * len(gift))), len(gift), np.random.RandomState(seed); o = []
    for s in (s1, s2):
        z = np.zeros(N, bool); z[np.argsort(-s, kind="stable")[:k]] = True; o.append(z)
    out = []
    for _ in range(n):
        w = np.bincount(r.randint(0, N, N), minlength=N); out.append(sum(q * (w @ (gift * z)) / (w @ z) for q, z in zip((1000, -1000), o)))
    return np.percentile(out, [2.5, 97.5])
print()
for n in ("Recent and often", "Largest last gift", "Recent, often and large"):
    lo, hi = gap(value, table[n]); print(f"Hello Again minus '{n}': {res.loc['Hello Again', 'top 20%'] - res.loc[n, 'top 20%']:+.0f}, 95% interval {lo:+.0f} to {hi:+.0f}")
""")
py("""
fig, ax = plt.subplots(figsize=(8, 4.2)); share = np.linspace(0.01, 1, 60)
cum = lambda s: [gift[np.argsort(-s, kind="stable")[:int(c * len(gift))]].sum() / 1000 for c in share]
ax.plot(share * 100, cum(value), color="#0b6e4f", lw=2.2, label="Hello Again"); ax.plot(share * 100, cum(table["Recent, often and large"]), color="#b4642d", lw=1.8, label="Best simple rule")
ax.plot([0, 100], [0, gift.sum() / 1000], color="#7b8880", ls="--", lw=1.6, label="Random order")
ax.set(xlabel="People messaged (%)", ylabel="Raised (US$ thousand)", title="More is raised early when the right people come first", xlim=(0, 100), ylim=(0, None))
ax.spines[["top", "right"]].set_visible(False); ax.grid(axis="y", color="#e4e9e2"); ax.legend(frameon=False); plt.tight_layout(); plt.show()
""")
md("""
**How to read this.** Messaging the top 20% raises about half as much again per message as messaging everyone. Most of
that gain comes from simple facts that a good rule also uses. The model's own lead over the best rule is smaller, about
7% to 8%, and the interval stays above zero.

**Disclosure.** We scored the test rows once with an earlier version of the input mapping (US$1,203) and again with this
portable version. Nothing was tuned on them.

## 5. Do the percentages mean what they say?

The app tells a rescuer "about 6 in 100 people with this history gave". That has to be true.
""")
py("""
t = pd.DataFrame({"chance_said": p, "gave": test.gave.values, "value_said": value, "gift": gift})
a = t.groupby(pd.qcut(t.chance_said, 10, labels=False)).agg(chance_said=("chance_said", "mean"), chance_real=("gave", "mean"))
b = t.groupby(pd.qcut(t.value_said, 10, labels=False)).agg(gift_expected=("value_said", "mean"), gift_real=("gift", "mean"))
out = pd.concat([a, b], axis=1); out.index = [f"tenth {i + 1}" for i in out.index]; print(out.round(3).to_string())
print(f"\\nAverage gap in the chance: {(a.chance_said - a.chance_real).abs().mean() * 100:.2f} points | AUC for who gives: {roc_auc_score(test.gave, p):.3f}")
""")
md("""
The chances are well matched to what happened. An AUC near 0.6 is modest: nobody can say exactly who will give.
The value is in putting the better bets first.

## 6. Where it fails
""")
py("""
seg = {"Gave once": test.gifts == 1, "Gave 2 to 5 times": test.gifts.between(2, 5), "Gave 6 times or more": test.gifts >= 6,
       "Last gift under $10": test.last_amount < 10, "Last gift $10 to $20": test.last_amount.between(10, 20), "Last gift over $20": test.last_amount > 20}
R_ = rules(test); rows = []
for n, m in seg.items():
    m = m.values; q = gift[m]
    rows.append((n, m.sum(), raised(q, value[m]), raised(q, R_["Largest last gift"][m]), q.mean() * 1000, p[m].mean() * 100, test.gave[m].mean() * 100))
print(pd.DataFrame(rows, columns=["group", "people", "model", "largest last gift", "everyone", "chance said %", "chance real %"]).round(1).to_string(index=False))
""")
md("""
For people who have **given only once**, the model is of little use here: $724, against $719 for messaging everyone and
$827 for sorting by the size of that one gift. In the learning folds (section 3) the same gap was small, about $870
against $900, so we did not add a special rule. Adding one now, because of what the test rows show, would be tuning on the test.
In every other group shown, the model leads.

## 7. A rescuer has 200 donors, not 96,000

We draw many small lists from the test rows and message the top 20% of each.
""")
py("""
r, S = np.random.RandomState(3), {"model": value, "rule": R_["Largest last gift"]}; rows = []
for n in (100, 200, 500, 2000):
    idx = r.randint(0, len(test), (4000, n)); k = n // 5
    got = {q: np.take_along_axis(gift[idx], np.argsort(-x[idx], axis=1, kind="stable")[:, :k], 1).sum(1) for q, x in S.items()}; rnd = gift[idx][:, :k].sum(1)
    rows.append((n, k, got["model"].mean(), got["rule"].mean(), rnd.mean(), (got["model"] > rnd).mean() * 100, (got["model"] == 0).mean() * 100))
print(pd.DataFrame(rows, columns=["donors", "messages", "model $", "largest last gift $", "random $", "model beats random %", "model raised nothing %"]).round(0).astype(int).to_string(index=False))
""")
md("""
On average the order helps at every size, but one small list is mostly luck. With 100 donors, the model beat a random
order less than half the time, because often neither raised anything. That is why the app shows a range and the
chance of raising nothing, and why the strongest use is a shelter, or PetFinder.my itself, with thousands of past donors.

## 8. Is the suggested amount sensible?
""")
py("""
g = test.gave.values == 1; e = lambda x: np.abs(np.asarray(x)[g] - gift[g])
print("People who gave: distance between the suggestion and the real gift")
for n, x in (("Hello Again", typical), ("Same as last gift", test.last_amount), ("Average past gift", test.average)):
    print(f"  {n:18s} median ${np.median(e(x)):.2f} | within 50% of the real gift: {(e(x) <= 0.5 * gift[g]).mean():.0%}")
""")
md("""
The suggestion is about as close as repeating the last gift. This shows it is a normal amount for that person. It does
**not** show that suggesting it makes anyone give more. That needs a live test.

## 9. Which facts matter?
""")
py("""
SIZE = ["total", "average", "last_amount", "largest", "smallest", "last_vs_average", "recent_total"]; TIME = ["months_since_last", "overdue"]
HABIT = [c for c in F if c not in SIZE + TIME]
def folds(cols):
    out = []
    for tr, te in StratifiedKFold(5, shuffle=True, random_state=7).split(learn, learn.gave):
        chance, _, v = predict(fit(learn.iloc[tr], cols), learn.iloc[te])
        out.append((raised(learn.gift.values[te], v), roc_auc_score(learn.gave.values[te], chance)))
    return np.array(out)
full = folds(F); print(f"all 14 inputs       US$ {full[:, 0].mean():.0f} | AUC {full[:, 1].mean():.4f}")
for n, drop in (("gift sizes", SIZE), ("how recent", TIME), ("how often", HABIT)):
    x = folds([c for c in F if c not in drop]); d = x - full
    print(f"without {n:11s} US$ {x[:, 0].mean():.0f} | AUC {x[:, 1].mean():.4f} | change {d[:, 0].mean():+.0f} (spread over folds {d[:, 0].std(ddof=1):.0f}), AUC {d[:, 1].mean():+.4f} (worse in {(d[:, 1] < 0).sum()} of 5 folds)")
""")
md("""
Gift sizes carry nearly all of the money gain. Taking out recency or frequency changes the money by less than the spread
between folds, so we cannot claim that either one raises more here. They do help slightly in saying who will give (the
AUC column). A likely reason the effect is so small is that everyone in this data had already been quiet for about a year.

## 10. This is the model in the app

We download the file the live site uses and compare it with the one trained above.
""")
py("""
json.dump(model, open("model.json", "w"), separators=(",", ":")); print("model size:", os.path.getsize("model.json"), "bytes")
try:
    live = json.load(urllib.request.urlopen("https://abhinavsuri90.github.io/hello-again/model.json", timeout=30))
    q = predict(live, test); print("largest difference in chance:", f"{np.abs(q[0] - p).max():.1e}", "| in expected gift:", f"{np.abs(q[2] - value).max():.1e}")
except Exception as e:
    print("The live file could not be read just now:", e)
""")
md("""
The repository also has a check that the JavaScript version gives the same answers as Python on 300 people.

## 11. Cost, and what it could raise

**Cost.** The app is a set of static files. The model runs on the rescuer's device and messages are sent from the
rescuer's own WhatsApp.

**Funds.** These are **scenarios, not results**. No real donor has been contacted. The only measured number is the
expected gift per message in the test, written as a share of a typical past gift. Everything marked "assumed" is our guess.
""")
py("""
page_kb, visits = 40, 20                                    # rounded-up page weight; assumed visits per user a month
gb = 1000 * visits * page_kb / 1e6
print(f"Traffic for 1,000 active users: {gb:.1f} GB a month. Model cost: $0, it runs on the user's device.")
top = np.argsort(-value, kind="stable")[:int(round(0.2 * len(value)))]; gives, last = (gift[top] > 0).mean(), test.last_amount.median()
share = gift[top].mean() / last; print(f"Measured, top 20%: {gives:.1%} gave, and each message brought {share:.3f} of a typical last gift\\n")
sc = pd.DataFrame({"messages per rescuer a month (assumed)": [10, 20, 40], "typical past gift, RM (assumed)": [20, 30, 50], "response compared with the test (assumed)": [0.25, 0.5, 1.0]}, index=["low", "base", "high"])
m, t, r_ = (sc.iloc[:, i] for i in range(3))
sc["quiet donors each rescuer needs"] = (m * 3 / 0.2).astype(int)          # 90 days' messages are the top 20% of the list
sc["gifts a month"] = (1000 * m * gives * r_).round().astype(int); sc["RM given a month"] = (1000 * m * t * r_ * share).round(-1).astype(int)
sc["RM payment fees (3% + RM1 a gift)"] = (0.03 * sc["RM given a month"] + sc["gifts a month"]).round(-1).astype(int)
sc["RM left for clinics"] = sc["RM given a month"] - sc["RM payment fees (3% + RM1 a gift)"]; print("Per 1,000 active rescuers"); print(sc.T.to_string())
quiet, t, r_ = 3927, 50, 0.5; k = int(0.2 * quiet)
print(f"\\nOne shelter with 5,000 past donors, {quiet:,} of them quiet, messaging {k} of them once (typical gift RM{t}, assumed; half the test response, assumed)")
for n in ("Hello Again", "Recent, often and large", "Recent and often", "Everyone"):
    print(f"  {n:24s} RM{k * t * r_ * res.loc[n, 'top 20%'] / 1000 / last:,.0f}")
""")
md("""
## What this does and does not show

- **Different people, different time.** The donors were American and were asked by post in 1997. Malaysian donors asked on
  WhatsApp may respond more or less often. The first job with live data is to measure that.
- **No comparison group.** Everyone in the data was asked, so we cannot say how many would have given anyway.
- **Quiet donors only.** The model is for people silent for about a year or more. The app thanks recent donors instead.
- **Privacy.** A donor list is personal. The app reads it on the device and never uploads it.

Code: MIT. Text: CC BY 4.0. Donor data: Parsa, I. (1998), KDD Cup 1998, UCI, CC BY 4.0.
""")
nb = nbf.v4.new_notebook(cells=C, metadata={"kernelspec": {"name": "python3", "display_name": "Python 3", "language": "python"}, "language_info": {"name": "python"}})
nbf.write(nb, "notebook/hello-again.ipynb"); print(len(C), "cells")

"""Train the shipped model, check it, and write docs/model.json.

Each input is mapped to a normal score by linear interpolation on 41 stored points, then two linear models
estimate the chance of a gift and its likely size. The same arithmetic runs in docs/model.js.
    python src/ship_model.py cv | holdout | lists
"""
import json, sys, warnings
import numpy as np, pandas as pd
from scipy.stats import norm
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import StratifiedKFold
from donor_data import load

warnings.filterwarnings("ignore")
F = ["months_since_last", "months_since_first", "gifts", "total", "average", "last_amount", "largest", "smallest",
     "last_vs_average", "gifts_per_year", "gap_first_second", "gifts_recent", "recent_total", "overdue"]
Q = np.r_[0.002, np.linspace(0.025, 0.975, 39), 0.998]


def fit(d):
    X, g = d[F].fillna(-1).astype(float), d.gave.values == 1
    grid = {}
    for c in F:
        xs = np.round(np.quantile(X[c], Q), 4)
        u = np.unique(xs)
        grid[c] = [u.tolist(), [round(float(norm.ppf(Q[xs == v].mean())), 4) for v in u]]
    m = {"features": F, "grid": grid}
    Z = scores(m, d)
    a = LogisticRegression(C=0.05, max_iter=500).fit(Z, d.gave)
    b = Ridge(30).fit(Z[g], np.log(d.gift[g]))
    m["give"] = [round(float(v), 5) for v in np.r_[a.intercept_, a.coef_[0]]]
    m["size"] = [round(float(v), 5) for v in np.r_[b.intercept_, b.coef_]]
    m["smear"] = round(float(np.exp(np.log(d.gift[g]) - b.predict(Z[g])).mean()), 5)
    m["median_last_gift"] = float(d.last_amount.median())
    return m


def scores(m, d):
    X = d[F].fillna(-1).astype(float)
    return np.column_stack([np.interp(X[c], *m["grid"][c]) for c in F])


def predict(m, d):
    Z = scores(m, d)
    p = 1 / (1 + np.exp(-(m["give"][0] + Z @ np.array(m["give"][1:]))))
    typical = np.exp(m["size"][0] + Z @ np.array(m["size"][1:]))
    return p, typical, p * typical * m["smear"]


def top(gift, s, cap=0.2):
    return gift[np.argsort(-s, kind="stable")[: int(round(cap * len(gift)))]].mean() * 1000


def cluster_rules(d):
    pct = lambda s: s.rank(pct=True).values
    return {"largest last gift": d.last_amount.values, "recent, often and large": pct(d.gifts) + pct(-d.months_since_last) + pct(d.average)}


if __name__ == "__main__":
    learn, what = load("learn"), sys.argv[1]
    if what == "cv":
        v, folds = np.zeros(len(learn)), []
        for tr, te in StratifiedKFold(5, shuffle=True, random_state=7).split(learn, learn.gave):
            v[te] = predict(fit(learn.iloc[tr]), learn.iloc[te])[2]
            folds.append((top(learn.gift.values[te], v[te]), top(learn.gift.values[te], learn.last_amount.values[te])))
        a = np.array(folds)
        print("shipped form, top 20%%, pooled: %.0f per 1,000 | folds %s, mean %.0f sd %.0f | largest last gift folds mean %.0f sd %.0f" % (
            top(learn.gift.values, v), a[:, 0].round().astype(int).tolist(), a[:, 0].mean(), a[:, 0].std(ddof=1), a[:, 1].mean(), a[:, 1].std(ddof=1)))
    elif what == "holdout":
        m, h = fit(learn), load("holdout")
        json.dump(m, open("docs/model.json", "w"), separators=(",", ":"))
        p, t, v = predict(m, h); g = h.gave.values == 1
        print("model.json bytes", len(open("docs/model.json").read()), "| top 20%% raises %.0f per 1,000 | AUC of giving %.3f" % (top(h.gift.values, v), roc_auc_score(h.gave, p)))
        err = lambda x: np.abs(x - h.gift.values)[g]
        print("suggested amount, givers only: median error $%.2f (last gift $%.2f, average gift $%.2f); within 50%% of actual: %.0f%% vs %.0f%%" % (
            np.median(err(t)), np.median(err(h.last_amount.values)), np.median(err(h.average.values)),
            100 * np.mean(err(t) <= 0.5 * h.gift[g]), 100 * np.mean(err(h.last_amount.values) <= 0.5 * h.gift[g])))
        seg = {"1 gift ever": h.gifts == 1, "2 to 5 gifts": h.gifts.between(2, 5), "6 or more gifts": h.gifts >= 6,
               "last gift under $10": h.last_amount < 10, "last gift $10 to $20": h.last_amount.between(10, 20), "last gift over $20": h.last_amount > 20}
        r = cluster_rules(h)
        print("top 20% inside each group (model / largest last gift / everyone in the group)")
        for k, s in seg.items():
            q, s = h.gift.values[s.values], s.values
            print(f"  {k:22s} n={s.sum():6d}  {top(q, v[s]):6.0f} / {top(q, r['largest last gift'][s]):6.0f} / {q.mean()*1000:6.0f}   chance: said {p[s].mean():.3f}, was {h.gave[s].mean():.3f}")
        pd.DataFrame(h[F].iloc[:300]).assign(p=p[:300], typical=t[:300], value=v[:300]).to_json("data/parity.json", orient="records", double_precision=10)
    else:  # a rescuer has hundreds of past donors, not thousands
        h, r = load("holdout"), np.random.RandomState(3)
        s = {"model": predict(fit(learn), h)[2], **cluster_rules(h)}
        gift = h.gift.values
        print("lists drawn from held-out donors, message the top 20%")
        for n in (100, 200, 500, 2000):
            idx = r.randint(0, len(h), (4000, n)); k = n // 5
            got = {q: np.take_along_axis(gift[idx], np.argsort(-x[idx], axis=1, kind="stable")[:, :k], 1).sum(1) for q, x in s.items()}
            rand = gift[idx][:, :k].sum(1); m = got["model"]
            print(f"  {n:5d} donors, {k:3d} messages: average raised model ${m.mean():.0f}, largest last gift ${got['largest last gift'].mean():.0f}, random ${rand.mean():.0f}"
                  f" | model ahead of random in {np.mean(m > rand):.0%}, tied {np.mean(m == rand):.0%} | raised nothing {np.mean(m == 0):.0%} (random {np.mean(rand == 0):.0%})")

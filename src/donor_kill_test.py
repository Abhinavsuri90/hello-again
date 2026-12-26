"""Does a model on gift dates and amounts beat simple rules at choosing whom to contact?

Fixed before looking at results: contact the top 20% of quiet donors; compare money raised per 1,000 messages.
    python src/donor_kill_test.py cv         five folds on the learning set: compare models, choose one
    python src/donor_kill_test.py holdout M  one evaluation of model M on 96,367 held-out donors
"""
import sys, warnings
import numpy as np, pandas as pd
import sklearn  # noqa: F401
import lightgbm as lgb
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import QuantileTransformer
from donor_data import load

warnings.filterwarnings("ignore")
HISTORY = ["months_since_last", "months_since_first", "gifts", "total", "average", "last_amount", "largest", "smallest",
           "last_vs_average", "gifts_per_year", "gap_first_second", "gifts_recent", "recent_total", "overdue"]
CAPS = (0.05, 0.1, 0.2, 0.3, 0.5)
P = dict(n_estimators=300, learning_rate=0.03, num_leaves=8, min_child_samples=400, subsample=0.7, subsample_freq=1,
         colsample_bytree=0.6, reg_lambda=20, verbose=-1, n_jobs=6, random_state=0)


def prep(d, cols):
    return d[cols].fillna(-1)


def fit_predict(kind, a, b, cols=HISTORY):
    A, B, g = prep(a, cols), prep(b, cols), a.gave.values == 1
    if kind.startswith("linear"):
        q = lambda: QuantileTransformer(n_quantiles=200, output_distribution="normal", random_state=0)
        p = make_pipeline(q(), LogisticRegression(C=0.05, max_iter=500)).fit(A, a.gave).predict_proba(B)[:, 1]
        m = make_pipeline(q(), Ridge(30)).fit(A[g], np.log(a.gift[g]))
    else:
        p = lgb.LGBMClassifier(**P).fit(A, a.gave).predict_proba(B)[:, 1]
        m = lgb.LGBMRegressor(**{**P, "min_child_samples": 60, "n_estimators": 200}).fit(A[g], np.log(a.gift[g]))
    smear = np.exp(np.log(a.gift[g]) - m.predict(A[g])).mean()
    return p, p * np.exp(m.predict(B)) * smear


def rules(d):
    return {"random order": np.random.RandomState(0).rand(len(d)),
            "most recent gift": -d.months_since_last.values + 1e-6 * d.gifts.values,
            "most gifts": d.gifts.values.astype(float),
            "largest last gift": d.last_amount.values.astype(float),
            "recent and often": (d.gifts.rank(pct=True) + (-d.months_since_last).rank(pct=True)).values,
            "recent, often and large": (d.gifts.rank(pct=True) + (-d.months_since_last).rank(pct=True) + d.average.rank(pct=True)).values,
            "gifts per year x average": (d.gifts_per_year.fillna(0) * d.average).values}


def per_1000(gift, score, cap):
    k = int(round(cap * len(gift)))
    return gift[np.argsort(-score, kind="stable")[:k]].mean() * 1000


def boot(gift, s1, s2, cap, n=1000):
    k, N, r = int(round(cap * len(gift))), len(gift), np.random.RandomState(1)
    o1, o2 = np.zeros(N, bool), np.zeros(N, bool)
    o1[np.argsort(-s1, kind="stable")[:k]] = True; o2[np.argsort(-s2, kind="stable")[:k]] = True
    v1, v2 = gift * o1, gift * o2; out = []
    for _ in range(n):
        w = np.bincount(r.randint(0, N, N), minlength=N)
        out.append((w @ v1) / (w @ o1) * 1000 - (w @ v2) / (w @ o2) * 1000)
    return np.mean(out), *np.percentile(out, [2.5, 97.5])


def table(d, scores):
    g = d.gift.values
    print(f"{'who to contact first':34s} AUC    " + "  ".join(f"top {int(c*100):2d}%" for c in CAPS) + "   profit at $0.68 a letter")
    for n, s in scores.items():
        prof = f"{(g[s > 0.68] - 0.68).sum():8.0f}  ({(s > 0.68).mean():.0%} asked)" if n.startswith("model") else ""
        print(f"{n:34s} {roc_auc_score(d.gave, s):.3f}  " + "  ".join(f"{per_1000(g, s, c):7.0f}" for c in CAPS) + "   " + prof)
    print(f"{'everyone':34s} 0.500  " + "  ".join(f"{g.mean()*1000:7.0f}" for _ in CAPS) + f"   {(g - 0.68).sum():8.0f}  (100% asked)")


def compare(d, score, others, name, n=1000):
    for k, o in others.items():
        m, lo, hi = boot(d.gift.values, score, o, 0.2, n)
        print(f"{name} minus {k}, top 20%: {m:+.0f} per 1,000 messages, 95% interval {lo:+.0f} to {hi:+.0f}")


learn = load("learn")
if sys.argv[1] == "cv":
    s = {k: np.zeros(len(learn)) for k in ("model linear", "model trees", "model linear + ask counts", "model trees + ask counts")}
    for tr, te in StratifiedKFold(5, shuffle=True, random_state=7).split(learn, learn.gave):
        for k in s:
            cols = HISTORY + (["asks", "asks_12m"] if "ask counts" in k else [])
            s[k][te] = fit_predict(k.split()[1], learn.iloc[tr], learn.iloc[te], cols)[1]
    s["model average of both"] = (s["model linear"] + s["model trees"]) / 2
    r = rules(learn); table(learn, {**r, **s})
    best_rule = max(r, key=lambda n: per_1000(learn.gift.values, r[n], 0.2)); print("best rule at 20%:", best_rule)
    for k in ("model linear", "model trees"):
        compare(learn, s[k], {best_rule: r[best_rule]}, k, 400)
else:
    hold, kind = load("holdout"), sys.argv[2]
    p, v = fit_predict(kind, learn, hold)
    r = rules(hold); name = "model " + kind
    table(hold, {**r, name: v})
    compare(hold, v, {k: r[k] for k in ("largest last gift", "recent, often and large", "recent and often", "random order")}, name)
    d = pd.DataFrame({"p": p, "v": v, "gave": hold.gave, "gift": hold.gift}); d["tenth"] = pd.qcut(d.v, 10, labels=False) + 1
    print(d.groupby("tenth").agg(chance_predicted=("p", "mean"), chance_actual=("gave", "mean"),
                                 value_predicted=("v", "mean"), value_actual=("gift", "mean")).round(3).to_string())
    print(f"chance of giving: AUC {roc_auc_score(d.gave, d.p):.3f}")

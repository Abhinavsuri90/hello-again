"""KDD Cup 1998 donors, reduced to what a rescuer can know: gift dates and amounts.

Source: Parsa, I. (1998). KDD Cup 1998 [Dataset]. UCI Machine Learning Repository.
https://doi.org/10.24432/C5401H (CC BY 4.0). Every record is a lapsed donor: at least one
earlier gift, none in the 12 months before the June 1997 appeal.
"""
import os, sys, zipfile
import numpy as np, pandas as pd

ROOT = "data/kdd98/"
ASK = 97 * 12 + 6  # the appeal went out in June 1997
R = range(3, 25)
COLS = ["CONTROLN", "RAMNTALL", "NGIFTALL", "MINRAMNT", "MAXRAMNT", "LASTGIFT", "LASTDATE", "FISTDATE", "NEXTDATE",
        "NUMPROM", "NUMPRM12"] + [f"RDATE_{i}" for i in R] + [f"RAMNT_{i}" for i in R]


def months_before(yymm):
    v = pd.to_numeric(yymm, errors="coerce").where(lambda x: x > 0)
    return ASK - ((v // 100) * 12 + v % 100)


def features(d):
    n, total = d.NGIFTALL.clip(lower=1), d.RAMNTALL
    since = pd.concat([months_before(d[f"RDATE_{i}"]) for i in R], axis=1)
    amount = d[[f"RAMNT_{i}" for i in R]].apply(pd.to_numeric, errors="coerce")
    first, last, second = months_before(d.FISTDATE), months_before(d.LASTDATE), months_before(d.NEXTDATE)
    f = pd.DataFrame({
        "months_since_last": last, "months_since_first": first, "gifts": n, "total": total, "average": total / n,
        "last_amount": d.LASTGIFT, "largest": d.MAXRAMNT, "smallest": d.MINRAMNT,
        "last_vs_average": d.LASTGIFT / (total / n).clip(lower=0.5),
        "gifts_per_year": n / (first - last + 12).clip(lower=12) * 12,
        "gap_first_second": first - second, "gifts_recent": since.notna().sum(axis=1),
        "recent_total": amount.sum(axis=1), "overdue": last / ((first - last) / (n - 1).clip(lower=1)).clip(lower=1),
    })
    return f.replace([np.inf, -np.inf], np.nan).astype("float32")


def load(which):
    cache = f"{ROOT}{which}.pkl"
    if os.path.exists(cache):
        return pd.read_pickle(cache)
    name = {"learn": "cup98LRN", "holdout": "cup98VAL"}[which]
    with zipfile.ZipFile(f"{ROOT}{name.replace('LRN', 'lrn').replace('VAL', 'val')}.zip") as z, z.open(name + ".txt") as h:
        d = pd.read_csv(h, usecols=COLS + (["TARGET_B", "TARGET_D"] if which == "learn" else []), low_memory=False)
    if which == "holdout":
        d = d.merge(pd.read_csv(ROOT + "valtargt.txt"), on="CONTROLN", validate="one_to_one")
    out = features(d)
    out["asks"], out["asks_12m"] = d.NUMPROM.astype("float32"), d.NUMPRM12.astype("float32")
    out["gave"], out["gift"] = d.TARGET_B.astype(int), d.TARGET_D.astype(float)
    out.to_pickle(cache)
    return out


if __name__ == "__main__":
    for w in sys.argv[1:]:
        x = load(w)
        print(w, x.shape, f"gave {x.gave.mean():.4f}", f"mean gift of givers {x.gift[x.gave == 1].mean():.2f}",
              f"raised per 1,000 asked {x.gift.mean() * 1000:.0f}", f"profit asking all {(x.gift - 0.68).sum():.0f}")
        if w == "learn":
            print(x.describe(percentiles=[.05, .5, .95]).T[["mean", "min", "5%", "50%", "95%", "max"]].round(2).to_string())
            print("missing", x.isna().mean()[lambda s: s > 0].round(4).to_dict())

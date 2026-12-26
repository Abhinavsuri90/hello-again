# Hello Again

Hello Again helps animal rescuers win back people who have donated before.

A rescuer or shelter loads a donor list, or a bank or e-wallet statement, and enters an unpaid vet bill. The app
shows who to message first, suggests an amount, and writes the message in English or Malay. The list is read in the
browser and is never uploaded.

**Live demo:** https://abhinavsuri90.github.io/hello-again/

All donors in the demo are invented and all payments are pretend.

## How it works

1. The app turns each person's gift dates and amounts into 14 numbers, such as months since the last gift.
2. Two small linear models estimate the chance of another gift and its likely size. The model file is 6 KB.
3. People are listed by expected gift. Anyone who gave in the past 12 months gets a thank-you instead of a request.
   Anyone marked as messaged in the last 90 days, or marked "Don't contact again", is not listed.

## Results

Money given per 1,000 messages, by 96,367 past donors the model had never seen:

| Who gets a message | US$ |
|---|---|
| Everyone | 790 |
| Top 20% by "gave recently and often" | 901 |
| Top 20% by the best simple rule tested | 1,124 |
| **Top 20% by Hello Again** | **1,209** |

## Limits

- The training donors were American and were asked by post in 1997. Results by WhatsApp in Malaysia are not yet known.
- About 5 in 100 people gave. Most messages bring no gift.
- With a few hundred donors, luck matters more than the order.
- For people who have given only once, the model did little better than messaging everyone. Sorting by the size of that
  gift worked better.

## Run it

```
cd docs && python3 -m http.server 8000      # the app
node tests/run.mjs                          # checks
pip install playwright && playwright install chromium && python tests/browser.py   # checks in a real browser
pip install -r requirements.txt             # the model
python src/ship_model.py cv
python src/ship_model.py holdout            # writes docs/model.json
```

Download `cup98lrn.zip`, `cup98val.zip` and `valtargt.txt` from the
[UCI archive](https://kdd.ics.uci.edu/databases/kddcup98/kddcup98.html) into `data/kdd98/` first.

## Retrain it on your own donors

```
python src/retrain.py gifts.csv --asked 2026-06-01 --out docs/model.json
```

`gifts.csv` has three columns: `date`, `donor` (a name or any code) and `amount`. `--asked` is the day a round of messages
went out. The script learns who gave in the 90 days after it, and compares the new model with the one in use on donors it
did not train on. It saves the new model only if it is clearly better, and it needs at least 200 donors who gave again.
Training takes a few seconds on a laptop. The app needs no change, because `docs/model.json` keeps the same format.

`docs/model.json` holds, for each of the 14 inputs, up to 41 points that map it to a score, and the weights of two linear
models: `give` (the chance of a gift) and `size` (the log of its amount).

## Data and licence

Donor data: Parsa, I. (1998). KDD Cup 1998 [Dataset]. UCI Machine Learning Repository.
https://doi.org/10.24432/C5401H, CC BY 4.0. The full data is not included. `tests/parity.json` holds 14 derived numbers
for each of 300 donors, used to check the browser model.

Code: MIT.

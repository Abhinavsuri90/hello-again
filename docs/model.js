// Gift history in, chance and likely size of the next gift out. Mirrors src/ship_model.py.
export const monthIndex = d => d.getFullYear() * 12 + d.getMonth();

const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

function interp(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  const n = xs.length - 1;
  if (x >= xs[n]) return ys[n];
  let lo = 0, hi = n;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
  return ys[lo] + (ys[hi] - ys[lo]) * (x - xs[lo]) / (xs[hi] - xs[lo]);
}

export function features(gifts, asOf, scale = 1) {
  const g = [...gifts].sort((a, b) => a.date - b.date), now = monthIndex(asOf), n = g.length;
  const ago = g.map(x => now - monthIndex(x.date)), amt = g.map(x => x.amount / scale);
  const total = amt.reduce((a, b) => a + b, 0), first = ago[0], last = ago[n - 1], recent = ago.map(m => m <= 36);
  return {
    months_since_last: last, months_since_first: first, gifts: n, total, average: total / n, last_amount: amt[n - 1],
    largest: Math.max(...amt), smallest: Math.min(...amt), last_vs_average: amt[n - 1] / Math.max(total / n, 0.5),
    gifts_per_year: n / Math.max(first - last + 12, 12) * 12, gap_first_second: n > 1 ? first - ago[1] : -1,
    gifts_recent: recent.filter(Boolean).length, recent_total: amt.reduce((a, b, i) => a + (recent[i] ? b : 0), 0),
    overdue: last / Math.max((first - last) / Math.max(n - 1, 1), 1),
  };
}

export function predict(model, f) {
  const z = model.features.map(k => interp(f[k] ?? -1, ...model.grid[k]));
  const dot = w => z.reduce((s, v, i) => s + v * w[i + 1], w[0]);
  const chance = 1 / (1 + Math.exp(-dot(model.give))), typical = Math.exp(dot(model.size));
  return { chance, typical, value: chance * typical * model.smear, push: z.map((v, i) => v * (model.give[i + 1] * (1 - chance) + model.size[i + 1])) };
}

// The model learned from gifts with a median of $15. Local gifts are rescaled to that median, so currency does not
// matter. Short lists lean on a stated assumption: a typical gift of RM50.
export function scaleFor(lastGifts, model, assumed = 50) {
  const n = lastGifts.length, m = n ? Math.log(median(lastGifts)) : 0;
  return Math.exp((n * m + 20 * Math.log(assumed)) / (n + 20)) / model.median_last_gift;
}

export function niceAmount(x) {
  const steps = [5, 10, 15, 20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500, 10000];
  return steps.reduce((a, b) => Math.abs(Math.log(b / x)) < Math.abs(Math.log(a / x)) ? b : a);
}

const SIZE = new Set(["total", "average", "last_amount", "largest", "smallest", "last_vs_average", "recent_total"]);
const TIME = new Set(["months_since_last", "overdue"]);

export function rank(donors, model, asOf) {
  const scale = scaleFor(donors.map(d => d.gifts.at(-1).amount), model);
  return donors.map(d => {
    const f = features(d.gifts, asOf, scale), p = predict(model, f), sum = { size: 0, time: 0, habit: 0 };
    // Past the largest gifts the model learned from, keep the same share of the last gift instead of a flat amount.
    const top = model.grid.last_amount[0].at(-1), far = Math.max(1, f.last_amount / top);
    model.features.forEach((k, i) => { sum[SIZE.has(k) ? "size" : TIME.has(k) ? "time" : "habit"] += p.push[i]; });
    const why = Object.keys(sum).sort((a, b) => sum[b] - sum[a])[0];
    return { ...d, months: f.months_since_last, chance: p.chance, value: p.value * scale * far, typical: p.typical * scale * far, ask: niceAmount(p.typical * scale * far), far: far > 1, why };
  }).sort((a, b) => b.value - a.value);
}

// Range of money raised if these people are messaged, by simulating who gives.
// "response" is how often people answer compared with the American test.
export function range(list, response = 1, draws = 600, seed = 7) {
  let s = seed; const rnd = () => ((s = Math.imul(s, 48271) % 2147483647) & 2147483647) / 2147483647, out = [];
  for (let i = 0; i < draws; i++) { let t = 0; for (const d of list) if (rnd() < d.chance * response) t += d.value / d.chance; out.push(t); }
  out.sort((a, b) => a - b);
  return { mean: list.reduce((a, d) => a + d.value, 0) * response, low: out[Math.floor(draws * .1)], high: out[Math.floor(draws * .9)], none: list.reduce((a, d) => a * (1 - d.chance * response), 1) };
}

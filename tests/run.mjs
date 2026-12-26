import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
import { predict, features, rank, range, niceAmount } from "../docs/model.js";
import { readDonors, parseDate, parseAmount, sampleCsv, tidyName, greeting } from "../docs/donors.js";
const model = JSON.parse(readFileSync(new URL("../docs/model.json", import.meta.url)));
let n = 0; const ok = (name, fn) => { fn(); n++; console.log("ok  " + name); };
const today = new Date(2026, 11, 26);

if (existsSync("data/parity.json")) ok("browser and Python give the same answers on 300 held-out donors", () => {
  let worst = 0;
  for (const r of JSON.parse(readFileSync("data/parity.json"))) { const q = predict(model, r); worst = Math.max(worst, Math.abs(q.chance - r.p), Math.abs(q.typical / r.typical - 1), Math.abs(q.value / r.value - 1)); }
  console.log("    largest difference " + worst.toExponential(1)); assert.ok(worst < 1e-5);
});
ok("features match a hand-worked example", () => {
  const f = features([{ date: new Date(2024, 0, 5), amount: 20 }, { date: new Date(2024, 6, 9), amount: 40 }], new Date(2025, 11, 1));
  assert.deepEqual([f.months_since_last, f.months_since_first, f.gifts, f.total, f.average, f.gap_first_second, f.gifts_recent, f.recent_total], [17, 23, 2, 60, 30, 6, 2, 60]);
  assert.equal(f.gifts_per_year, 2 / 18 * 12);
});
ok("dates are day first, and impossible dates are refused", () => {
  assert.equal(parseDate("03/04/2025").getMonth(), 3); assert.equal(parseDate("2025-04-03").getDate(), 3); assert.equal(parseDate("12 Mac 2025").getMonth(), 2);
  assert.equal(parseDate("31/02/2025"), null); assert.equal(parseDate("hello"), null);
});
ok("amounts", () => { assert.equal(parseAmount("RM 1,250.50"), 1250.5); assert.equal(parseAmount("-40.00"), -40); assert.equal(parseAmount("forty"), null); assert.equal(parseAmount("50.00+"), 50); assert.equal(parseAmount("1,120.00-"), -1120); assert.equal(parseAmount("20.00DR"), -20); assert.equal(parseAmount("20.00 CR"), 20); });
ok("bank statement lines become people", () => {
  const r = readDonors("Tarikh,Butiran,Jumlah\n01/02/2025,DUITNOW QR 88812345 NURUL AISYAH,50.00\n04/06/2025,DUITNOW TRANSFER NURUL AISYAH,30.00\n05/06/2025,TNB BILL,-120.00\n99/99/2025,X Y,10\n01/01/2030,Late Person,10", today);
  assert.equal(r.donors.length, 1); assert.equal(r.donors[0].name, "Nurul Aisyah"); assert.equal(r.donors[0].gifts.length, 2);
  assert.deepEqual([r.problems.outgoing, r.problems.date, r.problems.future], [1, 1, 1]);
});
ok("separate debit and credit columns", () => {
  const r = readDonors("Date,Description,Debit Amount,Credit Amount\n01/02/2025,FPX LIM MEI,,30.00\n02/02/2025,TNB BILL,120.00,", today);
  assert.equal(r.donors.length, 1); assert.equal(r.donors[0].gifts[0].amount, 30); assert.equal(r.problems.outgoing, 1);
});
ok("Malaysian names are greeted properly", () => {
  const g = s => greeting(tidyName(s));
  assert.equal(g("KUMAR A/L RAJ"), "Kumar"); assert.equal(tidyName("KUMAR A/L RAJ"), "Kumar a/l Raj"); assert.equal(g("SITI BINTI ALI"), "Siti"); assert.equal(g("AHMAD FAIZ BIN OMAR"), "Ahmad Faiz"); assert.equal(g("LIM MEI YEE"), "Lim Mei"); assert.equal(g("Albin Sola"), "Albin Sola");
});
ok("a list without a header still works", () => assert.equal(readDonors("01/02/2025;Mei Lin;25\n02/03/2025;Raj;30", today).donors.length, 2));
ok("empty and nonsense files give a clear message", () => { assert.ok(readDonors("", today).error); assert.ok(readDonors("lorem ipsum\ndolor", today).error); });
ok("names that look like code stay plain text", () => assert.ok(!tidyName("<img src=x onerror=alert(1)>").includes("*")));
ok("the sample list ranks cleanly", () => {
  const d = readDonors(sampleCsv(today), today).donors, r = rank(d, model, today);
  assert.ok(d.length > 150); assert.ok(r.every(x => x.chance > 0 && x.chance < .5 && x.ask >= 5 && Number.isFinite(x.value)));
  assert.ok(r[0].value >= r.at(-1).value); const g = range(r.slice(0, 10)); assert.ok(g.low <= g.mean && g.mean <= g.high + 1 && g.none > 0 && g.none < 1);
  console.log(`    ${d.length} donors, top 10 expect RM${g.mean.toFixed(0)}, range RM${g.low.toFixed(0)} to RM${g.high.toFixed(0)}, chance of nothing ${(g.none * 100).toFixed(0)}%`);
});
ok("changing currency does not change the order", () => {
  const d = readDonors(sampleCsv(today), today).donors, x = d.map(p => ({ ...p, gifts: p.gifts.map(g => ({ ...g, amount: g.amount * 3 })) }));
  const a = rank(d, model, today).slice(0, 20).map(p => p.id), b = new Set(rank(x, model, today).slice(0, 20).map(p => p.id));
  const same = a.filter(i => b.has(i)).length; console.log(`    ${same} of the top 20 unchanged when every gift is tripled`); assert.ok(same >= 17);
});
ok("suggested amounts are round", () => { assert.equal(niceAmount(47), 50); assert.equal(niceAmount(1), 5); });
console.log(n + " checks passed");

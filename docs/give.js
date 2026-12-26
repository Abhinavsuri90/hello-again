import { billKey } from "./ids.js";
const $ = s => document.querySelector(s), rm = x => { const c = Math.round(x * 100) / 100; return "RM" + c.toLocaleString("en-MY", { minimumFractionDigits: c % 1 ? 2 : 0, maximumFractionDigits: 2 }); }, short = (s, n) => String(s ?? "").slice(0, n);
const EN = {
  title: (n, p) => `${n}${p} needs a hand`, story: (p, c, r, w) => `${p} is at ${c} for ${r}. ${w} is looking after ${p} and is paying the bill.`, left: (l, o) => `${l} of ${o} still to pay.`, paid: "The bill is fully paid.", paidThanks: p => `Thank you for coming. ${p}'s bill needs no more gifts.`,
  other: "Other", give: a => `Give ${a}`, month: " a month", pretend: " (pretend payment)", enter: "Enter an amount", range: "Enter an amount from RM1 to RM10,000.", most: l => `Only ${l} is left to pay. Please choose that or less.`,
  done: "Thank you. Your pretend gift is recorded.", to: (c, p) => `To ${c} for ${p}`, toPf: "To PetFinder.my", with: "Paid with", demo: " (demo)", repeats: "Repeats", every: "Every month", no: "No", rest: l => `${l} is left to pay. Open the rescuer's page in this browser to see the gift arrive.`, clears: p => `That clears ${p}'s bill.` };
const MS = {
  title: (n, p) => `${n}${p} perlukan bantuan`, story: (p, c, r, w) => `${p} sedang dirawat di ${c} untuk ${r}. ${w} menjaga ${p} dan menanggung bil ini.`, left: (l, o) => `Baki ${l} daripada ${o}.`, paid: "Bil ini telah dijelaskan sepenuhnya.", paidThanks: p => `Terima kasih atas niat baik anda. Bil ${p} tidak memerlukan sumbangan lagi.`,
  other: "Lain-lain", give: a => `Derma ${a}`, month: " sebulan", pretend: " (bayaran olok-olok)", enter: "Masukkan jumlah", range: "Masukkan jumlah antara RM1 hingga RM10,000.", most: l => `Baki bil hanya ${l}. Sila pilih jumlah itu atau kurang.`,
  done: "Terima kasih. Sumbangan olok-olok anda telah direkodkan.", to: (c, p) => `Kepada ${c} untuk ${p}`, toPf: "Kepada PetFinder.my", with: "Dibayar dengan", demo: " (demo)", repeats: "Berulang", every: "Setiap bulan", no: "Tidak", rest: l => `Baki bil ialah ${l}. Buka halaman penyelamat dalam pelayar ini untuk melihat sumbangan diterima.`, clears: p => `Bil ${p} kini telah dijelaskan.`,
  page: { demo: "Demo: ini bayaran olok-olok. Tiada wang sebenar terlibat.", gift: "Sumbangan anda", otherAmount: "Jumlah lain (RM)", monthly: "Beri jumlah ini setiap bulan kepada penyelamat ini. Boleh berhenti pada bila-bila masa.", tip: "Tambah RM2 untuk membantu PetFinder.my.", payWith: "Bayar dengan", card: "Kad", bank: "Perbankan dalam talian", wallet: "E-dompet", live: "Dalam versi sebenar, PetFinder.my akan mengesahkan bil dengan klinik sebelum halaman ini dibuka, dan sumbangan akan masuk ke akaun klinik." } };
let b = null;
try { const raw = atob(location.hash.slice(1).replace(/-/g, "+").replace(/_/g, "/")); b = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0))));
  if (Array.isArray(b)) b = Object.fromEntries(["pet", "owed", "reason", "clinic", "rescuer", "name", "ask", "id", "raised", "lang"].map((k, i) => [k, b[i]])); } catch { /* handled below */ }
const read = () => { try { return JSON.parse(localStorage.getItem("ha_gifts")) || []; } catch { return []; } };
if (!b || !(+b.owed > 0) || !(+b.ask > 0) || !b.pet) { $("#page").innerHTML = '<h1 style="font-size:28px">This link is incomplete</h1><p>Ask the rescuer to send it again, or <a href="./">open the demo</a>.</p>'; } else {
  const T = b.lang === "ms" ? MS : EN; if (T.page) { document.documentElement.lang = "ms"; document.title = "Bantu bayar bil rawatan"; for (const e of document.querySelectorAll("[data-t]")) e.textContent = T.page[e.dataset.t]; }
  const pet = short(b.pet, 30), clinic = short(b.clinic, 50), owed = Math.min(+b.owed, 1e6), TIP = 2;
  // What is left: gifts recorded in this browser, or the total when the link was made if that is higher.
  const left = () => Math.max(0, Math.round((owed - Math.max(+b.raised || 0, read().filter(g => g.bill === billKey(b)).reduce((a, g) => a + g.amount, 0))) * 100) / 100);
  const show = () => { const l = left(); $("#bar").style.width = (owed - l) / owed * 100 + "%"; $("#left").textContent = l ? T.left(rm(l), rm(owed)) : T.paid; return l; };
  $("#title").textContent = T.title(b.name ? short(b.name, 40) + ", " : "", pet); $("#story").textContent = T.story(pet, clinic, short(b.reason, 80), short(b.rescuer, 50));
  if (!show()) { $("#form").hidden = true; $("#done").hidden = false; $("#done").append(Object.assign(document.createElement("p"), { textContent: T.paidThanks(pet) })); }
  const most = Math.min(left(), 1e4), ask = Math.min(Math.max(1, Math.round(+b.ask)), most), round5 = x => Math.max(5, Math.round(x / 5) * 5);
  const opts = [...new Set([round5(ask / 2), ask, round5(ask * 2)].map(v => Math.min(v, most)))];
  $("#amounts").append(...[...opts, "Other"].map(v => { const l = document.createElement("label"), i = Object.assign(document.createElement("input"), { type: "radio", name: "amt", value: v, checked: v === ask }); l.append(i, v === "Other" ? T.other : rm(v)); return l; }));
  const amount = () => { const v = document.querySelector("[name=amt]:checked")?.value; return Math.round((v === "Other" ? +$("#other").value : +v) * 100) / 100; };
  const sync = () => { const o = document.querySelector("[name=amt]:checked")?.value === "Other", a = amount(); $("#other-wrap").hidden = !o; $("#go").textContent = a > 0 ? T.give(rm(a + ($("#tip").checked ? TIP : 0))) + ($("#monthly").checked ? T.month : "") + T.pretend : T.enter; $("#error").hidden = true; };
  $("#form").oninput = sync; sync(); $("#go").disabled = false;
  $("#form").onsubmit = e => {
    e.preventDefault(); const a = amount(), fail = t => { $("#error").textContent = t; $("#error").hidden = false; }; if (!Number.isFinite(a) || a < Math.min(1, left()) || a > 10000) return fail(T.range); if (a > left()) return fail(T.most(rm(left())));
    $("#go").disabled = true; const all = read(); all.push({ id: short(b.id, 12), bill: billKey(b), amount: a, monthly: $("#monthly").checked, tip: $("#tip").checked ? TIP : 0, at: Date.now() }); try { localStorage.setItem("ha_gifts", JSON.stringify(all)); } catch { /* private window */ }
    const l = show(), pay = document.querySelector("[name=pay]:checked").parentElement.textContent.trim(); $("#form").hidden = true; const d = $("#done"); d.hidden = false;
    const h = Object.assign(document.createElement("h2"), { textContent: T.done }), t = document.createElement("table"); for (const [k, v] of [[T.to(clinic, pet), rm(a)], ...($("#tip").checked ? [[T.toPf, rm(TIP)]] : []), [T.with, pay + T.demo], [T.repeats, $("#monthly").checked ? T.every : T.no]]) { const r = t.insertRow(); r.insertCell().textContent = k; r.insertCell().textContent = v; }
    const p = Object.assign(document.createElement("p"), { className: "small", textContent: l ? T.rest(rm(l)) : T.clears(pet) }); p.style.marginTop = "12px"; d.append(h, t, p); h.tabIndex = -1; h.focus();
  };
}

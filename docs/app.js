import { rank, range } from "./model.js";
import { readDonors, sampleCsv, greeting, plainName } from "./donors.js";
import { code, billKey } from "./ids.js";
const $ = s => document.querySelector(s), today = new Date(), REST = 90, DAY = 864e5;
const rm = x => "RM" + Math.round(x).toLocaleString("en-MY"), sen = x => { const c = Math.round(x * 100) / 100; return "RM" + c.toLocaleString("en-MY", { minimumFractionDigits: c % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const count = (n, one, many) => `${n.toLocaleString("en-MY")} ${n === 1 ? one : many}`;
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem("ha_" + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem("ha_" + k, JSON.stringify(v)); } catch { /* private window: keep working without saving */ } } };
const SAMPLE_BILL = { pet: "Coco", owed: 1840, reason: "surgery on a broken leg", reason_ms: "pembedahan kaki patah", clinic: "Klinik Haiwan Contoh", rescuer: "Aina" };

let bill = store.get("bill", SAMPLE_BILL), text = store.get("list", null), sample = text === null, gave = store.get("gifts", []);
// Who was messaged and who said no. Kept when a new list is loaded, as short codes and not names. The sample has its own copy.
const box = () => sample ? "demo_" : "", keep = { sent: {}, no: {}, out: {}, ok: {} }, recall = () => { for (const k in keep) keep[k] = store.get(box() + k, {}); }, save = k => store.set(box() + k, keep[k]);
const keys = p => [...new Set([p.id, p.phone, p.name.toLowerCase(), plainName(p.name)].filter(Boolean))].map(code), found = (k, p) => { for (const c of keys(p)) if (keep[k][c]) return keep[k][c]; }, mark = (k, p, v) => { for (const c of keys(p)) keep[k][c] = v; }, unmark = (k, p) => { for (const c of keys(p)) delete keep[k][c]; };
let response = store.get("response", 0.5), lastSent = [], want = 10;
let model, people = [], groups = { ask: [], thank: [], rest: [], check: [] }, k = 0, tab = "ask", lang = store.get("lang", "en"), open = null;

const monthYear = (d, l = lang) => d.toLocaleDateString(l === "ms" ? "ms-MY" : "en-GB", { month: "long", year: "numeric" });
const firstNames = greeting;
const link = p => { const b = [bill.pet, +bill.owed, lang === "ms" && bill.reason_ms || bill.reason, bill.clinic, bill.rescuer, firstNames(p.name), p.ask, code(p.id), raised(), lang]; return new URL("give.html#" + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(b)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), location.href).href; };

function message(p) {
  const last = p.gifts.at(-1), v = { n: firstNames(p.name), m: monthYear(new Date(last.date)), a: sen(last.amount) };
  return lang === "ms"
    ? `Hai ${v.n}, saya ${bill.rescuer}. Pada ${v.m}, anda menderma ${v.a} untuk haiwan jagaan kami. Terima kasih!\n\n${bill.pet} kini dirawat di ${bill.clinic}${bill.reason_ms ? " untuk " + bill.reason_ms : ""}. Bil sebanyak ${sen(left())} masih belum dibayar. Jika anda sudi membantu sekali lagi, sudikah anda mempertimbangkan ${rm(p.ask)}?\n${link(p)}\n\nJika tidak, tidak mengapa. Beritahu saya jika anda tidak mahu menerima mesej lagi.`
    : `Hi ${v.n}, this is ${bill.rescuer}. In ${v.m} you gave ${v.a} to our rescues. Thank you!\n\n${bill.pet} is at ${bill.clinic} for ${bill.reason}, and ${sen(left())} of the bill is still unpaid. If you can help again, would you consider ${rm(p.ask)}?\n${link(p)}\n\nIf not, that's completely fine. Tell me if you'd rather not get these messages.`;
}
const news = () => { const t = $("#news").value.trim(); return t ? " " + t + (/[.!?]$/.test(t) ? "" : ".") : ""; };
// Someone who has just given is thanked for that gift, not for an old one.
function thanks(p) {
  const n = firstNames(p.name), now = gave.filter(g => g.id === code(p.id) && g.bill === billKey(bill)).reduce((a, g) => a + g.amount, 0), g = p.gifts.at(-1), ms = lang === "ms";
  if (now) return ms ? `Hai ${n}, sumbangan ${sen(now)} anda untuk bil rawatan ${bill.pet} telah diterima. Terima kasih! ${left() ? `Baki bil kini ${sen(left())}.` : "Bil ini telah dijelaskan sepenuhnya."}${news()} Salam daripada ${bill.rescuer}.` : `Hi ${n}, your ${sen(now)} for ${bill.pet}'s vet bill has arrived. Thank you! ${left() ? `The bill is now down to ${sen(left())}.` : "The bill is now fully paid."}${news()} From ${bill.rescuer}.`;
  return ms ? `Hai ${n}, terima kasih atas sumbangan ${sen(g.amount)} pada ${monthYear(new Date(g.date))}. Sumbangan anda amat kami hargai.${news()} Salam daripada ${bill.rescuer}.` : `Hi ${n}, thank you for the ${sen(g.amount)} you gave in ${monthYear(new Date(g.date))}. It means a lot to us.${news()} From ${bill.rescuer}.`;
}
const why = p => { const g = p.gifts, l = g.at(-1), fact = `${g.length} gift${g.length > 1 ? "s" : ""}, last ${sen(l.amount)} in ${monthYear(new Date(l.date), "en")}`; return fact + { size: ". Larger gifts", time: ". Gave more recently", habit: g.length > 3 ? ". Gives often" : "" }[p.why]; };
const raised = () => gave.filter(g => g.bill === billKey(bill)).reduce((a, g) => a + g.amount, 0), left = () => Math.max(0, Math.round((bill.owed - raised()) * 100) / 100);

function load(t, isSample) {
  const r = readDonors(t, today);
  if (r.error) { status(r.error + " Check that it has a date like 14/03/2025, a name and an amount.", true); return false; }
  sample = isSample; recall(); people = r.donors.filter(p => !found("out", p));
  const p = r.problems, skipped = [[p.outgoing, "outgoing payment"], [p.date, "row without a clear date", "rows without a clear date"], [p.amount, "row without an amount", "rows without an amount"], [p.name, "row without a name", "rows without a name"], [p.future, "future date"], [p.other, "row that is not a gift, such as salary or a refund", "rows that are not gifts, such as salary or refunds"]].filter(x => x[0]).map(x => count(x[0], x[1], x[2] || x[1] + "s"));
  status(`${isSample ? "Sample list" : "Your list"}: ${count(people.length, "person", "people")}, ${count(r.used, "gift", "gifts")}.${skipped.length ? " Skipped " + skipped.join(", ") + "." : ""}${r.monthFirst ? " Dates were read as month first." : ""}${p.phone ? ` ${count(p.phone, "phone number is", "phone numbers are")} damaged. Excel does this to long numbers.` : ""}${people.length < 50 ? " This is a short list, so treat the order as a rough guide." : ""}`);
  return true;
}
const status = (t, bad = false) => { $("#status").textContent = t; $("#status").classList.toggle("bad", bad); };

function sort() {
  groups = { ask: [], thank: [], rest: [], check: [] }; const most = Math.max(1, Math.round(left()));
  const given = new Set(gave.map(g => g.id));
  for (const p of rank(people, model, today)) {
    const when = found("sent", p); p.ask = Math.min(p.ask, most);
    if (p.check && !found("ok", p)) { groups.check.push(p); continue; }
    if (found("no", p)) groups.rest.push({ ...p, note: "Asked not to be contacted" });
    else if (given.has(code(p.id))) groups.thank.unshift({ ...p, note: `Gave ${sen(gave.filter(g => g.id === code(p.id)).reduce((a, g) => a + g.amount, 0))} just now` });
    else if (when && today - when < REST * DAY) groups.rest.push({ ...p, note: `Messaged ${new Date(when).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}. Rests until ${new Date(when + REST * DAY).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` });
    else if (p.months < 12) groups.thank.push({ ...p, note: `Gave ${sen(p.gifts.at(-1).amount)} in ${monthYear(new Date(p.gifts.at(-1).date), "en")}` });
    else groups.ask.push(p);
  }
}

function chart(k) {
  const box = $("#chart"), a = groups.ask, W = 460, H = 210, L = 74, B = 34; box.replaceChildren(); if (a.length < 2) return;
  const cum = [0]; a.forEach(p => cum.push(cum.at(-1) + p.value * response)); const N = a.length, top = cum[N], x = i => L + i / N * (W - L - 12), y = v => H - B - v / top * (H - B - 14), mean = top / N;
  const step = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 50000, 100000].find(s => top / s <= 4) || top, ticks = []; for (let t = 0; t <= top; t += step) ticks.push(t);
  const pts = cum.map((v, i) => [i, v]).filter((_, i) => i % Math.ceil(N / 200) === 0 || i === N);
  box.innerHTML = `<div class="tip"></div><svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Expected gifts by number of people messaged">${ticks.map(t => `<line x1="${L}" x2="${W - 12}" y1="${y(t)}" y2="${y(t)}" stroke="#e4e9e2"/><text x="${L - 7}" y="${y(t) + 4}" text-anchor="end">${rm(t)}</text>`).join("")}<line x1="${x(0)}" y1="${y(0)}" x2="${x(N)}" y2="${y(top)}" stroke="#7b8880" stroke-width="2" stroke-dasharray="5 5"/><polyline fill="none" stroke="#0b6e4f" stroke-width="2.5" stroke-linejoin="round" points="${pts.map(([i, v]) => x(i) + "," + y(v)).join(" ")}"/><g id="at"><line y1="14" y2="${H - B}" stroke="#16261f"/><circle r="5" fill="#0b6e4f" stroke="#fff" stroke-width="2"/></g><text x="${L}" y="${H - 10}">0</text><text x="${W - 12}" y="${H - 10}" text-anchor="end">${count(N, "person", "people")} messaged</text></svg>`;
  const at = i => { box.querySelector("#at line").setAttribute("x1", x(i)); box.querySelector("#at line").setAttribute("x2", x(i)); const c = box.querySelector("circle"); c.setAttribute("cx", x(i)); c.setAttribute("cy", y(cum[i])); box.querySelector(".tip").innerHTML = `<b>${count(i, "message", "messages")}:</b> ${rm(cum[i])} expected, ${rm(mean * i)} in random order`; };
  at(k); const svg = box.querySelector("svg");
  svg.onpointermove = e => { const r = svg.getBoundingClientRect(); at(Math.round(Math.min(1, Math.max(0, ((e.clientX - r.left) / r.width * W - L) / (W - L - 12))) * N)); }; svg.onpointerleave = () => at(k);
}

function row(p, i) {
  const d = el("details"), s = el("summary", { className: "person" }, el("span", { className: "n", textContent: i + 1 }), el("b", { textContent: p.name }), el("span", { className: "small fact", textContent: why(p) }), el("span", { className: "ask", textContent: "Ask " + rm(p.ask) }));
  d.append(s); d.open = open === p.id;
  const fill = () => {
    if (d.childElementCount > 1) return;
    const t = el("textarea", { rows: 9, value: message(p) }); t.setAttribute("aria-label", "Message to " + p.name);
    const wa = el("a", { className: "btn main", textContent: "Open in WhatsApp", target: "_blank", rel: "noopener" }); const url = () => { wa.href = `https://wa.me/${p.phone || ""}?text=${encodeURIComponent(t.value)}`; }; url(); t.oninput = url;
    const copy = el("button", { textContent: "Copy" }); copy.onclick = async () => { try { await navigator.clipboard.writeText(t.value); copy.textContent = "Copied"; } catch { t.select(); copy.textContent = "Press Ctrl+C"; } };
    const lg = el("button", { textContent: lang === "ms" ? "Write in English" : "Tulis dalam BM" }); lg.onclick = () => { lang = lang === "ms" ? "en" : "ms"; store.set("lang", lang); open = p.id; draw(); };
    const see = el("a", { className: "btn", textContent: "See the donor's page", href: link(p), target: "_blank", rel: "noopener" });
    const done = el("button", { textContent: "Mark as sent" }); done.onclick = () => { mark("sent", p, Date.now()); save("sent"); draw(); };
    const never = el("button", { className: "link", textContent: "Don't contact again" }); never.onclick = () => { mark("no", p, 1); save("no"); draw(); };
    const out = el("button", { className: "link", textContent: "Not a donor" }); out.onclick = () => { mark("out", p, 1); save("out"); people = people.filter(q => q.id !== p.id); draw(); status(`${p.name} is off the list.`); };
    d.append(el("div", { className: "compose" }, el("p", { className: "small", textContent: `In the US test, about ${Math.max(1, Math.round(p.chance * 100))} in 100 people with a history like this gave. Based on their past gifts, ${rm(p.ask)} is a likely amount.${p.phone ? "" : " Your list has no number for this person, so WhatsApp will ask you to pick the contact."}${p.far ? " Their gifts are larger than any the model learned from, so check the amount." : ""}${p.months > 27 ? " They have been quiet longer than the donors the model learned from, so this is less certain." : ""}` }), t, el("div", { className: "row" }, wa, copy, lg, see, done, never, out)));
  };
  d.ontoggle = () => { if (d.open) fill(); }; if (d.open) fill();
  return el("li", {}, d);
}

function plain(p) {
  const b = tab === "thank" ? el("a", { className: "btn", textContent: "Say thank you", target: "_blank", rel: "noopener", href: `https://wa.me/${p.phone || ""}?text=${encodeURIComponent(thanks(p))}` }) : el("button", { textContent: "Undo" });
  if (tab === "rest") b.onclick = () => { unmark("no", p); unmark("sent", p); save("no"); save("sent"); draw(); };
  return el("li", { className: "plain" }, el("b", { textContent: p.name }), el("span", { className: "small fact", textContent: p.note }), b);
}

function draw() {
  sort(); const a = groups.ask, c = $("#count"), paid = !left(), midnight = new Date().setHours(0, 0, 0, 0), done = people.filter(p => found("sent", p) >= midnight).length;
  k = paid ? 0 : Math.max(0, Math.min(want - done, a.length)); const list = a.slice(0, k); c.max = Math.max(1, a.length + done); c.value = Math.max(1, Math.min(want, a.length + done)); c.disabled = paid || a.length + done < 2;
  const r = range(list, response), pct = Math.min(100, raised() / bill.owed * 100), empty = paid ? `${bill.pet}'s bill is paid, so there is nobody to ask. Enter the next bill above.` : done && a.length ? `You have sent today's ${count(done, "message", "messages")}. Move the slider to message more people today.` : "Nobody to ask today.";
  $("#owe-title").textContent = left() ? `${bill.pet}'s bill: ${sen(left())} still owed` : `${bill.pet}'s bill is paid`; $("#bar").style.width = pct + "%";
  $("#owe-note").textContent = raised() ? `${sen(raised())} of ${sen(bill.owed)} given since you started.` : `Owed to ${bill.clinic} for ${bill.reason}.`;
  $("#count-n").textContent = Math.min(want, a.length + done) + (done ? ` (${done} sent)` : ""); $("#expect").replaceChildren(...(k ? [el("b", { textContent: `About ${rm(r.mean)} expected` }), `${r.high ? `, usually between ${rm(r.low)} and ${rm(r.high)}` : " on average"}. ${r.none > .02 ? `There is a ${Math.round(r.none * 100)}% chance that nobody gives.` : ""}`] : [empty]));
  $("#chart-box").hidden = a.length < 20; $("#few").hidden = !a.length || a.length >= 20; chart(k);
  for (const b of document.querySelectorAll("[data-tab]")) { const t = b.dataset.tab; b.textContent = { ask: `Ask today (${k})`, thank: `Say thank you (${groups.thank.length})`, rest: `Leave alone (${groups.rest.length})` }[t]; b.setAttribute("aria-selected", t === tab); }
  $("#tab-note").textContent = { ask: "These people gave before and have been quiet for a year or more. Open a name to see the message.", thank: "They gave in the past year. Thank them and don't ask again yet.", rest: "Messaged in the last 90 days, or asked not to be contacted." }[tab];
  $("#check").hidden = !groups.check.length; $("#check-list").replaceChildren(...groups.check.slice(0, 20).map(p => {
    const put = (n, t) => { const b = el("button", { textContent: t }); b.setAttribute("aria-label", `${t}: ${p.name}`); b.onclick = () => { mark(n, p, 1); save(n); if (n === "out") people = people.filter(q => q.id !== p.id); draw(); }; return b; };
    return el("li", { className: "plain" }, el("b", { textContent: p.name }), el("span", { className: "small fact", textContent: `${sen(Math.max(...p.gifts.map(g => g.amount)))}, ${p.check}` }), el("span", { className: "row", style: "margin:0" }, put("ok", "A donor"), put("out", "Not a donor")));
  }));
  $("#back").hidden = !sample || store.get("list", null) === null;
  $("#news-wrap").hidden = tab !== "thank" || !groups.thank.length; $("#news-pet").textContent = bill.pet; $("#news").placeholder = `${bill.pet} is eating again`; if (groups.thank.length) $("#news-preview").textContent = `Message to ${groups.thank[0].name}:\n${thanks(groups.thank[0])}`;
  const items = tab === "ask" ? list.slice(0, 200).map(row) : groups[tab].slice(0, 200).map(plain);
  $("#people").replaceChildren(...(items.length ? items : [el("li", { className: "plain", textContent: tab === "ask" ? empty : "Nobody here yet." })])); const all = tab === "ask" ? k : groups[tab].length; if (all > 200) $("#people").append(el("li", { className: "plain", textContent: `Showing the first 200 of ${all.toLocaleString("en-MY")}.${tab === "ask" ? " Download the list to get everyone." : ""}` })); $("#csv").hidden = $("#sent-all").hidden = tab !== "ask" || !k; open = null;
}

const f = $("#bill"); for (const k in SAMPLE_BILL) f.elements[k].value = bill[k] ?? "";
f.oninput = () => { const ok = f.checkValidity(); $("#bill-error").hidden = ok; if (!ok) return; bill = Object.fromEntries(new FormData(f)); bill.owed = Math.max(1, Math.round(+bill.owed * 100) / 100); store.set("bill", bill); draw(); }; f.onsubmit = e => { e.preventDefault(); f.reportValidity(); };
const take = t => { if (load(t, false)) { store.set("list", t); want = 10; draw(); } };
$("#file").onchange = async e => { const x = e.target.files[0]; if (!x) return; if (x.size > 2e7) return status("This file is over 20 MB. Export a shorter date range.", true); if (/\.(xlsx?|pdf)$/i.test(x.name)) return status("Please save it as CSV first.", true); take(await x.text()); e.target.value = ""; };
$("#paste-toggle").onclick = () => { $("#paste").hidden = !$("#paste").hidden; if (!$("#paste").hidden) $("#text").focus(); }; $("#read").onclick = () => take($("#text").value);
const show = n => { ["demo_sent", "demo_no", "demo_out", "demo_ok"].forEach(x => localStorage.removeItem("ha_" + x)); if (sample) { gave = []; localStorage.removeItem("ha_gifts"); } load(sampleCsv(today, n), true); sort(); want = n > 1000 ? Math.round(groups.ask.length / 5) : 10; draw(); };
$("#sample").onclick = () => show(180); $("#sample-big").onclick = () => show(5000); $("#back").onclick = () => { load(store.get("list", ""), false); want = 10; draw(); };
$("#forget").onclick = () => { localStorage.removeItem("ha_list"); sample = true; show(180); status("Your list is deleted from this device. To keep your promise to people who said no, only a short code for each is kept. The sample list is showing."); };
$("#news").oninput = draw; $("#count").oninput = e => { want = +e.target.value; draw(); }; $("#response").value = String(response); $("#response").onchange = e => { response = +e.target.value; store.set("response", response); draw(); };
$("#sent-all").onclick = () => { lastSent = groups.ask.slice(0, k); const t = Date.now(); lastSent.forEach(p => mark("sent", p, t)); save("sent"); draw(); const n = lastSent.length, u = el("button", { className: "link", textContent: "Undo" }); u.onclick = () => { lastSent.forEach(p => unmark("sent", p)); save("sent"); draw(); }; $("#tab-note").replaceChildren(`${count(n, "person", "people")} marked as sent. They rest for 90 days. `, u); };
 for (const b of document.querySelectorAll("[data-tab]")) b.onclick = () => { tab = b.dataset.tab; draw(); };
$("#csv").onclick = () => { const q = s => `"${String(s).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`, t = ["Order,Name,Phone,Suggested RM,Chance,Message", ...groups.ask.slice(0, k).map((p, i) => [i + 1, q(p.name), q(p.phone), p.ask, p.chance.toFixed(3), q(message(p))].join(","))].join("\n"); const a = el("a", { href: URL.createObjectURL(new Blob(["\ufeff" + t], { type: "text/csv" })), download: "hello-again-today.csv" }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e3); };
addEventListener("storage", e => { if (e.key === "ha_gifts") { gave = store.get("gifts", []); draw(); } });
try { model = await (await fetch("model.json")).json(); if (sample || !load(text, false)) { load(sampleCsv(today, 5000), true); sort(); want = Math.round(groups.ask.length / 5); } draw(); } catch (e) { console.error(e); status("The page could not load its model. Refresh to try again.", true); }

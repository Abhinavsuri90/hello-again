import { billKey } from "./ids.js";
const $ = s => document.querySelector(s), rm = x => "RM" + Math.round(x).toLocaleString("en-MY"), short = (s, n) => String(s ?? "").slice(0, n);
let b = null;
try { const raw = atob(location.hash.slice(1).replace(/-/g, "+").replace(/_/g, "/")); b = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0))));
  if (Array.isArray(b)) b = Object.fromEntries(["pet", "owed", "reason", "clinic", "rescuer", "name", "ask", "id"].map((k, i) => [k, b[i]])); } catch { /* handled below */ }
const read = () => { try { return JSON.parse(localStorage.getItem("ha_gifts")) || []; } catch { return []; } };
if (!b || !(+b.owed > 0) || !(+b.ask > 0) || !b.pet) { $("#page").innerHTML = '<h1 style="font-size:28px">This link is incomplete</h1><p>Ask the rescuer to send it again, or <a href="./">open the demo</a>.</p>'; } else {
  const owed = Math.min(+b.owed, 1e6), ask = Math.min(Math.max(1, Math.round(+b.ask)), 1e4), round5 = x => Math.max(5, Math.round(x / 5) * 5), show = () => { const r = read().filter(g => g.bill === billKey(b)).reduce((a, g) => a + g.amount, 0), left = Math.max(0, owed - r); $("#bar").style.width = Math.min(100, r / owed * 100) + "%"; $("#left").textContent = left ? `${rm(left)} of ${rm(owed)} still to pay.` : "The bill is fully paid."; return left; };
  $("#title").textContent = `${b.name ? short(b.name, 40) + ", " : ""}${short(b.pet, 30)} needs a hand`; $("#story").textContent = `${short(b.pet, 30)} is at ${short(b.clinic, 50)} for ${short(b.reason, 80)}. ${short(b.rescuer, 50)} is looking after ${short(b.pet, 30)} and is paying the bill.`; show();
  const opts = [...new Set([round5(ask / 2), ask, round5(ask * 2)])];
  $("#amounts").append(...[...opts, "Other"].map(v => { const l = document.createElement("label"), i = Object.assign(document.createElement("input"), { type: "radio", name: "amt", value: v, checked: v === ask }); l.append(i, v === "Other" ? v : rm(v)); return l; }));
  const amount = () => { const v = document.querySelector("[name=amt]:checked")?.value; return v === "Other" ? +$("#other").value : +v; };
  const sync = () => { const o = document.querySelector("[name=amt]:checked")?.value === "Other", a = amount(); $("#other-wrap").hidden = !o; $("#go").textContent = a >= 1 ? `Give ${rm(a + ($("#tip").checked ? 2 : 0))}${$("#monthly").checked ? " a month" : ""} (pretend payment)` : "Enter an amount"; $("#error").hidden = true; };
  $("#form").oninput = sync; sync(); $("#go").disabled = false;
  $("#form").onsubmit = e => {
    e.preventDefault(); const a = amount(); if (!Number.isFinite(a) || a < 1 || a > 10000) { $("#error").textContent = "Enter an amount from RM1 to RM10,000."; $("#error").hidden = false; return; }
    $("#go").disabled = true; const all = read(); all.push({ id: short(b.id, 12), bill: billKey(b), amount: Math.round(a), monthly: $("#monthly").checked, tip: $("#tip").checked ? 2 : 0, at: Date.now() }); try { localStorage.setItem("ha_gifts", JSON.stringify(all)); } catch { /* private window */ }
    const left = show(), pay = document.querySelector("[name=pay]:checked").value; $("#form").hidden = true; const d = $("#done"); d.hidden = false;
    const h = Object.assign(document.createElement("h2"), { textContent: "Thank you. Your pretend gift is recorded." }), t = document.createElement("table"); for (const [k, v] of [[`To ${short(b.clinic, 50)} for ${short(b.pet, 30)}`, rm(a)], ...($("#tip").checked ? [["To PetFinder.my", "RM2"]] : []), ["Paid with", pay + " (demo)"], ["Repeats", $("#monthly").checked ? "Every month" : "No"]]) { const r = t.insertRow(); r.insertCell().textContent = k; r.insertCell().textContent = v; }
    const p = Object.assign(document.createElement("p"), { className: "small", textContent: left ? `${rm(left)} is left to pay. Open the rescuer's page in this browser to see the gift arrive.` : `That clears ${short(b.pet, 30)}'s bill.` }); p.style.marginTop = "12px"; d.append(h, t, p); h.tabIndex = -1; h.focus();
  };
}

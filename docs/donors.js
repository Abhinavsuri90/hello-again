// Reads a donor list or a bank / e-wallet statement. Nothing leaves the device.
const MONTHS = { jan: 0, feb: 1, mac: 2, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, ogo: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, dis: 11, dec: 11 };

export function parseDate(t) {
  t = String(t).trim(); let m, y, mo, d;
  if ((m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [y, mo, d] = [+m[1], +m[2] - 1, +m[3]];
  else if ((m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/))) [d, mo, y] = [+m[1], +m[2] - 1, +m[3]];
  else if ((m = t.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s,]+(\d{4}|\d{2})\b/))) [d, mo, y] = [+m[1], MONTHS[m[2].toLowerCase()], +m[3]];
  else return null;
  if (y < 100) y += 2000;
  const v = new Date(y, mo, d);
  return v.getFullYear() === y && v.getMonth() === mo && v.getDate() === d ? v : null;
}

export function parseAmount(t) {
  // Some banks put the sign last: 50.00+ or 50.00CR came in, 120.00- or 120.00DR went out.
  let s = String(t ?? "").replace(/rm|myr|\s|,/gi, "");
  const end = s.match(/^(\d+(?:\.\d+)?)(\+|-|cr|dr)$/i); if (end) s = (/^(-|dr)$/i.test(end[2]) ? "-" : "") + end[1];
  return /^[+-]?\d+(\.\d+)?$/.test(s) ? +s : null;
}

export function splitRows(text) {
  const first = text.split(/\r?\n/).find(l => l.trim()) || "", sep = ["\t", ";", ","].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cell.trim()); cell = ""; }
    else if (c === "\n") { row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  row.push(cell.trim()); rows.push(row);
  return rows.filter(r => r.some(Boolean));
}

const HEAD = {
  date: /date|tarikh/i, name: /name|nama|donor|sender|from|description|details|butiran|keterangan|reference/i,
  amount: /credit|money in|amount|jumlah|amaun|gift|rm/i, phone: /phone|mobile|telefon|whatsapp|tel/i,
};
const NOISE = /\b(duitnow|qr|instant|transfer|ibg|fpx|payment|bayaran|pindahan|from|dari|daripada|fund|received|credit|tng|ewallet|e-wallet|mbb|cimb|rhb|ref|no)\b|\d{6,}|[*#:|/_]+/gi;

export const tidyName = s => String(s).replace(/\b([asd])\/([lpo])\b/gi, "$1\u2044$2").replace(NOISE, " ").replace(/\s+/g, " ").trim().toLowerCase().replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase()).replace(/\b([ASD])\u2044([lpo])\b/g, (_, a, b) => `${a.toLowerCase()}/${b}`).slice(0, 60);

// The name to greet someone by: the part before "bin", "binti", "a/l" and so on, at most two words.
export const greeting = n => n.split(/\s(?:bin|binti|bte?|a\/?l|a\/?p|s\/?o|d\/?o)\s/i)[0].split(" ").slice(0, 2).join(" ");

export function readDonors(text, today = new Date()) {
  const rows = splitRows(text), problems = { date: 0, amount: 0, outgoing: 0, name: 0, future: 0 };
  if (!rows.length) return { donors: [], used: 0, problems, error: "The file is empty." };
  const head = rows[0], col = {};
  for (const k in HEAD) { const i = head.findIndex((h, j) => HEAD[k].test(h) && !Object.values(col).includes(j)); if (i >= 0) col[k] = i; }
  // With separate debit and credit columns, only money that came in counts.
  const credit = head.findIndex(h => /credit|kredit|money in|deposit|masuk/i.test(h)), split = credit >= 0 && head.some(h => /debit|money out|withdraw|keluar/i.test(h));
  if (credit >= 0) col.amount = credit;
  let body = rows.slice(1);
  if (["date", "name", "amount"].some(k => !(k in col))) {
    const r = rows.find(x => x.some(parseDate)) || [], d = r.findIndex(parseDate), a = r.findIndex((c, i) => i !== d && parseAmount(c) !== null), n = r.findIndex((c, i) => i !== d && i !== a && /\p{L}{2}/u.test(c));
    if (Math.min(d, a, n) < 0) return { donors: [], used: 0, problems, error: "I could not find a date, a name and an amount in each row." };
    Object.assign(col, { date: d, amount: a, name: n }); body = rows;
  }
  const people = new Map(); let used = 0;
  for (const r of body) {
    const date = parseDate(r[col.date]), amount = parseAmount(r[col.amount]), name = tidyName(r[col.name] || ""), phone = (col.phone >= 0 ? r[col.phone] || "" : "").replace(/\D/g, "");
    if (!date) { problems.date++; continue; }
    if (date > today) { problems.future++; continue; }
    if (amount === null) { problems[split && !r[col.amount] ? "outgoing" : "amount"]++; continue; }
    if (amount <= 0) { problems.outgoing++; continue; }
    if (name.length < 2 && !phone) { problems.name++; continue; }
    const id = phone || name.toLowerCase();
    if (!people.has(id)) people.set(id, { id, name: name || "Friend", phone: phone.replace(/^0/, "60"), gifts: [] });
    people.get(id).gifts.push({ date, amount }); used++;
  }
  for (const p of people.values()) p.gifts.sort((a, b) => a.date - b.date);
  return { donors: [...people.values()], used, problems, error: used ? null : "No gifts could be read from this list." };
}

// Invented donors for the demo. No real person.
export function sampleCsv(today = new Date(), n = 180) {
  const A = ["Nur Aisyah", "Wei Ling", "Priya", "Ahmad Faiz", "Siti Hajar", "Jia Hui", "Kavitha", "Daniel", "Farah", "Mei Yee", "Arjun", "Hafiz", "Chloe", "Zulaikha", "Kok Wai", "Shalini", "Amirul", "Grace", "Izzati", "Raj", "Li Ann", "Syafiq", "Nadia", "Vincent"];
  const B = ["Rahman", "Tan", "Nair", "Ismail", "Lim", "Kumar", "Wong", "Yusof", "Lee", "Hassan", "Chong", "Pillai", "Aziz", "Goh", "Othman"];
  let s = 20261226; const r = () => (s = Math.imul(s, 48271) % 2147483647, (s & 2147483647) / 2147483647), out = ["Date,Name,Amount (RM)"];
  for (let i = 0; i < n; i++) {
    const name = n > 360 ? `Donor ${String(i + 1).padStart(4, "0")}` : `${A[i % A.length]} ${B[(i * 7 + Math.floor(i / A.length)) % B.length]}`, usual = [10, 20, 20, 30, 50, 50, 50, 80, 100, 150, 300][Math.floor(r() * 11)];
    const gifts = 1 + Math.floor(r() ** 2.2 * 11), last = r() < .22 ? Math.floor(r() * 12) : 12 + Math.floor(r() ** 1.4 * 26), gap = 1 + Math.floor(r() * 7);
    for (let g = gifts - 1; g >= 0; g--) {
      const d = new Date(today.getFullYear(), today.getMonth() - last - g * gap, 1 + Math.floor(r() * 27)); if (d > today) continue;
      out.push(`${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()},${name},${Math.max(5, Math.round(usual * [0.5, 1, 1, 1, 1, 2][Math.floor(r() * 6)]))}.00`);
    }
  }
  return out.join("\n");
}

// Reads a donor list or a bank / e-wallet statement. Nothing leaves the device.
const MONTHS = { jan: 0, feb: 1, mac: 2, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6, ogo: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, dis: 11, dec: 11 };

export function parseDate(t, monthFirst = false) {
  t = String(t).trim(); let m, y, mo, d;
  if ((m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [y, mo, d] = [+m[1], +m[2] - 1, +m[3]];
  else if ((m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/))) [d, mo, y] = monthFirst ? [+m[2], +m[1] - 1, +m[3]] : [+m[1], +m[2] - 1, +m[3]];
  else if ((m = t.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[A-Za-z]*[-\s,]+(\d{4}|\d{2})\b/))) [d, mo, y] = [+m[1], MONTHS[m[2].toLowerCase()], +m[3]];
  else return null;
  if (y < 100) y += 2000;
  const v = new Date(y, mo, d);
  return v.getFullYear() === y && v.getMonth() === mo && v.getDate() === d ? v : null;
}

// Month first only if some date can be read no other way, and none can only be day first.
export function isMonthFirst(dates) {
  const parts = dates.map(t => String(t).trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/)).filter(Boolean);
  return parts.some(m => +m[2] > 12 && +m[1] <= 12) && !parts.some(m => +m[1] > 12);
}

// Malaysian mobile numbers in one form. Excel drops the first zero, or turns long numbers into 6.01E+10, which cannot be recovered.
export function parsePhone(t) {
  const s = String(t ?? "").trim(); if (/\de\+?\d/i.test(s)) return "";
  const n = s.replace(/\D/g, ""); if (n.length < 8) return "";
  return n.startsWith("0") ? "6" + n : /^1\d{8,9}$/.test(n) ? "60" + n : n;
}

export function parseAmount(t) {
  // Some banks put the sign last: 50.00+ or 50.00CR came in, 120.00- or 120.00DR went out.
  let s = String(t ?? "").replace(/rm|myr|\s/gi, "");
  s = /^[+-]?(\d{1,3}(\.\d{3})+|\d+),\d{1,2}(\D*)$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  const end = s.match(/^(\d+(?:\.\d+)?)(\+|-|cr|dr)$/i); if (end) s = (/^(-|dr)$/i.test(end[2]) ? "-" : "") + end[1];
  return /^[+-]?\d+(\.\d+)?$/.test(s) ? +s : null;
}

export function splitRows(text) {
  const top = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 15), sep = ["\t", ";", ","].map(c => [c, Math.max(0, ...top.map(l => l.split(c).length))]).sort((a, b) => b[1] - a[1])[0][0];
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

// Column names, best match first.
const HEAD = {
  date: [/date|tarikh/i],
  amount: [/credit|kredit|money in|deposit|masuk/i, /amount|jumlah|amaun|gift|donation|sumbangan|\brm\b|myr/i],
  name: [/name|nama/i, /donor|penderma|sender|payer|\bfrom\b/i, /description|details|butiran|keterangan|particulars/i, /reference|rujukan/i],
  phone: [/phone|mobile|telefon|whatsapp|\btel\b/i],
};
const NOT = { date: /update/i, amount: /date|tarikh|balance|baki|debit|currency|\bid\b/i, name: /\b(id|no|code|number)\b|date|tarikh|amount|jumlah/i, phone: /model/i };
const KIND = /^\s*(dr\s*\/\s*cr|cr\s*\/\s*dr|debit\s*\/\s*credit|credit\s*\/\s*debit|type|jenis|indicator)\s*$/i;

function columns(head) {
  const col = {}, kind = head.findIndex(h => KIND.test(h)); if (kind >= 0) col.kind = kind;
  for (const k in HEAD) for (const re of HEAD[k]) { const i = head.findIndex((h, j) => re.test(h) && !NOT[k].test(h) && !Object.values(col).includes(j)); if (i >= 0) { col[k] = i; if (k === "name") col.free = HEAD.name.indexOf(re) > 1; break; } }
  return col;
}

const NOISE = /\ba\/c\b|\b(duitnow|qr|instant|transfer|trf|ibg|ibft|giro|fpx|payment|bayaran|pindahan|from|fr|dari|daripada|fund|received|inward|credit|tng|ewallet|e-wallet|m2u|mbb|cimb|rhb|ref|no)\b|\d{6,}|[*#:|/_]+/gi;
// Money in that is not a gift. Only used on free-text bank descriptions, never on a column of names.
const NOT_GIFT = /\b(salary|gaji|payroll|cash deposit|refund|reversal|cashback|rebate|interest|dividend|hibah paid|profit paid|loan|epf|kwsp|socso|perkeso|lhdn|pension|pencen|insuran\w*|insurance|takaful|claim|tuntutan|rent|sewa|rental|tenant|payout|settlement|earnings|commission|komisen|bonus|allowance|elaun|withdrawal|pengeluaran|top ?up|own account|(opening|closing) balance|balance [bc]\/?f|brought forward)\b/i;

// A business name or a very large sum on a bank statement may not be a donor. The rescuer decides.
const BUSINESS = /\b(sdn|bhd|berhad|plt|ltd|inc|llp|enterprise|trading|services|resources|solutions|holdings|shopee|lazada|grab|stripe|ipay88|billplz|foodpanda|paypal|tnb|unifi|maxis|celcom|digi|astro)\b/i, LARGE = 1000;

export const tidyName = s => String(s).replace(/\b([asd])\/([lpo])\b/gi, "$1\u2044$2").replace(NOISE, " ").replace(/\s+/g, " ").trim().toLowerCase().replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase()).replace(/\b([ASD])\u2044([lpo])\b/g, (_, a, b) => `${a.toLowerCase()}/${b}`).slice(0, 60);

// "Ahmad bin Ali" and "AHMAD ALI" are treated as the same person when someone has said no.
export const plainName = n => n.toLowerCase().replace(/\s(bin|binti|bte?|a\/?l|a\/?p|s\/?o|d\/?o)\s/gi, " ").replace(/\b(mr|mrs|ms|dr|encik|en|puan|pn|cik|hj|hjh|haji|hajah)\b\.?/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// The name to greet someone by: the part before "bin", "binti", "a/l" and so on, at most two words.
export const greeting = n => n.split(/\s(?:bin|binti|bte?|a\/?l|a\/?p|s\/?o|d\/?o)\s/i)[0].split(" ").slice(0, 2).join(" ");

export function readDonors(text, today = new Date()) {
  const rows = splitRows(text), problems = { date: 0, amount: 0, outgoing: 0, name: 0, future: 0, other: 0, phone: 0 };
  if (!rows.length) return { donors: [], used: 0, problems, error: "The file is empty." };
  // The header may come after a few title lines.
  const at = rows.slice(0, 15).findIndex(r => { const c = columns(r); return "date" in c && "amount" in c && "name" in c && !r.some(x => parseDate(x)); });
  let col, body;
  if (at >= 0) { col = columns(rows[at]); body = rows.slice(at + 1); } else {
    const r = rows.find(x => x.some(c => parseDate(c))) || [], d = r.findIndex(c => parseDate(c)), n = r.findIndex((c, i) => i !== d && /\p{L}{2}/u.test(c)), isPhone = c => /^\+?\d[\d\s-]{7,}$/.test(c) && !!parsePhone(c), money = r.map((c, i) => i !== d && i !== n && !isPhone(c) && parseAmount(c) !== null ? i : -1).filter(i => i >= 0), a = money[0] ?? -1, tel = r.findIndex((c, i) => i !== d && i !== n && isPhone(c));
    if (money.length > 1) return { donors: [], used: 0, problems, error: "Your list has two columns of numbers, so I can't tell the gift from the balance. Add a first line that names the columns, such as: Date,Description,Amount,Balance." };
    if (Math.min(d, a, n) < 0) return { donors: [], used: 0, problems, error: "I could not find a date, a name and an amount in each row." };
    col = { date: d, amount: a, name: n, free: true, ...(tel >= 0 ? { phone: tel } : {}) }; body = rows;
  }
  const split = at >= 0 && /credit|kredit|money in|deposit|masuk/i.test(rows[at][col.amount]) && rows[at].some(h => /debit|money out|withdraw|keluar/i.test(h));
  const monthFirst = isMonthFirst(body.map(r => r[col.date] ?? "")), gifts = [];
  for (const r of body) {
    const date = parseDate(r[col.date] ?? "", monthFirst), amount = parseAmount(r[col.amount]), raw = r[col.name] || "";
    if (!date) { problems.date++; continue; }
    if (date > today) { problems.future++; continue; }
    if (amount === null) { problems[split && !r[col.amount] ? "outgoing" : "amount"]++; continue; }
    if (amount <= 0 || (col.kind >= 0 && /^\s*(d|dr|debit|out|keluar)\b/i.test(r[col.kind] || ""))) { problems.outgoing++; continue; }
    if (col.free && NOT_GIFT.test(raw)) { problems.other++; continue; }
    const name = tidyName(col.free ? raw.replace(/\b(?=[A-Z0-9]*\d)[A-Z0-9]+\b/gi, " ") : raw), cell = col.phone >= 0 ? r[col.phone] || "" : "", phone = parsePhone(cell);
    if (cell.trim() && !phone) problems.phone++;
    if (name.length < 2 && !phone) { problems.name++; continue; }
    gifts.push({ date, amount, name, phone, check: col.free ? (BUSINESS.test(raw) ? "looks like a business" : amount >= LARGE ? "a large sum" : "") : "" });
  }
  // One person can appear with and without a number. Same number, same person; no number, match on the name if only one person has it.
  const people = new Map(), byName = new Map();
  const add = (id, g) => { if (!people.has(id)) people.set(id, { id, name: g.name || "Friend", phone: g.phone, gifts: [] }); const p = people.get(id); p.gifts.push({ date: g.date, amount: g.amount }); p.check ||= g.check; };
  for (const g of gifts) if (g.phone) { add(g.phone, g); const k = g.name.toLowerCase(); byName.set(k, (byName.get(k) || new Set()).add(g.phone)); }
  for (const g of gifts) if (!g.phone) { const k = g.name.toLowerCase(), same = byName.get(k); add(same?.size === 1 ? [...same][0] : k, g); }
  for (const p of people.values()) p.gifts.sort((a, b) => a.date - b.date);
  return { donors: [...people.values()], used: gifts.length, problems, monthFirst, error: gifts.length ? null : "No gifts could be read from this list." };
}

// Invented donors for the demo. No real person. Gift sizes are spread like those in the KDD Cup 1998 data, around RM50.
export function sampleCsv(today = new Date(), n = 180) {
  // [first names, last names] for three communities. Every pair is used once before any repeats.
  const w = t => t.split(","), pairs = w("Wei,Jia,Mei,Kai,Li,Xin,Yi,Zhi,Hui,Jun").flatMap(a => w("Ling,Hui,Yee,Wen,Xuan,Min,Ying,Hao,Qi,En").filter(b => b !== a).map(b => `${a} ${b}`));
  const SETS = [[w("Nur Aisyah,Ahmad Faiz,Siti Hajar,Hafiz,Zulaikha,Amirul,Izzati,Syafiq,Nadia,Farah,Haziq,Aina Sofea,Danish,Balqis,Irfan,Hidayah,Luqman,Maisarah,Nabil,Puteri,Qistina,Rashid,Safiya,Taufiq,Umairah,Wafiq,Yasmin,Zafran,Adibah,Bakri,Dalila,Ezzat,Fatin,Ghazali,Hanis,Iskandar,Jannah,Khairul,Liyana,Mastura,Najwa,Othman"), w("Rahman,Ismail,Yusof,Hassan,Aziz,Othman,Hamid,Karim,Salleh,Ibrahim,Mansor,Zainal,Latif,Razak,Jamal,Halim,Bakar,Sulaiman,Hashim,Musa,Daud,Idris,Kassim,Noor,Saad,Tahir,Wahab,Yaakob,Zakaria,Anuar,Basri,Ghani,Harun,Jaafar,Khalid,Mokhtar,Nasir,Osman,Ramli,Sharif")],
    [pairs, w("Tan,Lim,Wong,Lee,Chong,Goh,Ng,Chan,Teoh,Ong,Yap,Koh,Low,Liew,Cheah,Khoo,Foo,Chin,Ooi,Loh")],
    [w("Priya,Kavitha,Arjun,Shalini,Raj,Devi,Suresh,Anitha,Ganesh,Meena,Vikram,Lakshmi,Prakash,Nisha,Ravi,Thulasi,Mohan,Revathi,Kumaran,Sangeetha,Dinesh,Pavithra,Harish,Malathi,Karthik,Yamuna,Ashok,Gayathri,Naveen,Vani,Rohan,Usha,Siva,Deepa,Anand,Latha,Bala,Rekha,Muthu,Sumathi,Jaya,Vimal"), w("Nair,Pillai,Kumar,Menon,Raman,Subramaniam,Krishnan,Rao,Naidu,Samy,Maniam,Selvam,Nathan,Velu,Gopal,Balan,Chandran,Rajan,Murthy,Sharma,Iyer,Reddy,Perumal,Govindan,Arumugam,Muniandy,Ramasamy,Sivam,Thomas,Joseph,Francis,Xavier,Mathew,George,Dass,Singh,Gill,Kaur,Ponniah,Letchumanan")]];
  const nameOf = i => { const [a, b] = SETS[i % 3], j = Math.floor(i / 3); return `${a[j % a.length]} ${b[(j % a.length + Math.floor(j / a.length)) % b.length]}`; };
  let s = 20261226; const r = () => (s = Math.imul(s, 48271) % 2147483647, (s & 2147483647) / 2147483647), out = ["Date,Name,Amount (RM)"];
  for (let i = 0; i < n; i++) {
    const name = nameOf(i), usual = [15, 20, 30, 30, 35, 40, 50, 50, 50, 50, 50, 60, 60, 70, 70, 75, 80, 85, 100, 150][Math.floor(r() * 20)];
    const gifts = 1 + Math.floor(r() ** 2.2 * 11), last = r() < .22 ? Math.floor(r() * 12) : 12 + Math.floor(r() ** 1.4 * 26), gap = 1 + Math.floor(r() * 7);
    for (let g = gifts - 1; g >= 0; g--) {
      const d = new Date(today.getFullYear(), today.getMonth() - last - g * gap, 1 + Math.floor(r() * 27)); if (d > today) d.setDate(1);
      out.push(`${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()},${name},${Math.max(5, Math.round(usual * [0.6, 1, 1, 1, 1, 1.2][Math.floor(r() * 6)] / 5) * 5)}.00`);
    }
  }
  return out.join("\n");
}

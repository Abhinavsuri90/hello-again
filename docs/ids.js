// Short codes, so gifts and "don't contact" records can be kept without storing anyone's name.
export const code = id => { let h = 5381; for (const c of String(id)) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
// Gifts belong to one bill. Changing the animal or the clinic starts a new bill; changing the amount does not.
export const billKey = b => code(`${b.pet}|${b.clinic}`.toLowerCase().replace(/\s+/g, " ").trim());

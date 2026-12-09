// KUDUBILL's plain data and sums, tested without a browser: money kept in whole cents (or the currency's smallest
// coin), the totals of a bill (discount, tax by rate, prices with or without tax, paid and still to pay), numbering,
// names, a CSV list for the accountant, and everything kept in the browser with a backup file.

export const KINDS = Object.freeze({
  invoice: { word: 'Invoice', prefix: 'INV-', dueWord: 'Due by' },
  receipt: { word: 'Receipt', prefix: 'REC-', dueWord: '' },
  quote: { word: 'Quote', prefix: 'QUO-', dueWord: 'Valid until' }
});

/** How many digits after the point a currency uses (0 for yen, 3 for Bahraini dinar), from the browser's own list. */
export function decimalsOf(currency) {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits; }
  catch { return 2; }
}

/** Rounds half away from zero, after clearing the tiny errors of sums with decimals (0.1 + 0.2). */
export function round(x) {
  const clean = Math.round(x * 1e6) / 1e6;
  return Math.sign(clean) * Math.round(Math.abs(clean));
}

/** A typed number ("12.5", "1,250.00", "", "abc") as a number, or 0. */
export function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v ?? '').replace(/[\s,_']/g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

/** Money for people to read, in the browser's way of writing it: "₹1,250.00", "1.250,00 €". */
export function money(minor, currency, locale) {
  const d = decimalsOf(currency);
  try { return new Intl.NumberFormat(locale || undefined, { style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d }).format(minor / 10 ** d); }
  catch { return (minor / 10 ** d).toFixed(d) + ' ' + currency; }
}

/** Shares `total` over parts in proportion to `weights`, in whole units that add up exactly (the biggest leftovers get the extra unit). */
export function share(total, weights) {
  const sum = weights.reduce((a, b) => a + Math.abs(b), 0);
  if (!sum || !total) return weights.map(() => 0);
  const exact = weights.map(w => total * Math.abs(w) / sum);
  const parts = exact.map(x => Math.sign(x) * Math.floor(Math.abs(x)));
  let left = total - parts.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [Math.abs(x) - Math.floor(Math.abs(x)), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left !== 0 && k < order.length; k++) { const step = Math.sign(left); parts[order[k][1]] += step; left -= step; }
  return parts;
}

/**
 * The sums of a bill, all in the currency's smallest coin. Each line is quantity × price; the discount (an amount or
 * a percent of the lines) is shared over the lines, so tax is worked out on what's really charged. Tax is reckoned per
 * rate on the lines that carry it. With prices that include tax, the tax is the part of the price that is tax.
 */
export function totals(bill) {
  const f = 10 ** decimalsOf(bill.currency || 'USD');
  const items = bill.items || [];
  const lines = items.map(it => round(num(it.qty) * num(it.price) * f));
  const subtotal = lines.reduce((a, b) => a + b, 0);
  const d = bill.discount || {};
  let discount = d.kind === 'percent' ? round(subtotal * Math.min(100, Math.max(0, num(d.value))) / 100) : round(num(d.value) * f);
  if (subtotal >= 0) discount = Math.min(Math.max(0, discount), Math.max(0, subtotal)); else discount = 0;
  const shares = share(discount, lines);
  const byRate = new Map();
  items.forEach((it, i) => {
    const rate = Math.max(0, num(it.tax));
    const after = lines[i] - shares[i];
    byRate.set(rate, (byRate.get(rate) || 0) + after);
  });
  const taxes = [...byRate].filter(([rate]) => rate > 0).sort((a, b) => a[0] - b[0]).map(([rate, base]) => {
    const amount = bill.inclusive ? base - round(base / (1 + rate / 100)) : round(base * rate / 100);
    return { rate, base: bill.inclusive ? base - amount : base, amount };
  });
  const tax = taxes.reduce((a, t) => a + t.amount, 0);
  const total = subtotal - discount + (bill.inclusive ? 0 : tax);
  const paid = bill.kind === 'receipt' && bill.paidInFull !== false ? total : round(num(bill.paid) * f);
  return { lines, subtotal, discount, taxes, tax, total, paid, due: total - paid };
}

/** "INV-0007" from a prefix and a number (at least 4 digits). */
export const numbered = (prefix, n) => `${prefix}${String(Math.max(1, Math.floor(n))).padStart(4, '0')}`;

/** The number at the end of "INV-0041" (41), or null. */
export function numberIn(text) {
  const m = /(\d+)\s*$/.exec(String(text || ''));
  return m ? Number(m[1]) : null;
}

/** "2026-12-09" for a date input, in local time. */
export function isoDay(date) {
  const two = x => String(x).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
export function addDays(iso, days) {
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y) return '';
  return isoDay(new Date(y, m - 1, d + days));
}
/** "9 December 2026" (or the browser's own way), from "2026-12-09". */
export function longDay(iso, locale) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Intl.DateTimeFormat(locale || undefined, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(y, m - 1, d));
}

/** A name that's safe for a file on every system. */
export function safeName(name) {
  return String(name).replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 100) || 'Bill';
}
/** "Invoice INV-0007 Acme Ltd": the name the browser suggests when saving as PDF. */
export const fileTitle = bill => safeName([KINDS[bill.kind]?.word || 'Bill', bill.number, bill.customer?.name].filter(Boolean).join(' '));

/** One CSV field; text that a spreadsheet would run as a formula gets a ' in front. */
export function csvField(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The bills as a CSV list for a spreadsheet or an accountant: one row each. */
export function billsCsv(bills) {
  const head = ['Kind', 'Number', 'Date', 'Due', 'Customer', 'Currency', 'Before tax', 'Tax', 'Total', 'Paid', 'Still to pay', 'Status'];
  const rows = bills.map(b => {
    const t = totals(b), f = 10 ** decimalsOf(b.currency);
    const fix = x => (x / f).toFixed(decimalsOf(b.currency));
    return [KINDS[b.kind]?.word, b.number, b.issued, b.due || '', b.customer?.name || '', b.currency, fix(t.total - t.tax), fix(t.tax), fix(t.total), fix(t.paid), fix(t.due), statusOf(b)];
  });
  return [head, ...rows].map(r => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}

/** "Paid", "Not paid", "Overdue", "Part paid" for invoices; "Paid" for receipts; "" for quotes. */
export function statusOf(bill, today = isoDay(new Date())) {
  if (bill.kind === 'receipt') return 'Paid';
  if (bill.kind !== 'invoice') return '';
  const t = totals(bill);
  if (t.total > 0 && t.due <= 0) return 'Paid';
  if (bill.due && bill.due < today) return 'Overdue';
  return t.paid > 0 ? 'Part paid' : 'Not paid';
}

/** The currency a browser's language usually uses (a guess; the person can change it). */
export function currencyFor(locale) {
  const region = (/[-_]([A-Za-z]{2})\b/.exec(locale || '') || [])[1]?.toUpperCase();
  const map = { IN: 'INR', US: 'USD', GB: 'GBP', AE: 'AED', SA: 'SAR', QA: 'QAR', KW: 'KWD', OM: 'OMR', BH: 'BHD', PK: 'PKR',
    BD: 'BDT', LK: 'LKR', NP: 'NPR', CA: 'CAD', AU: 'AUD', NZ: 'NZD', SG: 'SGD', MY: 'MYR', JP: 'JPY', CN: 'CNY', ZA: 'ZAR',
    NG: 'NGN', KE: 'KES', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', BR: 'BRL', MX: 'MXN' };
  const euro = ['DE', 'FR', 'ES', 'IT', 'NL', 'BE', 'AT', 'IE', 'PT', 'FI', 'GR', 'LU', 'SK', 'SI', 'EE', 'LV', 'LT', 'CY', 'MT', 'HR'];
  return map[region] || (euro.includes(region) ? 'EUR' : 'USD');
}
/** Letter paper in the US and Canada, A4 elsewhere. */
export const paperFor = locale => /[-_](US|CA)\b/i.test(locale || '') ? 'letter' : 'a4';

export const blankItem = () => ({ id: newId('i'), text: '', qty: 1, price: '', tax: '' });
export function newId(start = 'b') { return start + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

const str = (v, max = 4000) => typeof v === 'string' ? v.slice(0, max) : '';
const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
const amount = v => typeof v === 'number' || typeof v === 'string' ? String(v).slice(0, 40) : '';

/** A bill read back (from the browser or a backup file), every field checked. */
export function cleanBill(raw) {
  if (!raw || typeof raw !== 'object' || !KINDS[raw.kind]) return null;
  const c = raw.customer && typeof raw.customer === 'object' ? raw.customer : {};
  const d = raw.discount && typeof raw.discount === 'object' ? raw.discount : {};
  return {
    id: str(raw.id, 60) || newId(), kind: raw.kind, number: str(raw.number, 60), issued: day(raw.issued), due: day(raw.due),
    currency: /^[A-Z]{3}$/.test(raw.currency) ? raw.currency : 'USD',
    customer: { name: str(c.name, 200), address: str(c.address, 1000), email: str(c.email, 200), taxId: str(c.taxId, 100) },
    items: (Array.isArray(raw.items) ? raw.items : []).slice(0, 500).filter(x => x && typeof x === 'object')
      .map(x => ({ id: str(x.id, 60) || newId('i'), text: str(x.text, 2000), qty: amount(x.qty), price: amount(x.price), tax: amount(x.tax) })),
    discount: { kind: d.kind === 'percent' ? 'percent' : 'amount', value: amount(d.value) },
    inclusive: raw.inclusive === true, paid: amount(raw.paid), paidInFull: raw.paidInFull !== false, paidHow: str(raw.paidHow, 200),
    notes: str(raw.notes), from: str(raw.from, 60), changed: Number(raw.changed) || 0
  };
}

export const USUAL_BUSINESS = Object.freeze({
  name: '', address: '', email: '', phone: '', website: '', taxLabel: 'Tax number', taxId: '', payment: '', terms: '', logo: '',
  currency: 'USD', paper: 'a4', colour: '#2b8a3e', tax: '', locale: ''
});

export function cleanBusiness(raw, locale) {
  const b = { ...USUAL_BUSINESS, currency: currencyFor(locale), paper: paperFor(locale) };
  if (!raw || typeof raw !== 'object') return b;
  for (const k of ['name', 'address', 'email', 'phone', 'website', 'taxLabel', 'taxId', 'payment', 'terms', 'locale']) if (typeof raw[k] === 'string') b[k] = raw[k].slice(0, 4000);
  if (typeof raw.logo === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(raw.logo) && raw.logo.length < 1_500_000) b.logo = raw.logo;
  if (/^[A-Z]{3}$/.test(raw.currency)) b.currency = raw.currency;
  if (raw.paper === 'a4' || raw.paper === 'letter') b.paper = raw.paper;
  if (/^#[0-9a-f]{6}$/i.test(raw.colour)) b.colour = raw.colour;
  b.tax = amount(raw.tax);
  if (!b.taxLabel) b.taxLabel = 'Tax number';
  return b;
}

/** Everything KUDUBILL keeps: your details, the bills, the customers and the next numbers. */
export class Books {
  constructor(storage, locale = 'en-US', key = 'kudubill-v1') {
    this.storage = storage; this.key = key; this.locale = locale;
    let raw = null;
    try { raw = JSON.parse(storage?.getItem(key) || 'null'); } catch { raw = null; }
    this.load(raw);
  }
  load(raw) {
    this.business = cleanBusiness(raw?.business, this.locale);
    this.bills = (Array.isArray(raw?.bills) ? raw.bills : []).map(cleanBill).filter(Boolean);
    this.customers = (Array.isArray(raw?.customers) ? raw.customers : []).filter(c => c && typeof c.name === 'string' && c.name.trim())
      .map(c => ({ name: str(c.name, 200), address: str(c.address, 1000), email: str(c.email, 200), taxId: str(c.taxId, 100) }));
    this.next = {};
    for (const k of Object.keys(KINDS)) this.next[k] = Math.max(1, Math.floor(num(raw?.next?.[k])) || 1);
    this.prefix = {};
    for (const k of Object.keys(KINDS)) this.prefix[k] = typeof raw?.prefix?.[k] === 'string' ? raw.prefix[k].slice(0, 20) : KINDS[k].prefix;
  }
  get data() { return { version: 1, business: this.business, bills: this.bills, customers: this.customers, next: this.next, prefix: this.prefix }; }
  /** False when the browser wouldn't keep it (full, or storage turned off). */
  save() {
    if (!this.storage) return false;
    try { this.storage.setItem(this.key, JSON.stringify(this.data)); return true; } catch { return false; }
  }
  stamp() { return Math.max(Date.now(), ...this.bills.map(b => b.changed + 1)); }
  /** Newest first. */
  get sorted() { return [...this.bills].sort((a, b) => b.changed - a.changed); }
  find(id) { return this.bills.find(b => b.id === id); }

  /** A new bill with the next number, today's date and your usual tax. */
  create(kind, today = isoDay(new Date())) {
    const bill = cleanBill({
      id: newId(), kind, number: numbered(this.prefix[kind], this.next[kind]), issued: today,
      due: kind === 'invoice' ? addDays(today, 14) : kind === 'quote' ? addDays(today, 30) : '',
      currency: this.business.currency, items: [{ ...blankItem(), tax: this.business.tax }], paidHow: kind === 'receipt' ? 'Cash' : '',
      notes: this.business.terms, changed: this.stamp()
    });
    this.next[kind]++;
    this.bills.push(bill); this.save();
    return bill;
  }
  /** A copy as a new bill of a kind (a receipt from an invoice, an invoice from a quote, or the same kind again). */
  copy(id, kind, today = isoDay(new Date())) {
    const from = this.find(id);
    if (!from) return null;
    const bill = this.create(kind || from.kind, today);
    Object.assign(bill, {
      customer: { ...from.customer }, items: from.items.map(it => ({ ...it, id: newId('i') })), discount: { ...from.discount },
      inclusive: from.inclusive, currency: from.currency, notes: from.notes, from: kind && kind !== from.kind ? from.number : ''
    });
    if (bill.kind === 'receipt') { bill.paidInFull = true; bill.paidHow = from.kind === 'receipt' ? from.paidHow : 'Bank transfer'; }
    this.save();
    return bill;
  }
  change(id, fields) {
    const b = this.find(id);
    if (!b) return;
    Object.assign(b, fields, { changed: this.stamp() });
    // The number typed in moves the next one on, so numbers aren't given twice.
    const n = numberIn(b.number);
    if (n !== null && b.number.startsWith(this.prefix[b.kind]) && n >= this.next[b.kind]) this.next[b.kind] = n + 1;
    return this.save();
  }
  /** Removes a bill; when it was the last one numbered, its number is given out again. */
  remove(id) {
    const b = this.find(id);
    if (!b) return;
    this.bills = this.bills.filter(x => x.id !== id);
    if (b.number === numbered(this.prefix[b.kind], this.next[b.kind] - 1)) this.next[b.kind]--;
    this.save();
  }
  setBusiness(fields) { this.business = cleanBusiness({ ...this.business, ...fields }, this.locale); this.save(); }
  /** Keeps (or brings up to date) a customer by name, so it can be picked next time. */
  remember(customer) {
    const name = customer?.name?.trim();
    if (!name) return;
    const c = { name, address: customer.address || '', email: customer.email || '', taxId: customer.taxId || '' };
    const at = this.customers.findIndex(x => x.name.toLowerCase() === name.toLowerCase());
    if (at >= 0 && JSON.stringify(this.customers[at]) === JSON.stringify(c)) return;
    if (at >= 0) this.customers[at] = c; else this.customers.push(c);
    this.customers.sort((a, b) => a.name.localeCompare(b.name));
    this.save();
  }
  forget(name) { this.customers = this.customers.filter(c => c.name !== name); this.save(); }
  /** The backup file's words. */
  backup() { return JSON.stringify({ app: 'KUDUBILL', ...this.data }, null, 1); }
  /** Puts back a backup file; throws with plain words when it isn't one. */
  restore(text) {
    let raw;
    try { raw = JSON.parse(text); } catch { throw new Error('That file isn\'t a KUDUBILL backup.'); }
    if (!raw || raw.app !== 'KUDUBILL' || !Array.isArray(raw.bills)) throw new Error('That file isn\'t a KUDUBILL backup.');
    this.load(raw); this.save();
    return this.bills.length;
  }
}

// KUDUBILL's screens: the list of bills, the bill being written, the page as it will be saved, and your details.
// Everything is kept in this browser; nothing is sent anywhere. Saving as PDF goes through the browser's own print
// window, which handles every language and currency sign.
import { KINDS, totals, money, num, longDay, fileTitle, billsCsv, statusOf, blankItem, isoDay, Books, decimalsOf } from './model.js';

export const VERSION = '1.0.0';
const TEST = new URLSearchParams(location.search).has('test');
const $ = id => document.getElementById(id);
const LOCALE = navigator.language || 'en-US';
let store = null;
try { store = window.localStorage; } catch { store = null; }
const books = new Books(store, LOCALE);
let currentId = books.sorted[0]?.id || null;
let show = 'all';
const cur = () => books.find(currentId);
const fmt = (minor, bill) => money(minor, bill.currency, books.business.locale || LOCALE);

function toast(text) {
  const t = $('toast');
  t.textContent = text; t.classList.add('show');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), 3200);
}
function ask(title, text, yes) {
  return new Promise(resolve => {
    const box = $('askBox');
    $('askTitle').textContent = title; $('askText').textContent = text; $('askYes').textContent = yes;
    const done = answer => { box.close(); $('askYes').onclick = $('askNo').onclick = null; resolve(answer); };
    $('askYes').onclick = () => done(true);
    $('askNo').onclick = () => done(false);
    box.oncancel = e => { e.preventDefault(); done(false); };
    box.showModal();
  });
}
function download(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
/** A small element with words in it (never HTML), for building the page. */
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}
const saved = ok => { if (!ok && !saved.warned) { saved.warned = true; toast('This browser isn\'t keeping your bills. Make a backup, or allow this site to keep data.'); } };
const keep = (id, fields) => saved(books.change(id, fields));

// ---- The list ----------------------------------------------------------------------------------------------------

function showList() {
  const words = $('search').value.trim().toLowerCase();
  const fits = b => (show === 'all' || b.kind === show || (show === 'unpaid' && b.kind === 'invoice' && statusOf(b) !== 'Paid'))
    && (!words || `${b.number} ${b.customer.name}`.toLowerCase().includes(words));
  const list = books.sorted.filter(fits);
  $('bills').replaceChildren(...list.map(b => {
    const t = totals(b), status = statusOf(b);
    const row = el('button', 'bill' + (b.id === currentId ? ' current' : ''));
    row.dataset.id = b.id;
    row.append(el('b', '', b.customer.name || '(no name yet)'), el('span', 'sum', fmt(t.total, b)),
      el('span', '', `${KINDS[b.kind].word} ${b.number} · ${longDay(b.issued, LOCALE)}`), el('span', 'status ' + status.replace(' ', ''), status));
    row.addEventListener('click', () => { currentId = b.id; showAll(); setView('edit'); });
    return row;
  }));
  if (!list.length) $('bills').append(el('p', '', books.bills.length ? 'No bills fit.' : 'Your bills will be listed here.'));
  for (const b of document.querySelectorAll('[data-show]')) b.setAttribute('aria-pressed', String(b.dataset.show === show));
}
$('search').addEventListener('input', showList);
for (const b of document.querySelectorAll('[data-show]')) b.addEventListener('click', () => { show = b.dataset.show; showList(); });
for (const b of document.querySelectorAll('[data-new]')) b.addEventListener('click', () => {
  const bill = books.create(b.dataset.new);
  currentId = bill.id; showAll(); setView('edit');
  $('cName').focus();
});

// ---- The bill being written --------------------------------------------------------------------------------------

function currencies() {
  let all = [];
  try { all = Intl.supportedValuesOf('currency'); } catch { all = ['AED', 'AUD', 'CAD', 'CHF', 'CNY', 'EUR', 'GBP', 'INR', 'JPY', 'SAR', 'SGD', 'USD']; }
  let names = null;
  try { names = new Intl.DisplayNames([LOCALE], { type: 'currency' }); } catch { names = null; }
  return all.map(c => [c, names ? `${c} – ${names.of(c)}` : c]);
}
const CURRENCIES = currencies();
function fillCurrencies(select, chosen) {
  if (!select.options.length) select.replaceChildren(...CURRENCIES.map(([c, name]) => new Option(name, c)));
  if (![...select.options].some(o => o.value === chosen)) select.append(new Option(chosen, chosen));
  select.value = chosen;
}

function showForm() {
  const b = cur();
  $('welcome').hidden = !!b; $('form').hidden = !b;
  if (!b) return;
  const kind = KINDS[b.kind];
  $('number').value = b.number; $('issued').value = b.issued; $('due').value = b.due;
  $('dueBox').hidden = !kind.dueWord; $('dueWord').textContent = kind.dueWord;
  fillCurrencies($('currency'), b.currency);
  $('toWord').textContent = b.kind === 'receipt' ? 'Received from' : b.kind === 'quote' ? 'Quote for' : 'Bill to';
  $('cName').value = b.customer.name; $('cEmail').value = b.customer.email; $('cTax').value = b.customer.taxId; $('cAddress').value = b.customer.address;
  $('inclusive').checked = b.inclusive;
  $('discount').value = b.discount.value; $('discountKind').value = b.discount.kind;
  $('paidBox').hidden = b.kind !== 'invoice'; $('paid').value = b.paid;
  $('receiptBox').hidden = b.kind !== 'receipt';
  $('paidHow').value = b.paidHow; $('paidInFull').checked = b.paidInFull; $('receiptPaid').value = b.paid; $('receiptPaidBox').hidden = b.paidInFull;
  $('notes').value = b.notes;
  $('toReceipt').hidden = b.kind !== 'invoice';
  $('toInvoice').hidden = b.kind !== 'quote';
  drawItems(); showSums();
}

function drawItems() {
  const b = cur();
  $('items').replaceChildren(...b.items.map((it, i) => {
    const row = el('div', 'item'); row.dataset.id = it.id;
    const text = el('textarea'); text.value = it.text; text.placeholder = 'What it is (a description)'; text.rows = 1; text.setAttribute('aria-label', 'Description');
    const qty = el('input'); qty.type = 'text'; qty.inputMode = 'decimal'; qty.value = it.qty; qty.setAttribute('aria-label', 'Quantity');
    const price = el('input'); price.type = 'text'; price.inputMode = 'decimal'; price.value = it.price; price.placeholder = '0'; price.setAttribute('aria-label', 'Price');
    const tax = el('input'); tax.type = 'text'; tax.inputMode = 'decimal'; tax.value = it.tax; tax.placeholder = '0'; tax.setAttribute('aria-label', 'Tax %');
    const amount = el('div', 'amount');
    const gone = el('button', 'plain', '✕'); gone.type = 'button'; gone.title = 'Remove this line'; gone.setAttribute('aria-label', 'Remove this line');
    const changed = () => {
      const items = cur().items.map(x => x.id === it.id ? { ...x, text: text.value, qty: qty.value, price: price.value, tax: tax.value } : x);
      keep(b.id, { items }); showSums(); later();
    };
    for (const input of [text, qty, price, tax]) input.addEventListener('input', changed);
    gone.addEventListener('click', () => {
      const items = cur().items.filter(x => x.id !== it.id);
      keep(b.id, { items: items.length ? items : [{ ...blankItem(), tax: books.business.tax }] });
      drawItems(); showSums(); showList();
    });
    row.append(text, qty, price, tax, amount, gone);
    return row;
  }));
}
$('addItem').addEventListener('click', () => {
  const b = cur();
  keep(b.id, { items: [...b.items, { ...blankItem(), tax: books.business.tax }] });
  drawItems(); showSums();
  $('items').lastElementChild.querySelector('textarea').focus();
});

function showSums() {
  const b = cur(), t = totals(b);
  [...$('items').children].forEach((row, i) => { row.querySelector('.amount').textContent = fmt(t.lines[i] || 0, b); });
  const rows = [['Lines', fmt(t.subtotal, b)]];
  if (t.discount) rows.push(['Discount', '−' + fmt(t.discount, b)]);
  for (const x of t.taxes) rows.push([`${b.inclusive ? 'Includes tax' : 'Tax'} ${x.rate}%`, fmt(x.amount, b)]);
  rows.push(['Total', fmt(t.total, b), 'big']);
  if (b.kind === 'invoice' && t.paid) rows.push(['Paid', fmt(t.paid, b)], ['Still to pay', fmt(t.due, b), 'big']);
  if (b.kind === 'receipt' && !b.paidInFull) rows.push(['Paid', fmt(t.paid, b)], ['Still to pay', fmt(t.due, b)]);
  $('sums').replaceChildren(...rows.flatMap(([a, v, c]) => [el('span', c, a), el('span', c, v)]));
  $('markPaid').disabled = t.total <= 0 || t.due <= 0;
  drawSheet();
}

let listTimer = 0;
const later = () => { clearTimeout(listTimer); listTimer = setTimeout(showList, 300); };
const fields = {
  number: v => ({ number: v }), issued: v => ({ issued: v }), due: v => ({ due: v }), notes: v => ({ notes: v }),
  paid: v => ({ paid: v }), receiptPaid: v => ({ paid: v }), paidHow: v => ({ paidHow: v }),
  discount: v => ({ discount: { ...cur().discount, value: v } }),
  cName: v => ({ customer: { ...cur().customer, name: v } }), cEmail: v => ({ customer: { ...cur().customer, email: v } }),
  cTax: v => ({ customer: { ...cur().customer, taxId: v } }), cAddress: v => ({ customer: { ...cur().customer, address: v } })
};
for (const [id, make] of Object.entries(fields)) $(id).addEventListener('input', () => { keep(currentId, make($(id).value)); showSums(); later(); });
$('discountKind').addEventListener('change', () => { keep(currentId, { discount: { ...cur().discount, kind: $('discountKind').value } }); showSums(); later(); });
$('inclusive').addEventListener('change', () => { keep(currentId, { inclusive: $('inclusive').checked }); showSums(); later(); });
$('currency').addEventListener('change', () => { keep(currentId, { currency: $('currency').value }); showSums(); showList(); });
$('paidInFull').addEventListener('change', () => {
  const full = $('paidInFull').checked;
  keep(currentId, { paidInFull: full, paid: full ? '' : cur().paid });
  $('receiptPaidBox').hidden = full; showSums(); later();
});
// Picking a saved customer by name fills in the rest.
$('cName').addEventListener('change', () => {
  const c = books.customers.find(x => x.name === $('cName').value);
  if (!c) return;
  keep(currentId, { customer: { ...c } });
  showForm();
});
// A customer is remembered once their bill has a name and you move on.
$('form').addEventListener('focusout', () => { const b = cur(); if (b?.customer.name.trim()) { books.remember(b.customer); fillCustomers(); } });
function fillCustomers() { $('customerList').replaceChildren(...books.customers.map(c => new Option(c.address ? c.address.split('\n')[0] : '', c.name))); }

$('markPaid').addEventListener('click', () => {
  const b = cur(), t = totals(b), f = 10 ** decimalsOf(b.currency);
  keep(b.id, { paid: (t.total / f).toFixed(decimalsOf(b.currency)) });
  showForm(); showList(); toast(`${b.number} is marked as paid.`);
});
$('toReceipt').addEventListener('click', () => {
  const r = books.copy(currentId, 'receipt', isoDay(new Date()));
  const from = cur();
  if (statusOf(from) !== 'Paid') { const t = totals(from), d = decimalsOf(from.currency); books.change(from.id, { paid: (t.total / 10 ** d).toFixed(d) }); }
  currentId = r.id; showAll(); toast(`Receipt ${r.number} made from ${r.from}, and the invoice marked as paid.`);
});
$('toInvoice').addEventListener('click', () => { const r = books.copy(currentId, 'invoice', isoDay(new Date())); currentId = r.id; showAll(); toast(`Invoice ${r.number} made from ${r.from}.`); });
$('duplicate').addEventListener('click', () => { const r = books.copy(currentId, null, isoDay(new Date())); currentId = r.id; showAll(); toast(`${r.number} is a copy.`); });
$('remove').addEventListener('click', async () => {
  const b = cur();
  if (!await ask(`Delete ${KINDS[b.kind].word.toLowerCase()} ${b.number}?`, 'It will be removed from this browser.', 'Delete')) return;
  books.remove(b.id); currentId = books.sorted[0]?.id || null; showAll(); setView('list');
  toast('Deleted.');
});

// ---- The page --------------------------------------------------------------------------------------------------

function drawSheet() {
  const b = cur(), biz = books.business, sheet = $('sheet');
  $('pageSize').textContent = `@page { size: ${biz.paper === 'letter' ? 'letter' : 'A4'}; margin: 0; }`;
  sheet.className = biz.paper === 'letter' ? 'letter' : '';
  sheet.style.setProperty('--c', biz.colour);
  if (!b) { sheet.replaceChildren(); fitSheet(); return; }
  const t = totals(b), kind = KINDS[b.kind];

  const me = el('div', 'me');
  if (biz.logo) { const img = el('img'); img.src = biz.logo; img.alt = ''; me.append(img); }
  me.append(el('b', '', biz.name || 'Your business name'));
  const contact = [biz.address, [biz.phone, biz.email, biz.website].filter(Boolean).join('  ·  ')].filter(Boolean).join('\n');
  if (contact) me.append(el('div', '', contact));
  if (biz.taxId) me.append(el('div', '', `${biz.taxLabel}: ${biz.taxId}`));

  const title = el('div', 'title');
  title.append(el('h2', '', kind.word));
  const facts = el('table');
  const fact = (a, v) => { if (!v) return; const tr = el('tr'); tr.append(el('td', '', a), el('td', '', v)); facts.append(tr); };
  fact('Number', b.number); fact('Date', longDay(b.issued, LOCALE)); if (kind.dueWord) fact(kind.dueWord, longDay(b.due, LOCALE));
  if (b.from) fact(b.kind === 'receipt' ? 'For invoice' : 'From quote', b.from);
  title.append(facts);
  const top = el('div', 'top'); top.append(me, title);

  const to = el('div', 'to');
  to.append(el('div', 'label', b.kind === 'receipt' ? 'Received from' : b.kind === 'quote' ? 'Quote for' : 'Bill to'), el('b', '', b.customer.name || ' '));
  const theirs = [b.customer.address, b.customer.email, b.customer.taxId ? `Tax number: ${b.customer.taxId}` : ''].filter(Boolean).join('\n');
  if (theirs) to.append(el('div', '', theirs));

  const anyTax = b.items.some(it => num(it.tax) > 0);
  const lines = el('table', 'lines');
  const head = el('tr');
  for (const [w, n] of [['Description'], ['Qty', 1], ['Price', 1], ...(anyTax ? [['Tax', 1]] : []), ['Amount', 1]]) head.append(el('th', n ? 'n' : '', w));
  const thead = el('thead'); thead.append(head);
  const body = el('tbody');
  b.items.forEach((it, i) => {
    if (!it.text.trim() && !num(it.price)) return;
    const tr = el('tr');
    const f = 10 ** decimalsOf(b.currency);
    tr.append(el('td', '', it.text), el('td', 'n', String(num(it.qty))), el('td', 'n', fmt(Math.round(num(it.price) * f), b)));
    if (anyTax) tr.append(el('td', 'n', num(it.tax) ? `${num(it.tax)}%` : '–'));
    tr.append(el('td', 'n', fmt(t.lines[i], b)));
    body.append(tr);
  });
  lines.append(thead, body);

  const sums = el('table', 'sums');
  const sum = (a, v, c) => { const tr = el('tr', c); tr.append(el('td', '', a), el('td', '', v)); sums.append(tr); };
  if (t.discount || t.taxes.length) sum('Lines', fmt(t.subtotal, b));
  if (t.discount) sum(b.discount.kind === 'percent' ? `Discount ${num(b.discount.value)}%` : 'Discount', '−' + fmt(t.discount, b));
  for (const x of t.taxes) sum(b.inclusive ? `Includes tax ${x.rate}% on ${fmt(x.base, b)}` : `Tax ${x.rate}% on ${fmt(x.base, b)}`, fmt(x.amount, b));
  sum('Total', fmt(t.total, b), 'total');
  if (b.kind === 'invoice' && t.paid) { sum('Paid', fmt(t.paid, b)); sum('Still to pay', fmt(t.due, b), 'due'); }
  if (b.kind === 'receipt' && !b.paidInFull) { sum('Paid', fmt(t.paid, b)); sum('Still to pay', fmt(t.due, b), 'due'); }

  const parts = [top, to, lines, sums];
  if (b.kind === 'receipt' || statusOf(b) === 'Paid') {
    parts.push(el('div', 'paid', b.kind === 'receipt' && !b.paidInFull ? 'PART PAID' : 'PAID'));
    if (b.kind === 'receipt' && b.paidHow) parts.push(el('div', 'paidhow', `Paid by ${b.paidHow} on ${longDay(b.issued, LOCALE)}`));
  }
  const extra = el('div', 'extra');
  const block = (label, text) => { if (!text?.trim()) return; const d = el('div'); d.append(el('div', 'label', label), el('div', '', text.trim())); extra.append(d); };
  if (b.kind !== 'receipt') block('How to pay', biz.payment);
  block('Notes', b.notes);
  if (extra.children.length) parts.push(extra);
  parts.push(el('div', 'foot', [biz.name, biz.taxId ? `${biz.taxLabel} ${biz.taxId}` : ''].filter(Boolean).join('  ·  ')));
  sheet.replaceChildren(...parts);
  fitSheet();
}

/** The page is drawn at its real size and made smaller to fit the space beside the form. */
function fitSheet() {
  const box = $('preview'), scaler = $('scaler'), sheet = $('sheet');
  if (!box.offsetWidth) return;
  const k = Math.min(1, (box.clientWidth - 40) / sheet.offsetWidth);
  scaler.style.transform = `scale(${k})`;
  scaler.style.height = sheet.offsetHeight * k + 'px';
}
addEventListener('resize', fitSheet);

$('print').addEventListener('click', () => {
  const b = cur();
  books.remember(b.customer);
  const was = document.title;
  document.title = fileTitle(b); // the name the browser suggests for the PDF
  addEventListener('afterprint', () => { document.title = was; }, { once: true });
  window.print();
  setTimeout(() => { document.title = was; }, 1000);
});

// ---- Your details ------------------------------------------------------------------------------------------------

const BUSINESS = { bName: 'name', bAddress: 'address', bEmail: 'email', bPhone: 'phone', bWebsite: 'website', bTaxLabel: 'taxLabel', bTaxId: 'taxId', bTax: 'tax', bPayment: 'payment', bTerms: 'terms', bCurrency: 'currency', bPaper: 'paper', bColour: 'colour' };
function showDetails() {
  const biz = books.business;
  for (const [id, key] of Object.entries(BUSINESS)) if (id !== 'bCurrency') $(id).value = biz[key];
  fillCurrencies($('bCurrency'), biz.currency);
  $('logoShow').hidden = !biz.logo; $('logoRemove').hidden = !biz.logo;
  if (biz.logo) $('logoShow').src = biz.logo; else $('logoShow').removeAttribute('src');
  $('detailsBox').showModal();
}
for (const [id, key] of Object.entries(BUSINESS)) $(id).addEventListener(id === 'bCurrency' || id === 'bPaper' ? 'change' : 'input', () => {
  books.setBusiness({ [key]: $(id).value }); drawSheet();
});
$('details').addEventListener('click', showDetails);
$('welcomeDetails').addEventListener('click', showDetails);
$('logoFile').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const bm = await createImageBitmap(file);
    const k = Math.min(1, 600 / bm.width, 300 / bm.height);
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k));
    const g = c.getContext('2d'); g.drawImage(bm, 0, 0, c.width, c.height); bm.close?.();
    const px = g.getImageData(0, 0, c.width, c.height).data;
    let seeThrough = false;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { seeThrough = true; break; }
    books.setBusiness({ logo: seeThrough ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9) });
    saved(books.save());
    if (!books.business.logo) { toast('That picture is too big for a logo. Try a smaller one.'); return; }
    $('logoShow').src = books.business.logo; $('logoShow').hidden = false; $('logoRemove').hidden = false;
    drawSheet();
  } catch { toast('That picture can\'t be read. Try a PNG or JPEG.'); }
});
$('logoRemove').addEventListener('click', () => { books.setBusiness({ logo: '' }); $('logoShow').hidden = true; $('logoRemove').hidden = true; drawSheet(); });

// ---- Backup and CSV ----------------------------------------------------------------------------------------------

$('csv').addEventListener('click', () => {
  if (!books.bills.length) { toast('There are no bills to list yet.'); return; }
  download(new Blob(['﻿' + billsCsv(books.sorted)], { type: 'text/csv;charset=utf-8' }), `KUDUBILL bills ${isoDay(new Date())}.csv`);
});
$('backup').addEventListener('click', () => {
  download(new Blob([books.backup()], { type: 'application/json' }), `KUDUBILL backup ${isoDay(new Date())}.json`);
  toast('Backup saved in your downloads.');
});
$('restore').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  if (books.bills.length && !await ask('Put back this backup?', 'Your details and bills in this browser will be replaced by the ones in the backup.', 'Put it back')) return;
  try {
    const n = books.restore(await file.text());
    currentId = books.sorted[0]?.id || null; showAll(); setView('list');
    toast(`${n === 1 ? '1 bill' : n + ' bills'} put back.`);
  } catch (err) { toast(err.message); }
});

// ---- Small screens -----------------------------------------------------------------------------------------------

function setView(view) {
  document.body.dataset.view = view;
  for (const b of document.querySelectorAll('#tabs [data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === view));
  if (view === 'page') requestAnimationFrame(fitSheet);
}
for (const b of document.querySelectorAll('#tabs [data-view]')) b.addEventListener('click', () => setView(b.dataset.view));

for (const d of document.querySelectorAll('dialog [data-close]')) d.addEventListener('click', () => d.closest('dialog').close());
$('detailsBox').addEventListener('close', () => { if (cur()) showSums(); });
$('help').addEventListener('click', () => $('helpBox').showModal());
$('about').addEventListener('click', () => { $('version').textContent = VERSION; $('aboutBox').showModal(); });

function showAll() { showList(); showForm(); drawSheet(); fillCustomers(); }
showAll();
setView(cur() ? 'edit' : 'list');
if (!store) toast('This browser won\'t keep your bills after the page closes. Make a backup before you leave.');
if ('serviceWorker' in navigator && !TEST && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

if (TEST) window.kudubill = {
  books,
  state: () => { const b = cur(); return { current: b ? { ...b, totals: totals(b), status: statusOf(b) } : null, count: books.bills.length, view: document.body.dataset.view }; }
};

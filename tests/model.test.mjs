// The sums and the keeping of KUDUBILL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decimalsOf, round, num, money, share, totals, numbered, numberIn, addDays, longDay, safeName, fileTitle, csvField,
  billsCsv, statusOf, currencyFor, paperFor, cleanBill, cleanBusiness, Books } from '../src/model.js';

const bill = (fields) => cleanBill({ id: 'b1', kind: 'invoice', number: 'INV-0001', issued: '2026-12-01', currency: 'USD', items: [], ...fields });

test('money is kept in the smallest coin of each currency', () => {
  assert.equal(decimalsOf('USD'), 2); assert.equal(decimalsOf('JPY'), 0); assert.equal(decimalsOf('BHD'), 3); assert.equal(decimalsOf('XYZ!'), 2);
  assert.equal(round(0.1 * 3 * 100), 30);
  assert.equal(round(2.5), 3); assert.equal(round(-2.5), -3); assert.equal(round(1.005 * 100), 101);
  assert.equal(num('1,250.50'), 1250.5); assert.equal(num(''), 0); assert.equal(num('abc'), 0); assert.equal(num(Infinity), 0);
  assert.equal(money(125050, 'USD', 'en-US'), '$1,250.50');
  assert.equal(money(125050, 'INR', 'en-IN'), '₹1,250.50');
  assert.equal(money(1250, 'JPY', 'en-US'), '¥1,250');
  assert.match(money(125050, 'EUR', 'de-DE'), /^1\.250,50\s€$/);
});

test('sharing an amount adds up exactly', () => {
  assert.deepEqual(share(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(share(10, [0, 5, 5]), [0, 5, 5]);
  assert.deepEqual(share(0, [1, 2]), [0, 0]);
  for (let i = 0; i < 200; i++) {
    const w = Array.from({ length: 1 + (i % 7) }, (_, k) => (k * 37 + i * 11) % 1000);
    const total = (i * 97) % 5000;
    const parts = share(total, w);
    if (w.some(x => x)) assert.equal(parts.reduce((a, b) => a + b, 0), total);
  }
});

test('a bill with tax added on top, a discount and part paid', () => {
  const t = totals(bill({
    items: [{ text: 'Design', qty: 10, price: '45.50', tax: '18' }, { text: 'Printing', qty: 3, price: '19.99', tax: '5' }, { text: 'Delivery', qty: 1, price: '10', tax: '' }],
    discount: { kind: 'percent', value: 10 }, paid: '100'
  }));
  assert.deepEqual(t.lines, [45500, 5997, 1000]);
  assert.equal(t.subtotal, 52497);
  assert.equal(t.discount, 5250);
  // The discount is shared over the lines (4550, 600, 100), so tax is on what's really charged.
  assert.deepEqual(t.taxes, [{ rate: 5, base: 5397, amount: 270 }, { rate: 18, base: 40950, amount: 7371 }]);
  assert.equal(t.tax, 7641);
  assert.equal(t.total, 52497 - 5250 + 7641);
  assert.equal(t.paid, 10000);
  assert.equal(t.due, t.total - 10000);
});

test('prices that include tax: the tax is the part of the price that is tax', () => {
  const t = totals(bill({ inclusive: true, items: [{ qty: 2, price: '118', tax: '18' }], discount: { kind: 'amount', value: '0' } }));
  assert.equal(t.total, 23600);
  assert.deepEqual(t.taxes, [{ rate: 18, base: 20000, amount: 3600 }]);
  assert.equal(t.total - t.tax, 20000);
});

test('odd input never breaks the sums', () => {
  const t = totals(bill({ items: [{ qty: '', price: 'abc', tax: '-5' }, { qty: 2, price: '5' }], discount: { kind: 'amount', value: '500' } }));
  assert.equal(t.subtotal, 1000);
  assert.equal(t.discount, 1000, 'a discount is never more than the bill');
  assert.equal(t.total, 0);
  assert.equal(totals(bill({ discount: { kind: 'percent', value: 250 }, items: [{ qty: 1, price: 10 }] })).total, 0);
  assert.equal(totals(bill({ items: [] })).total, 0);
  const yen = totals(bill({ currency: 'JPY', items: [{ qty: 3, price: '333.4', tax: '10' }] }));
  assert.equal(yen.subtotal, 1000); assert.equal(yen.tax, 100);
});

test('a receipt is paid in full unless said otherwise', () => {
  const r = totals(bill({ kind: 'receipt', items: [{ qty: 1, price: '50' }] }));
  assert.equal(r.paid, 5000); assert.equal(r.due, 0);
  const part = totals(bill({ kind: 'receipt', paidInFull: false, paid: '20', items: [{ qty: 1, price: '50' }] }));
  assert.equal(part.due, 3000);
});

test('numbers, days and names', () => {
  assert.equal(numbered('INV-', 7), 'INV-0007'); assert.equal(numbered('', 12345), '12345');
  assert.equal(numberIn('INV-0041'), 41); assert.equal(numberIn('INV-'), null);
  assert.equal(addDays('2026-12-25', 14), '2027-01-08'); assert.equal(addDays('', 3), '');
  assert.equal(longDay('2026-12-09', 'en-GB'), '9 December 2026'); assert.equal(longDay('', 'en-GB'), '');
  assert.equal(safeName(' a/b:c? '), 'a b c'); assert.equal(safeName('...'), 'Bill');
  assert.equal(fileTitle(bill({ customer: { name: 'Acme: Ltd' } })), 'Invoice INV-0001 Acme Ltd');
});

test('the CSV list for an accountant, safe from spreadsheet formulas', () => {
  assert.equal(csvField('=SUM(A1)'), "'=SUM(A1)"); assert.equal(csvField('-12.5'), '-12.5'); assert.equal(csvField('a,"b"'), '"a,""b"""');
  const csv = billsCsv([bill({ customer: { name: '@evil' }, items: [{ qty: 1, price: 100, tax: 10 }], due: '2026-12-15' })]);
  const rows = csv.trim().split('\r\n');
  assert.equal(rows[0], 'Kind,Number,Date,Due,Customer,Currency,Before tax,Tax,Total,Paid,Still to pay,Status');
  assert.equal(rows[1], "Invoice,INV-0001,2026-12-01,2026-12-15,'@evil,USD,100.00,10.00,110.00,0.00,110.00,Overdue".replace('Overdue', statusOf(bill({ items: [{ qty: 1, price: 100, tax: 10 }], due: '2026-12-15' }))));
});

test('whether an invoice is paid, part paid or overdue', () => {
  const items = [{ qty: 1, price: 100 }];
  assert.equal(statusOf(bill({ items, due: '2026-12-20' }), '2026-12-10'), 'Not paid');
  assert.equal(statusOf(bill({ items, due: '2026-12-20' }), '2026-12-21'), 'Overdue');
  assert.equal(statusOf(bill({ items, due: '2026-12-20', paid: '40' }), '2026-12-10'), 'Part paid');
  assert.equal(statusOf(bill({ items, due: '2026-12-01', paid: '100' }), '2026-12-10'), 'Paid');
  assert.equal(statusOf(bill({ kind: 'quote', items })), '');
  assert.equal(statusOf(bill({ kind: 'receipt', items })), 'Paid');
});

test('the usual currency and paper for where the browser is set', () => {
  assert.equal(currencyFor('en-IN'), 'INR'); assert.equal(currencyFor('de-DE'), 'EUR'); assert.equal(currencyFor('en-GB'), 'GBP');
  assert.equal(currencyFor('ar-AE'), 'AED'); assert.equal(currencyFor('fr'), 'USD');
  assert.equal(paperFor('en-US'), 'letter'); assert.equal(paperFor('en-IN'), 'a4');
});

test('bills and details read back are checked', () => {
  assert.equal(cleanBill(null), null); assert.equal(cleanBill({ kind: 'nope' }), null);
  const b = cleanBill({ kind: 'quote', issued: 'yesterday', currency: 'usd', items: [null, { text: 5, qty: {} }], discount: 'x', customer: 'y' });
  assert.equal(b.issued, ''); assert.equal(b.currency, 'USD'); assert.equal(b.items.length, 1); assert.equal(b.items[0].text, ''); assert.equal(b.items[0].qty, '');
  assert.deepEqual(b.discount, { kind: 'amount', value: '' }); assert.equal(b.customer.name, '');
  const biz = cleanBusiness({ logo: 'javascript:alert(1)', colour: 'red', paper: 'a3', currency: 'GBP', name: 'Me' }, 'en-IN');
  assert.equal(biz.logo, ''); assert.equal(biz.colour, '#2b8a3e'); assert.equal(biz.paper, 'a4'); assert.equal(biz.currency, 'GBP'); assert.equal(biz.name, 'Me');
  assert.equal(cleanBusiness(null, 'en-IN').currency, 'INR');
});

class Memory { constructor() { this.data = {}; } getItem(k) { return this.data[k] ?? null; } setItem(k, v) { this.data[k] = String(v); } }

test('the books: numbering, copies, customers, a backup put back', () => {
  const store = new Memory();
  const books = new Books(store, 'en-IN');
  assert.equal(books.business.currency, 'INR');
  books.setBusiness({ name: 'Kerala Crafts', tax: '18', terms: 'Thank you!' });
  const a = books.create('invoice', '2026-12-09');
  assert.equal(a.number, 'INV-0001'); assert.equal(a.due, '2026-12-23'); assert.equal(a.items[0].tax, '18'); assert.equal(a.notes, 'Thank you!'); assert.equal(a.currency, 'INR');
  const b = books.create('invoice', '2026-12-09');
  assert.equal(b.number, 'INV-0002');
  books.remove(b.id);
  assert.equal(books.create('invoice').number, 'INV-0002', 'the last number is given out again');
  books.change(a.id, { number: 'INV-0040' });
  assert.equal(books.create('invoice').number, 'INV-0041', 'a number typed in moves the next one on');
  books.change(a.id, { customer: { name: 'Asha', address: 'Kochi', email: '', taxId: '' }, items: [{ id: 'i', text: 'Lamp', qty: 2, price: '500', tax: '18' }] });
  books.remember(books.find(a.id).customer);
  books.remember({ name: 'asha', address: 'Kozhikode' });
  assert.deepEqual(books.customers.map(c => [c.name, c.address]), [['asha', 'Kozhikode']]);
  const r = books.copy(a.id, 'receipt', '2026-12-10');
  assert.equal(r.number, 'REC-0001'); assert.equal(r.from, 'INV-0040'); assert.equal(totals(r).due, 0); assert.equal(r.items[0].text, 'Lamp');
  assert.notEqual(r.items[0].id, books.find(a.id).items[0].id);
  assert.equal(books.copy('nope'), null);
  const again = new Books(store, 'en-US');
  assert.equal(again.bills.length, 4); assert.equal(again.business.name, 'Kerala Crafts'); assert.equal(again.next.invoice, 42);
  assert.equal(again.sorted[0].id, r.id);
  const file = again.backup();
  const other = new Books(new Memory(), 'en-US');
  assert.equal(other.restore(file), 4);
  assert.equal(other.business.name, 'Kerala Crafts');
  assert.throws(() => other.restore('{"bills":[]}'), /isn't a KUDUBILL backup/);
  assert.throws(() => other.restore('nonsense'), /isn't a KUDUBILL backup/);
  assert.equal(other.bills.length, 4, 'a wrong file changes nothing');
});

test('a damaged or full store never stops the app', () => {
  const bad = new Memory(); bad.data['kudubill-v1'] = '{oops';
  assert.equal(new Books(bad).bills.length, 0);
  assert.equal(new Books(undefined).save(), false);
  assert.equal(new Books({ getItem: () => null, setItem: () => { throw new Error('full'); } }).save(), false);
});

// Uses the real app in a browser (Chromium through Playwright): your details with a logo, an invoice with tax and a
// discount, the page as saved (printed to a real PDF), marking it paid, a receipt from it, a quote made into an
// invoice, the CSV list, a backup put back in another browser, and a phone. Fails on any error in the page.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { serve } from '../tools/serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = new URL('../screenshots/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const PORT = 8097, ADDRESS = `http://localhost:${PORT}/?test`;
const server = await serve(PORT);
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [];
const watch = page => {
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
};
const step = async (name, fn) => {
  process.stdout.write(`- ${name} ... `);
  const t = Date.now();
  await fn();
  assert.deepEqual(errors, [], 'no errors in the page');
  console.log(`ok (${((Date.now() - t) / 1000).toFixed(1)} s)`);
};
const shot = async (page, name) => {
  await page.evaluate(() => document.getElementById('toast').classList.remove('show'));
  await page.waitForTimeout(250);
  await page.screenshot({ path: out + name + '.png' });
};
const text = (page, sel) => page.locator(sel).textContent();

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-IN', acceptDownloads: true });
  const page = await context.newPage();
  watch(page);
  const state = () => page.evaluate(() => kudubill.state());
  // The print window can't be shown here; note what the page was called when it was asked for.
  const catchPrint = () => page.evaluate(() => { window.print = () => { window.printedAs = document.title; }; });

  await step('the first screen asks for your details', async () => {
    await page.goto(ADDRESS);
    await page.waitForFunction(() => window.kudubill);
    assert.ok(await page.locator('#welcome').isVisible());
    await shot(page, '1-welcome');
  });

  await step('your details, with a logo, in rupees', async () => {
    await page.click('#welcomeDetails');
    await page.fill('#bName', 'Kerala Crafts');
    await page.fill('#bAddress', '12 Beach Road\nKochi 682001');
    await page.fill('#bEmail', 'hello@example.com');
    await page.fill('#bPhone', '+91 98765 43210');
    await page.fill('#bTaxLabel', 'GSTIN');
    await page.fill('#bTaxId', '32ABCDE1234F1Z5');
    await page.fill('#bTax', '18');
    await page.fill('#bPayment', 'Bank: Federal Bank, account 1234567890\nUPI: crafts@bank');
    await page.fill('#bTerms', 'Thank you for your business!');
    assert.equal(await page.locator('#bCurrency').inputValue(), 'INR', 'the usual currency for the browser');
    const logo = await page.evaluate(async () => {
      const c = new OffscreenCanvas(240, 80), g = c.getContext('2d');
      g.fillStyle = '#2b8a3e'; g.beginPath(); g.arc(40, 40, 34, 0, 7); g.fill();
      g.fillStyle = '#1c2330'; g.font = 'bold 30px sans-serif'; g.fillText('Crafts', 88, 52);
      const b = new Uint8Array(await (await c.convertToBlob()).arrayBuffer());
      let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s);
    });
    await page.setInputFiles('#logoFile', { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(logo, 'base64') });
    await page.waitForFunction(() => !document.getElementById('logoShow').hidden);
    assert.match(await page.evaluate(() => kudubill.books.business.logo), /^data:image\/png;base64,/, 'see-through logos stay PNG');
    await shot(page, '2-details');
    await page.click('#detailsBox [data-close]');
  });

  await step('an invoice with tax, a discount and two lines', async () => {
    await page.click('#list [data-new="invoice"]');
    let s = await state();
    assert.equal(s.current.number, 'INV-0001');
    assert.equal(s.current.items[0].tax, '18', 'your usual tax');
    await page.fill('#cName', 'Asha Menon');
    await page.fill('#cAddress', '4 Temple Street\nThrissur');
    let row = page.locator('.item').nth(0);
    await row.locator('textarea').fill('Brass lamp, hand made');
    await row.locator('input').nth(0).fill('2');
    await row.locator('input').nth(1).fill('1,250');
    await page.click('#addItem');
    row = page.locator('.item').nth(1);
    await row.locator('textarea').fill('Gift wrapping');
    await row.locator('input').nth(1).fill('50');
    await row.locator('input').nth(2).fill('5');
    await page.fill('#discount', '10');
    await page.selectOption('#discountKind', 'percent');
    s = await state();
    // 2 × 1250 + 50 = 2550; 10% off = 255; tax 18% on 2250 = 405, 5% on 45 = 2.25; total 2702.25.
    assert.equal(s.current.totals.subtotal, 255000);
    assert.equal(s.current.totals.discount, 25500);
    assert.equal(s.current.totals.total, 270225);
    assert.equal(s.current.status, 'Not paid');
    const sheet = await text(page, '#sheet');
    for (const words of ['Kerala Crafts', 'GSTIN: 32ABCDE1234F1Z5', 'INV-0001', 'Asha Menon', 'Brass lamp, hand made', '₹2,702.25', 'Tax 18% on ₹2,250.00', '₹405.00', 'Discount 10%', 'How to pay', 'UPI: crafts@bank', 'Thank you for your business!'])
      assert.ok(sheet.includes(words), words);
    assert.match(await text(page, '#sums'), /Total₹2,702\.25/);
    await page.waitForTimeout(400);
    assert.match(await text(page, '.bill.current'), /Asha Menon₹2,702\.25Invoice INV-0001/);
    await shot(page, '3-invoice');
  });

  await step('saved as PDF: the page alone, at A4, named after the bill', async () => {
    await catchPrint();
    await page.click('#print');
    assert.equal(await page.evaluate(() => window.printedAs), 'Invoice INV-0001 Asha Menon');
    await page.waitForTimeout(1100);
    assert.equal(await page.title(), 'KUDUBILL', 'the page name comes back afterwards');
    await page.emulateMedia({ media: 'print' });
    assert.ok(await page.locator('#editor').isHidden() && await page.locator('#list').isHidden() && await page.locator('header').isHidden());
    assert.ok(await page.locator('#sheet').isVisible());
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    await page.emulateMedia({ media: 'screen' });
    const head = pdf.subarray(0, 5).toString();
    assert.equal(head, '%PDF-');
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    assert.equal(pages, 1, 'one page');
    const box = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(pdf.toString('latin1'));
    assert.ok(Math.abs(Number(box[1]) - 595.3) < 2 && Math.abs(Number(box[2]) - 841.9) < 2, `A4: ${box[1]} × ${box[2]}`);
  });

  await step('a customer is remembered and filled in again', async () => {
    await page.click('#list [data-new="quote"]');
    assert.equal((await state()).current.number, 'QUO-0001');
    assert.equal(await page.locator('#customerList option').count(), 1);
    await page.fill('#cName', 'Asha Menon');
    await page.locator('#cName').dispatchEvent('change');
    assert.equal(await page.locator('#cAddress').inputValue(), '4 Temple Street\nThrissur');
    await page.keyboard.press('Escape'); // closes the browser's list of names, as a click elsewhere would
    await page.locator('.item textarea').first().click();
    await page.locator('.item textarea').first().fill('Six brass lamps');
    await page.locator('.item input').nth(1).fill('7000');
    assert.match(await text(page, '#sheet'), /Valid until/);
    await page.click('#toInvoice');
    const s = await state();
    assert.equal(s.current.number, 'INV-0002'); assert.equal(s.current.from, 'QUO-0001');
    assert.match(await text(page, '#sheet'), /From quoteQUO-0001/);
  });

  await step('marked as paid, and a receipt made from an invoice', async () => {
    await page.locator('.bill', { hasText: 'INV-0001' }).click();
    await page.fill('#paid', '1000');
    assert.equal((await state()).current.status, 'Part paid');
    assert.match(await text(page, '#sheet'), /Still to pay₹1,702\.25/);
    await page.click('#markPaid');
    assert.equal((await state()).current.status, 'Paid');
    assert.match(await text(page, '#sheet'), /PAID/);
    await page.click('#toReceipt');
    const s = await state();
    assert.equal(s.current.number, 'REC-0001'); assert.equal(s.current.kind, 'receipt'); assert.equal(s.current.totals.due, 0);
    await page.fill('#paidHow', 'UPI');
    const sheet = await text(page, '#sheet');
    assert.ok(sheet.includes('Received from') && sheet.includes('For invoiceINV-0001') && sheet.includes('Paid by UPI on'));
    assert.ok(!sheet.includes('How to pay'), 'a receipt doesn\'t ask to be paid');
    await shot(page, '4-receipt');
  });

  await step('the list: finding, showing only what isn\'t paid, the CSV for an accountant', async () => {
    await page.click('[data-show="unpaid"]');
    assert.deepEqual(await page.locator('.bill b').allTextContents(), ['Asha Menon']);
    assert.match(await text(page, '#bills'), /INV-0002/);
    await page.click('[data-show="all"]');
    await page.fill('#search', 'quo');
    assert.equal(await page.locator('.bill').count(), 1);
    await page.fill('#search', '');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#csv')]);
    assert.match(download.suggestedFilename(), /^KUDUBILL bills \d{4}-\d\d-\d\d\.csv$/);
    const csv = readFileSync(await download.path(), 'utf8').replace(/^﻿/, '').trim().split('\r\n');
    assert.equal(csv.length, 5);
    const row = csv.find(r => r.startsWith('Invoice,INV-0001,'));
    assert.match(row, /,Asha Menon,INR,2295\.00,407\.25,2702\.25,2702\.25,0\.00,Paid$/);
  });

  await step('a backup put back in another browser', async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#backup')]);
    const file = await download.path();
    const other = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-IN' });
    const p = await other.newPage();
    watch(p);
    await p.goto(ADDRESS);
    await p.waitForFunction(() => window.kudubill);
    await p.setInputFiles('#restore', file);
    await p.waitForFunction(() => kudubill.books.bills.length === 4);
    assert.equal(await p.evaluate(() => kudubill.books.business.name), 'Kerala Crafts');
    assert.equal(await p.locator('.bill').count(), 4);
    await p.setInputFiles('#restore', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"nope":1}') });
    await p.click('#askYes');
    await p.waitForFunction(() => /isn't a KUDUBILL backup/.test(document.getElementById('toast').textContent));
    assert.equal(await p.evaluate(() => kudubill.books.bills.length), 4, 'a wrong file changes nothing');
    await other.close();
  });

  await step('kept after reloading; deleting asks first', async () => {
    await page.reload();
    await page.waitForFunction(() => window.kudubill);
    assert.equal((await state()).count, 4);
    await page.locator('.bill', { hasText: 'QUO-0001' }).click();
    await page.click('#remove');
    await page.click('#askNo');
    assert.equal((await state()).count, 4);
    await page.click('#remove');
    await page.click('#askYes');
    assert.equal((await state()).count, 3);
  });

  await step('dark screens keep the page white', async () => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.locator('.bill', { hasText: 'INV-0001' }).click();
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('sheet')).backgroundColor), 'rgb(255, 255, 255)');
    await shot(page, '5-dark');
    await page.emulateMedia({ colorScheme: 'light' });
  });

  await step('on a phone: bills, editing and the page each on their own', async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'en-US' });
    const p = await phone.newPage();
    watch(p);
    await p.goto(ADDRESS);
    await p.waitForFunction(() => window.kudubill);
    await p.click('#list [data-new="invoice"]');
    assert.equal(await p.evaluate(() => document.body.dataset.view), 'edit');
    await p.fill('#cName', 'Sam Lee');
    await p.locator('.item textarea').first().fill('Website design');
    await p.locator('.item input').nth(1).fill('900');
    assert.equal(await p.evaluate(() => kudubill.books.business.paper), 'letter', 'Letter paper in the US');
    let width = await p.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(width <= 390, `no sideways scrolling (${width})`);
    await p.screenshot({ path: out + '6-phone-edit.png' });
    await p.click('#tabs [data-view="page"]');
    assert.ok(await p.locator('#sheet').isVisible());
    width = await p.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(width <= 390, `the page fits (${width})`);
    assert.match(await p.locator('#sheet').textContent(), /\$900\.00/);
    await p.screenshot({ path: out + '7-phone-page.png' });
    await phone.close();
  });

  await step('About keeps the credit', async () => {
    await page.click('#about');
    assert.match(await text(page, '#aboutBox'), /Made by Azeem, with Claude and ♥/);
    await page.click('#aboutBox [data-close]');
  });
  console.log('All done.');
} finally {
  await browser.close();
  server.close();
}

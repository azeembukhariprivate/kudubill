# KUDUBILL

Make invoices, receipts and quotes in your web browser, with your logo, in any currency, with tax and discounts, and
save them as PDF. Free, and nothing leaves your device.

**[▶ Open KUDUBILL](https://azeembukhariprivate.github.io/kudubill/)**: nothing to download or install, on a computer
or a phone.

![KUDUBILL with a receipt being written and the page beside it](docs/screenshot-1.png)

## What it does

- **Your details once:** name, address, logo, tax number (GSTIN, VAT number…) and how to pay you, on every bill.
- **Invoices, receipts and quotes,** each numbered in turn (INV-0001, REC-0001, QUO-0001).
- **Lines** with quantity, price and tax. Prices with or without tax, a discount (an amount or a percent), the tax for
  each rate shown, what's been paid and what's still to pay.
- **Any currency,** written the way your browser writes it (₹1,250.00, $1,250.00, 1.250,00 €).
- **The page beside the form,** exactly as it will be saved, on A4 or Letter paper, in your colour.
- **Save as PDF or print** through your browser's own print window, so every language and currency sign comes out
  right. The PDF is named after the bill, such as “Invoice INV-0007 Asha Menon.pdf”.
- **Paid?** Mark an invoice as paid, or make a receipt from it. An accepted quote becomes an invoice in one click.
- **Customers remembered** by name, with their address.
- **Find your bills** by name or number, or show only those not paid; overdue invoices stand out.
- **Backup** everything in one file and put it back on another computer, and a **CSV list** for a spreadsheet or your
  accountant.

## Private by design

Everything happens in your browser. Your bills, customers and details are never sent anywhere, and the page loads
nothing from other sites. Once opened, it also works without the internet.

Your bills are kept in this browser only, so make a backup now and then.

To keep it like an app: in Chrome or Edge, click **Install** in the address bar; on a phone, **Add to Home screen**.

## Good to know

KUDUBILL does the sums for you, but it doesn't know your country's tax rules. Check what a bill must show where you
work.

## Build it yourself

KUDUBILL is plain JavaScript with no build step and nothing from other makers. With [Node.js](https://nodejs.org) 22:

```
npm test               # the sums and the files
npm run serve          # http://localhost:8080/
npm install --no-save playwright && npx playwright install chromium
npm run test:browser   # the real app in Chromium; screenshots in screenshots/
```

Part of the [KUDU family](https://azeembukhariprivate.github.io/kudu/) of free, open-source apps by Azeem Bukhari.
Made by Azeem, with Claude and ♥. MIT licence. The names and logos aren't part of the licence: a changed copy needs a name and logo of its own. See [TRADEMARKS.md](TRADEMARKS.md).

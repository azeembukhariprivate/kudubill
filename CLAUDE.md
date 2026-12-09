# KUDUBILL

Invoices, receipts and quotes in the browser, saved as PDF. A free web app; nothing leaves the device.
Part of the KUDU family of free, open-source (MIT) apps by Azeem Bukhari.

## Working with Azeem (the owner)

- **Branches:** work on `main` and push to `main`. Ask before creating any other branch.
- **New features:** first say what you understood, and ask your doubts and suggestions, one question at a time.
  Only start building when Azeem says "build".
- **Look:** keep the app's current look (the KUDU apps' calm style, light and dark following the device, the green
  accent; the bill's page is always paper-white in the person's own colour). No redesigns unless asked.
- **Credit:** About says "Made by Azeem, with Claude and ♥" (the heart in the accent colour). Keep it.
- **Commits:** author `Azeem Bukhari <12558389+azeembukhariprivate@users.noreply.github.com>`. Clear messages that say
  what changed and why. Don't put AI model names or versions in commits, code or docs.
- **Words:** the app's text, README and notes use plain everyday words, not technical jargon.
- **Before pushing:** run the tests locally, and re-read the diff. After pushing, watch the GitHub Actions
  build until it's green; fix failures, never skip or disable a test to get green.

## Rules

- Nothing is sent anywhere and nothing is loaded from other sites (a test checks; the page carries its own
  Content-Security-Policy, the same as `tools/serve.mjs` sends, less `frame-ancestors`).
- Money is reckoned in whole units of the currency's smallest coin (`decimalsOf`), never in floating sums.
- The page is built from text nodes only (`el`), never HTML made from what people type.

## How the app is built

- Plain JavaScript modules in `src/`, no build step, no code from other makers. One page (`index.html`, its styles
  inside it, with print styles that show only `#sheet`; `<style id="pageSize">` sets A4 or Letter).
- `src/model.js`: plain data and sums, tested without a browser: `totals` (lines, the discount `share`d over the lines,
  tax per rate on what's charged, prices with tax included, paid and still to pay; receipts paid in full unless said),
  `money` (Intl), numbering (`numbered`, `numberIn`: a number typed in moves the next on; the last one deleted is given
  out again), `statusOf`, `billsCsv` (formula-safe), `cleanBill`/`cleanBusiness` (every field checked), `Books`
  (localStorage `kudubill-v1`: details, bills, customers, next numbers; `copy` makes receipts from invoices and invoices
  from quotes; `backup`/`restore`).
- `src/main.js`: the list, the form, the page (`drawSheet`, scaled to fit by `fitSheet`), your details (the logo made
  at most 600×300, PNG when see-through, else JPEG), backup and CSV. Saving as PDF is `window.print()` with the page's
  title set to `fileTitle` meanwhile, so the PDF is named after the bill. Small screens show one of Bills / Edit /
  See the page (`body[data-view]`). `?test` adds `window.kudubill`.
- Works offline: `sw.js` lists the files (`node tools/list_files.mjs`). Its `VERSION` must match `package.json` and
  `src/main.js` (a test checks).
- Icons: `docs/logo.svg`, made into `assets/icons` by `node tools/make_icons.mjs`.

```
npm test               # the sums and the files
npm run test:browser   # the real app in Chromium, printed to a real PDF; screenshots in screenshots/
npm run serve          # http://localhost:8080/
```

## Releasing

1. Raise `version` in `package.json`, `VERSION` in `sw.js` and in `src/main.js`.
2. Run `node tools/list_files.mjs` if files were added or removed.
3. Commit and push to `main`. GitHub Actions (`.github/workflows/build.yml`) tests it and puts it online at
   https://azeembukhariprivate.github.io/kudubill/ (GitHub Pages).

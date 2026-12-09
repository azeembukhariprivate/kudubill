// The files: the offline copy lists everything, the version is the same everywhere, nothing is fetched from other
// sites, and the page carries the same safety rules as the test server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { appFiles } from '../tools/list_files.mjs';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('one version everywhere', () => {
  const v = JSON.parse(read('package.json')).version;
  assert.match(read('sw.js'), new RegExp(`const VERSION = '${v}'`));
  assert.match(read('src/main.js'), new RegExp(`export const VERSION = '${v}'`));
});

test('the offline copy lists every file the app needs, and only files that exist', () => {
  const listed = [...read('sw.js').match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.deepEqual(listed, appFiles(), 'run: node tools/list_files.mjs');
  for (const f of listed) if (f !== './') assert.ok(existsSync(new URL('../' + f, import.meta.url)), f);
  for (const f of ['index.html', 'src/main.js', 'src/model.js', 'assets/icons/icon-192.png', 'manifest.webmanifest']) assert.ok(listed.includes(f), f);
});

test("the app's own pages and code fetch nothing from other sites", () => {
  const own = ['index.html', 'sw.js', ...readdirSync(new URL('../src/', import.meta.url)).map(f => 'src/' + f)];
  for (const f of own) {
    const text = read(f).replace(/<a href="https?:[^"]*"/g, '');
    assert.ok(!/(src|href)\s*=\s*["']https?:/i.test(text), `${f}: nothing loaded from another site`);
    assert.ok(!/fetch\(\s*["'`]https?:/.test(text) && !/XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(text), `${f}: nothing sent anywhere`);
  }
});

test("the page carries the safety rules the test server sends (all but the one a page can't set itself)", async () => {
  const { RULES } = await import('../tools/serve.mjs');
  const meta = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(read('index.html'))[1];
  assert.equal(meta, RULES.replace("; frame-ancestors 'none'", ''));
  assert.match(RULES, /connect-src 'self';/, 'nothing reached on other sites');
});

test('the credit and the licence are there', () => {
  assert.match(read('index.html'), /Made by Azeem, with Claude and <span class="heart"/);
  assert.match(read('LICENSE'), /MIT License/);
});

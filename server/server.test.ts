import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { cleanName, files, scores } from './server.mts';

async function serve(handler: RequestListener, use: (url: string) => Promise<void>): Promise<void> {
  const server = createServer(handler).listen(0, '127.0.0.1');
  await new Promise((ready) => server.once('listening', ready));
  try { await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); } finally { server.closeAllConnections(); server.close(); }
}
const folder = () => mkdtempSync(join(tmpdir(), 'nave-'));
const player = (n: number, more = {}) => ({ id: String(n).padStart(32, '0'), name: `P${n}`, stage: 0, seconds: 0, deaths: 0, ...more });

test('the leaderboard ranks, renames, keeps and never gives ids away', async () => {
  const file = join(folder(), 'scores.json');
  const post = (url: string, body: unknown, type = 'application/json') => fetch(url, { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body) });
  await serve(scores(file), async (url) => {
    assert.deepEqual(await (await fetch(url)).json(), []);
    await post(url, player(1, { stage: 3, seconds: 500 }));
    await post(url, player(2, { stage: 7, seconds: 1500, deaths: 4 }));
    await post(url, player(3, { stage: 7, seconds: 1200 }));
    const rows = await (await post(url, player(1, { stage: 3, seconds: 500, name: ' New \u202e name ' }))).json();
    assert.deepEqual(rows.map((r: { name: string; you: boolean }) => [r.name, r.you]), [['P3', false], ['P2', false], ['New name', true]]);
    assert.ok(!JSON.stringify(rows).includes(player(1).id));
    for (const bad of [{ id: 'x' }, { name: '' }, { name: '\u200b' }, { name: 5 }, { stage: 8 }, { stage: 1.5 }, { seconds: -1 }, { deaths: null }]) assert.equal((await post(url, player(4, bad))).status, 400);
    assert.equal((await post(url, player(4), 'text/plain')).status, 405);
    await assert.rejects(post(url, player(4, { name: 'x'.repeat(5000) })));
  });
  await serve(scores(file), async (url) => assert.equal((await (await fetch(url)).json()).length, 3)); // after a restart
  writeFileSync(file, '{');
  await serve(scores(file), async (url) => assert.deepEqual(await (await fetch(url)).json(), []));
  assert.equal([...cleanName('e' + '\u0301'.repeat(30))].length, 3);
});

test('only the game is served', async () => {
  const root = folder();
  mkdirSync(join(root, 'assets'));
  for (const f of ['index.html', 'assets/a.js', 'server.mts', 'scores.json', 'secret.js']) writeFileSync(join(root, f), f);
  await serve(files(root), async (url) => {
    const page = await fetch(url);
    assert.equal(await page.text(), 'index.html');
    assert.equal((await fetch(url, { headers: { 'If-None-Match': page.headers.get('etag')! } })).status, 304);
    assert.equal(await (await fetch(`${url}/assets/a.js?1`)).text(), 'assets/a.js');
    for (const path of ['/server.mts', '/scores.json', '/secret.js', '/assets/..%2fsecret.js', '/assets/..%5csecret.js', '/assets/', '/%', '/assets/none.js']) assert.equal((await fetch(url + path)).status, 404, path);
  });
  assert.equal(readFileSync(join(root, 'index.html'), 'utf8'), 'index.html');
});

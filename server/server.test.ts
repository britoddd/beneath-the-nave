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
    for (const bad of [{ id: 'x' }, { name: '' }, { name: '\u200b' }, { name: 5 }, { stage: 8 }, { stage: 1.5 }, { seconds: -1 }, { deaths: null }, { stage: 2, seconds: 9, at: [9] }, { stage: 2, seconds: 9, at: [5, 4] }, { stage: 2, seconds: 9, at: [5, 10] }, { stage: 1, seconds: 9, at: 'x' }, { device: 'toaster' }, { hardcore: 'yes' }]) assert.equal((await post(url, player(4, bad))).status, 400);
    assert.equal((await post(url, player(4), 'text/plain')).status, 405);
    await assert.rejects(post(url, player(4, { name: 'x'.repeat(5000) })));
  });
  await serve(scores(file), async (url) => assert.equal((await (await fetch(url)).json()).length, 3)); // after a restart
  writeFileSync(file, '{');
  await serve(scores(file), async (url) => assert.deepEqual(await (await fetch(url)).json(), []));
  assert.equal([...cleanName('e' + '\u0301'.repeat(30))].length, 3);
});

test('programs are ranked apart from people', async () => {
  const file = join(folder(), 'scores.json');
  writeFileSync(file, JSON.stringify([...Array.from({ length: 150 }, (_, i) => player(i, { stage: 7, seconds: i, device: 'AI' })), player(200, { stage: 7, seconds: 900, device: 'PC' }), player(201, { stage: 2, seconds: 50 })]));
  await serve(scores(file), async (url) => {
    const rows: { name: string; rank: number; device?: string }[] = await (await fetch(url)).json();
    assert.deepEqual(rows.filter((r) => r.device !== 'AI').map((r) => [r.name, r.rank]), [['P200', 1], ['P201', 2]]);
    assert.equal(rows.filter((r) => r.device === 'AI').at(-1)!.rank, 100);
  });
});

test('a run keeps its section times and the day it was made', async () => {
  const file = join(folder(), 'scores.json');
  writeFileSync(file, JSON.stringify([player(1, { stage: 1, seconds: 50 })])); // from before either was kept
  const post = async (url: string, body: unknown) => (await (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()).find((r: { you: boolean }) => r.you);
  await serve(scores(file), async (url) => {
    assert.equal((await post(url, player(1, { stage: 1, seconds: 50 }))).when, undefined);
    const made = await post(url, player(1, { stage: 2, seconds: 90, at: [40, 90], when: 5, device: 'mobile', hardcore: true }));
    assert.deepEqual([made.at, made.device, made.hardcore], [[40, 90], 'mobile', true]);
    assert.ok(Math.abs(made.when - Date.now()) < 5000);
    await new Promise((r) => setTimeout(r, 5));
    assert.equal((await post(url, player(1, { stage: 2, seconds: 90, at: [40, 90], name: 'Other' }))).when, made.when);
    assert.ok((await post(url, player(1, { stage: 2, seconds: 80, at: [40, 80] }))).when > made.when);
  });
});

test('no two players have the same name', async () => {
  const file = join(folder(), 'scores.json');
  writeFileSync(file, JSON.stringify([1, 2, 3].map((n) => player(n, { name: 'Ann' })))); // from when they could
  const post = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const names = async (url: string) => (await (await fetch(url)).json()).map((r: { name: string }) => r.name);
  await serve(scores(file), async (url) => {
    assert.deepEqual(await names(url), ['Ann', 'Ann 2', 'Ann 3']);
    for (const same of ['Ann', 'ANN', 'a nn', '\uff21nn', 'ann2']) assert.equal((await post(url, player(4, { name: same }))).status, 409, same);
    assert.equal((await post(url, player(2, { name: 'Ann' }))).status, 409);
    assert.equal((await post(url, player(1, { name: 'ANN' }))).status, 200); // one's own
    assert.equal((await post(url, player(1, { name: 'Bea' }))).status, 200);
    assert.equal((await post(url, player(4, { name: 'Ann' }))).status, 200); // given up, so free again
    assert.deepEqual(await names(url), ['Bea', 'Ann 2', 'Ann 3', 'Ann']);
  });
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

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asTime, beats } from './leaderboard.ts';

test('further beats faster, and faster beats slower', () => {
  const run = (stage: number, seconds: number) => ({ stage, seconds, deaths: 0 });
  assert.ok(beats(run(4, 900), run(3, 100)) && beats(run(3, 90), run(3, 100)));
  assert.ok(!beats(run(3, 100), run(3, 100)) && !beats(run(2, 1), run(3, 100)));
  assert.deepEqual([0, 65, 3599, 3661].map(asTime), ['0:00', '1:05', '59:59', '1:01:01']);
});

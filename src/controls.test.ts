import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTIONS, actionOf, keyName, keyed, parseKeys, rebind, usual } from './controls.ts';

test('a key can be moved, and nothing is ever left without one', () => {
  const all = usual();
  assert.equal(rebind('KeyE', 'KeyG', all), undefined);
  assert.equal(actionOf('KeyG', all), 'KeyE');
  assert.equal(actionOf('KeyE', all), undefined, 'the old key does nothing');
  assert.equal(rebind('KeyE', 'KeyF', all), 'KeyF', 'shove had it');
  assert.equal(actionOf('KeyG', all), 'KeyF', 'and gets the old one');
  assert.equal(actionOf('KeyC', all), 'KeyC');
  rebind('KeyR', 'KeyC', all);
  assert.equal(actionOf('KeyC', all), 'KeyR');
  assert.equal(new Set(all.values()).size, Object.keys(ACTIONS).length);
  assert.deepEqual(parseKeys(JSON.stringify(Object.fromEntries(all))), all, 'and is remembered');
});

test('stored keys that make no sense are dropped', () => {
  for (const text of [null, '', '{', 'null', '[1]', '{"KeyE":5}', '{"KeyE":"KeyF"}', '{"fly":"KeyG"}', '{"KeyE":"Escape"}']) assert.deepEqual(parseKeys(text), usual(), String(text));
});

test('hints name the keys of the player', () => {
  const all = usual(), hint = 'WASD: walk. E: use what you are looking at', axe = 'Hold the left mouse until it is drawn back. Right mouse just before a blow lands: parry';
  assert.equal(keyed(hint, all), hint);
  assert.equal(keyed(axe, all), axe);
  rebind('KeyE', 'Mouse4', all); rebind('KeyW', 'ArrowUp', all); rebind('KeyA', 'ArrowLeft', all); rebind('KeyS', 'ArrowDown', all); rebind('KeyD', 'ArrowRight', all); rebind('left', 'KeyJ', all);
  assert.equal(keyed(hint, all), '↑←↓→: walk. Mouse 4: use what you are looking at');
  assert.equal(keyed(axe, all), 'Hold J until it is drawn back. Right mouse just before a blow lands: parry');
  assert.equal(keyed('2 things still lie in the Cells. E again: leave them', all), '2 things still lie in the Cells. Mouse 4 again: leave them');
  assert.deepEqual(['KeyG', 'Digit7', 'BracketLeft', 'Numpad4', 'F6', 'ShiftRight', 'CapsLock'].map(keyName), ['G', '7', 'Bracket left', 'Numpad 4', 'F6', 'Shift right', 'Caps lock']);
});

// Thumbs in place of a mouse and keyboard: the left one walks, the right one looks and presses the buttons.
import { keys, lift, mouse, press, pressed, stick } from './input.ts';
import type { Player } from './player.ts';

const LOOK = 3; // how much farther a thumb turns the view than a mouse moved as far
const REACH = 50; // pixels from the middle of the stick to its edge

export const touching = (): boolean => document.body.classList.contains('touch');

const WORDS: [RegExp, string][] = [
  [/^WASD: walk\. E: use what you are looking at/, 'Left thumb: walk. Right thumb: look around'],
  [/^E: put it back/, 'Tap to put it back'], [/^E: try/, 'Tap to try'], [/^E: /, ''], [/E again/, 'Use again'],
  [/Hold the left mouse/, 'Hold Attack'], [/Left mouse/, 'Attack'],
  [/Right mouse: aim\. R: reload/, 'Tap Aim to raise the gun and again to lower it'], [/Right mouse/, 'Block'],
  [/Ctrl: crouch/, 'Crouch to stay quiet'], [/^L: put the lantern/, 'Tap the lantern to put it'], [/^Q: use a bandage/, 'Tap the bandage to use it'],
];
/** The same words for thumbs. */
export const reworded = (text: string): string => WORDS.reduce((t, [key, thumb]) => t.replace(key, thumb), text);

const layer = () => document.getElementById('touch')!;
let weapon = '';

/** @param skips whether a tap anywhere goes on, as with a note or after dying */
export function listenTouch(active: () => boolean, skips: () => boolean, pause: () => void): void {
  const fingers = new Map<number, { x: number; y: number; key?: string; walks?: boolean }>();
  const ring = document.getElementById('stick')!, knob = ring.firstElementChild as HTMLElement;
  const show = (x: number, y: number) => { knob.style.transform = `translate(${x * REACH}px, ${-y * REACH}px)`; };
  document.body.classList.toggle('touch', matchMedia('(hover: none) and (pointer: coarse)').matches);

  addEventListener('pointerdown', (e) => {
    if (!active()) { document.body.classList.toggle('touch', e.pointerType === 'touch'); return; } // whatever started the game plays it
    if (e.pointerType !== 'touch' || !touching()) return;
    e.preventDefault();
    if (skips()) { pressed.add('left'); return; }
    const key = (e.target as HTMLElement).closest<HTMLElement>('[data-key]')?.dataset.key;
    if (key === 'pause') { pause(); return; }
    const walks = !key && e.clientX < innerWidth * 0.42 && ![...fingers.values()].some((f) => f.walks);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, key, walks });
    if (walks) { ring.style.cssText = `left:${e.clientX}px;top:${e.clientY}px;bottom:auto`; ring.classList.add('on'); }
    if (!key) return;
    const stays = key === 'ControlLeft' || (key === 'right' && layer().classList.contains('gun')); // tapped on, tapped off
    if (stays && (key === 'right' ? mouse.right : keys.has(key))) lift(key);
    else { if (key === 'ShiftLeft') lift('ControlLeft'); press(key); }
  }, { passive: false });

  addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f || !active()) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    if (!f.walks) { mouse.dx += dx * LOOK; mouse.dy += dy * LOOK; f.x = e.clientX; f.y = e.clientY; return; } // from a button too, so that a blow can be aimed while it is drawn
    const k = 1 / Math.max(REACH, Math.hypot(dx, dy)), off = Math.hypot(dx, dy) * k > 0.2;
    stick.x = off ? dx * k : 0;
    stick.y = off ? -dy * k : 0;
    show(dx * k, -dy * k);
    if (stick.y < 0.3 && ![...fingers.values()].some((o) => o.key === 'ShiftLeft')) lift('ShiftLeft');
  });

  for (const end of ['pointerup', 'pointercancel'] as const) addEventListener(end, (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    fingers.delete(e.pointerId);
    if (f.walks) { stick.x = stick.y = 0; show(0, 0); ring.style.cssText = ''; ring.classList.remove('on'); lift('ShiftLeft'); }
    else if (f.key === 'ShiftLeft') { if (stick.y < 0.3) lift('ShiftLeft'); } // a run goes on until the left thumb lets go
    else if (f.key && f.key !== 'ControlLeft' && !(f.key === 'right' && layer().classList.contains('gun'))) lift(f.key);
  });
}

/** Shows the buttons that make sense now. */
export function showTouch(player: Player, usable: boolean): void {
  const { classList } = layer();
  if (player.weapon !== weapon) { weapon = player.weapon; lift('right'); }
  classList.toggle('gun', !!player.gun);
  classList.toggle('usable', usable);
  classList.toggle('low', keys.has('ControlLeft'));
  classList.toggle('aimed', mouse.right);
}

import { MOUSE, actionOf } from './controls.ts';
import { flung } from './rules.ts';

export const keys = new Set<string>();
export const mouse = { dx: 0, dy: 0, left: false, right: false, wheel: 0 };
export const stick = { x: 0, y: 0 }; // the left thumb, to the right and ahead, 1 at most
/** Keys and buttons that went down or up since the last frame. */
export const pressed = new Set<string>();
export const released = new Set<string>();

export function release(): void {
  keys.clear(); pressed.clear(); released.clear();
  mouse.left = mouse.right = false;
  mouse.dx = mouse.dy = mouse.wheel = stick.x = stick.y = 0;
}

/** A key, or 'left' and 'right' for the mouse buttons. */
export function press(key: string): void {
  if (key === 'left' || key === 'right') mouse[key] = true; else keys.add(key);
  pressed.add(key);
}
export function lift(key: string): void {
  if (key === 'left' || key === 'right') { if (mouse[key]) released.add(key); mouse[key] = false; } else if (keys.delete(key)) released.add(key);
}

export function endFrame(): void {
  pressed.clear(); released.clear();
  mouse.dx = mouse.dy = mouse.wheel = 0;
}

export function listen(active: () => boolean, sensitivity: () => number): void {
  let moved = 0, ctrl = false;
  addEventListener('keydown', (e) => {
    if (!active()) return;
    const action = actionOf(e.code);
    ctrl = e.ctrlKey;
    if (ctrl || action) e.preventDefault(); // Ctrl is held to crouch: no saving, finding or reloading the page meanwhile
    if (action && !e.repeat) press(action);
  });
  addEventListener('keyup', (e) => { const action = actionOf(e.code); ctrl = e.ctrlKey; if (action) lift(action); });
  const byMouse = () => active() && !document.body.classList.contains('touch'); // browsers follow a tap with a false click
  addEventListener('mousemove', (e) => {
    const since = e.timeStamp - moved;
    moved = e.timeStamp;
    if (byMouse() && !flung(e.movementX, e.movementY, since, sensitivity())) { mouse.dx += e.movementX; mouse.dy += e.movementY; }
  });
  addEventListener('mousedown', (e) => {
    if (!byMouse()) return;
    const action = actionOf(MOUSE[e.button]);
    if (e.button) e.preventDefault(); // the side buttons would leave the page
    if (action) press(action);
  });
  addEventListener('mouseup', (e) => {
    if (!byMouse()) return;
    const action = actionOf(MOUSE[e.button]);
    if (e.button) e.preventDefault();
    if (action) lift(action);
  });
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('wheel', (e) => { if (active()) { e.preventDefault(); mouse.wheel += Math.sign(e.deltaY); } }, { passive: false }); // or Ctrl would zoom the page
  addEventListener('beforeunload', (e) => { if (active() && ctrl) e.preventDefault(); }); // Ctrl+W: ask before closing
  addEventListener('blur', release);
}

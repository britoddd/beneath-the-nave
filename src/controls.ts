// Which key does what. The rest of the game only knows each action by the key it has at first; a player's own choice is translated in input.ts.

/** Every action that can be moved to another key or mouse button. */
export const ACTIONS: Record<string, string> = {
  KeyW: 'Forward', KeyA: 'Left', KeyS: 'Back', KeyD: 'Right', left: 'Attack', right: 'Block or aim', ShiftLeft: 'Dash, then run', Space: 'Jump', ControlLeft: 'Crouch', KeyF: 'Shove',
  KeyE: 'Use', KeyR: 'Reload', KeyQ: 'Bandage', KeyL: 'Lantern', Digit1: 'Knife', Digit2: 'Axe', Digit3: 'Revolver', Digit4: 'Shotgun', Tab: 'What to do next',
};
export const MOUSE = ['left', 'Mouse2', 'right', 'Mouse4', 'Mouse5']; // by the number the browser gives them
type Keys = Map<string, string>; // the key now, by action

export const usual = (): Keys => new Map(Object.keys(ACTIONS).map((a) => [a, a]));
export const bound = usual();

/** What a key does. C crouches too, as long as it has nothing else to do. */
export const actionOf = (key: string, all = bound): string | undefined => [...all].find(([, k]) => k === key)?.[0] ?? (key === 'KeyC' ? key : undefined);

/** Gives an action another key. Whatever had that key gets the old one, so that nothing is ever left without. Returns what was moved. */
export function rebind(action: string, key: string, all = bound): string | undefined {
  const other = [...all].find(([a, k]) => k === key && a !== action)?.[0];
  if (other) all.set(other, all.get(action)!);
  all.set(action, key);
  return other;
}

/** Reads what was stored. Anything odd, such as two actions on one key, gives the usual keys. */
export function parseKeys(text: string | null): Keys {
  const all = usual();
  try {
    for (const [action, key] of Object.entries(JSON.parse(text ?? '{}'))) if (action in ACTIONS && typeof key === 'string' && key && key !== 'Escape') all.set(action, key);
  } catch { return usual(); }
  return new Set(all.values()).size === all.size ? all : usual();
}

const NAMES: Record<string, string> = { left: 'Left mouse', right: 'Right mouse', Mouse2: 'Middle mouse', Mouse4: 'Mouse 4', Mouse5: 'Mouse 5', ControlLeft: 'Ctrl', ShiftLeft: 'Shift', AltLeft: 'Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
/** What is written on a key. */
// ponytail: as on an American keyboard; navigator.keyboard.getLayoutMap() if players with other ones ask
export const keyName = (key: string): string => NAMES[key] ?? key.replace(/^(Key|Digit)(?=.$)/, '').replace(/(?<=[a-z])(?=[A-Z\d])/g, ' ').replace(/ ([A-Z])(?=[a-z])/g, (m) => m.toLowerCase());

const SAID: Record<string, string> = { E: 'KeyE', L: 'KeyL', Q: 'KeyQ', R: 'KeyR', Ctrl: 'ControlLeft', 'left mouse': 'left', 'right mouse': 'right' };
/** Puts the player's own keys into a hint. */
export const keyed = (text: string, all = bound): string => text.replace(/\bWASD\b|\b(?:[ELQR]|Ctrl)(?=:| again)|(?:the )?\b(?:left|right) mouse/gi, (said) => {
  if (said === 'WASD') { const four = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].map((a) => keyName(all.get(a)!)); return four.join(four.every((n) => n.length === 1) ? '' : ', '); }
  const action = SAID[said] ?? SAID[said.toLowerCase().replace('the ', '')], key = all.get(action) ?? action;
  return !action || key === action ? said : keyName(key);
});

// The player's name and best run: kept in this browser, and sent to the server the game came from (server/server.mts).

/** `at` holds the seconds taken by the end of each stage. Runs from before those were kept have none, nor a device. */
export interface Run { stage: number; seconds: number; deaths: number; at?: number[]; device?: 'PC' | 'mobile' | 'AI'; hardcore?: boolean }
interface Profile extends Run { id: string; name: string }
/** `when` is the day the server first heard of the run, in milliseconds since 1970. */
export interface Row extends Run { rank: number; name: string; you: boolean; when?: number }

/** Further is better, and among those who came equally far, faster is. */
export const beats = (a: Run, b: Run) => a.stage > b.stage || (a.stage === b.stage && a.seconds < b.seconds);

export const asTime = (seconds: number) => {
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = String(seconds % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};

/** A program plays (see ai.ts), with a name, a save and a best run of its own. */
export const AI = new URLSearchParams(globalThis.location?.search).has('ai');
const SLOT = `beneath-the-nave-player${AI ? '-ai' : ''}`;
let me: Profile | undefined;
try { me = JSON.parse(localStorage.getItem(SLOT) ?? 'null') ?? undefined; } catch { /* storage is blocked: the name is asked for at each visit */ }

export const myName = () => me?.name ?? '';

/** Whether the server has given this player's name to somebody else, so that they have to choose again. */
export const nameLost = () => !!me && !me.name;

const changed = (change: Partial<Profile>): Profile => ({ id: [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''), name: '', stage: 0, seconds: 0, deaths: 0, ...(AI && { device: 'AI' }), ...me, ...change });
function keep(change: Partial<Profile>): void {
  me = changed(change);
  try { localStorage.setItem(SLOT, JSON.stringify(me)); } catch { /* as above */ }
}
const send = (p: Profile, signal?: AbortSignal) => fetch('scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p), keepalive: true, signal });

/** False if somebody already has the name. Without a server it is kept for now, and checked at the next visit. */
export async function rename(name: string): Promise<boolean> {
  if (name === myName()) return true;
  const next = changed({ name });
  try { if ((await send(next, AbortSignal.timeout(4000))).status === 409) return false; } catch { /* no server, or a slow one */ }
  keep({ id: next.id, name });
  return true;
}

/** Somebody has come this far. */
export function reached({ stage, seconds, deaths, at, device, hardcore }: Run): void {
  const run = { stage, seconds: Math.round(seconds), deaths, at, device, hardcore };
  if (!me || !beats(run, me)) return;
  keep(run);
  leaderboard().catch(() => {}); // sent again at the next visit
}

/** Everybody's best runs, with this player's own sent along first. */
export async function leaderboard(): Promise<Row[]> {
  const sent = me?.name;
  let reply = await (sent ? send(me!) : fetch('scores'));
  if (reply.status === 409) {
    if (sent === myName()) keep({ name: '' });
    reply = await fetch('scores');
  }
  if (!reply.ok) throw new Error(`The leaderboard answered ${reply.status}`);
  return reply.json();
}

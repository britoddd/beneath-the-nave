// The player's name and best run: kept in this browser, and sent to the server the game came from (server/server.mts).

export interface Run { stage: number; seconds: number; deaths: number }
interface Profile extends Run { id: string; name: string }
export interface Row extends Run { rank: number; name: string; you: boolean }

/** Further is better, and among those who came equally far, faster is. */
export const beats = (a: Run, b: Run) => a.stage > b.stage || (a.stage === b.stage && a.seconds < b.seconds);

export const asTime = (seconds: number) => {
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = String(seconds % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};

const SLOT = 'beneath-the-nave-player';
let me: Profile | undefined;
try { me = JSON.parse(localStorage.getItem(SLOT) ?? 'null') ?? undefined; } catch { /* storage is blocked: the name is asked for at each visit */ }

export const myName = () => me?.name ?? '';

function keep(change: Partial<Profile>): void {
  me = { id: [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''), name: '', stage: 0, seconds: 0, deaths: 0, ...me, ...change };
  try { localStorage.setItem(SLOT, JSON.stringify(me)); } catch { /* as above */ }
  leaderboard().catch(() => {}); // sent again at the next change or visit
}

export function rename(name: string): void { if (name !== myName()) keep({ name }); }

/** Somebody has come this far. */
export function reached({ stage, seconds, deaths }: Run): void {
  const run = { stage, seconds: Math.round(seconds), deaths };
  if (me && beats(run, me)) keep(run);
}

/** Everybody's best runs, with this player's own sent along first. */
export async function leaderboard(): Promise<Row[]> {
  const reply = await fetch('scores', me ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(me), keepalive: true } : undefined);
  if (!reply.ok) throw new Error(`The leaderboard answered ${reply.status}`);
  return reply.json();
}

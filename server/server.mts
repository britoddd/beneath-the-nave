// Serves the finished game and keeps its leaderboard, with nothing to install but Node: see start.sh.
import { readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

/** What a browser sends: the player's best run, with the seconds taken by the end of each stage. The id is their secret, so it is never sent out again. `when` is added here. */
interface Player { id: string; name: string; stage: number; seconds: number; deaths: number; at?: number[]; device?: string; hardcore?: boolean; when?: number }

const ESCAPED = 7; // one past the last stage
const SHOWN = 100, MOST = 5000;

/** Up to 20 characters, without any that are invisible, turn the text around or pile up over other lines. */
export const cleanName = (name: string): string =>
  [...name.normalize('NFC').replace(/\s/g, ' ').replace(/\p{C}/gu, '').replace(/ +/g, ' ').replace(/(\p{M}{2})\p{M}+/gu, '$1').trim()].slice(0, 20).join('').trim();

/** Names that come to the same here cannot both be used: "Ann Lee" and "annlee" do. */
// ponytail: letters of other alphabets that only look alike still pass, a table of them if anybody abuses it
const nameKey = (name: string): string => name.normalize('NFKC').toLowerCase().replaceAll(' ', '');

function parsePlayer(text: string): Player | undefined {
  try {
    const { id, name, stage, seconds, deaths, at, device, hardcore } = JSON.parse(text);
    const whole = (n: unknown, max: number) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;
    if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id) || typeof name !== 'string' || !whole(stage, ESCAPED) || !whole(seconds, 1e7) || !whole(deaths, 1e5)) return;
    if (at !== undefined && !(Array.isArray(at) && at.length === stage && at.every((t, i) => whole(t, seconds) && t >= (at[i - 1] ?? 0)))) return;
    if (![undefined, 'PC', 'mobile', 'AI'].includes(device) || ![undefined, true, false].includes(hardcore)) return;
    const clean = cleanName(name);
    return /[\p{L}\p{N}]/u.test(clean) ? { id, name: clean, stage, seconds, deaths, at, device, hardcore } : undefined;
  } catch { return; }
}

/** Answers GET with the leaderboard. POST puts a player on it first, and marks their row. */
export function scores(file: string): (req: IncomingMessage, res: ServerResponse) => void {
  let players = new Map<string, Player>();
  try {
    const taken = new Set<string>();
    players = new Map((JSON.parse(readFileSync(file, 'utf8')) as Player[]).map((p) => { // names could once be shared: whoever came first keeps theirs, and the others are asked for a new one
      let { name } = p;
      for (let n = 2; taken.has(nameKey(name)); n++) name = `${[...p.name].slice(0, 16).join('')} ${n}`;
      taken.add(nameKey(name));
      return [p.id, { ...p, name }];
    }));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') { console.error(`${file} cannot be read, so it is set aside`, error); renameSync(file, `${file}.${Date.now()}.broken`); }
  }

  /** People and programs are ranked apart, and neither takes a place from the other. */
  const board = (id?: string) => {
    let people = 0, programs = 0;
    return [...players.values()]
      .sort((a, b) => b.stage - a.stage || a.seconds - b.seconds)
      .map(({ id: own, ...p }) => ({ rank: p.device === 'AI' ? ++programs : ++people, ...p, you: own === id }))
      .filter((p) => p.rank <= SHOWN || p.you);
  };

  return (req, res) => {
    const reply = (code: number, body?: unknown) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(body && JSON.stringify(body)); };
    if (req.method === 'GET') return reply(200, board());
    // other websites cannot send this type without asking first, and are never answered
    if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) return reply(405);
    let body = '';
    req.setEncoding('utf8').on('data', (part: string) => { if ((body += part).length > 1000) req.destroy(); });
    req.on('end', () => {
      const player = parsePlayer(body);
      if (!player) return reply(400);
      if ([...players.values()].some((p) => p.id !== player.id && nameKey(p.name) === nameKey(player.name))) return reply(409);
      if (!players.has(player.id) && players.size >= MOST) return reply(507);
      const old = players.get(player.id), same = old && old.stage === player.stage && old.seconds === player.seconds && old.deaths === player.deaths;
      player.when = same ? old.when : Date.now(); // a new name is no new run
      if (JSON.stringify(old) !== JSON.stringify(player)) {
        players.set(player.id, player);
        // ponytail: rewrites the whole file each time, a database if there are ever many thousands of players
        try { writeFileSync(`${file}.new`, JSON.stringify([...players.values()], null, 1)); renameSync(`${file}.new`, file); } catch (error) { console.error('The scores could not be saved', error); }
      }
      reply(200, board(player.id));
    });
  };
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary' };

/** The game itself. Only the page, its assets and its models can be had. */
export function files(root: string): (req: IncomingMessage, res: ServerResponse) => void {
  const packed = new Map<string, { tag: string; body: Buffer }>();
  return (req, res) => {
    let path = '';
    try { path = normalize(decodeURIComponent(new URL(req.url!, 'http://game').pathname)).replaceAll('\\', '/'); } catch { /* not an address */ }
    if (path === '/') path = '/index.html';
    try {
      const type = TYPES[extname(path)];
      if (!type || !/^\/(index\.html$|assets\/|models\/)/.test(path)) throw 0;
      const { mtimeMs, size } = statSync(join(root, path)), tag = `"${mtimeMs}-${size}"`;
      let file = packed.get(path);
      if (file?.tag !== tag) packed.set(path, file = { tag, body: gzipSync(readFileSync(join(root, path))) });
      const headers = { 'Content-Type': type, 'Content-Encoding': 'gzip', ETag: tag, 'Cache-Control': 'no-cache' }; // asks each time, so that an update shows at once
      if (req.headers['if-none-match'] === tag) res.writeHead(304, headers).end();
      else res.writeHead(200, headers).end(file.body);
    } catch { res.writeHead(404).end('Not found'); }
  };
}

if (process.argv[1]?.endsWith('server.mts')) {
  const [, , data = '.', port = '8090'] = process.argv;
  const board = scores(join(data, 'scores.json')), game = files(import.meta.dirname);
  createServer((req, res) => (/^\/scores(\?|$)/.test(req.url!) ? board : game)(req, res)).listen(+port, () => console.log(`Beneath the Nave is on port ${port}`));
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => process.exit()); // or Docker waits ten seconds
}

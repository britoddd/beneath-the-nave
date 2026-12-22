import { appendFileSync, mkdirSync } from 'node:fs';
import { defineConfig } from 'vite';
import { scores } from './server/server.mts';

export default defineConfig({
  base: './', // works from any folder of a website, as on itch.io
  server: { watch: { ignored: ['**/logs/**'] } },
  plugins: [{
    name: 'leaderboard', // the same one the finished game's server keeps
    apply: 'serve',
    configureServer({ middlewares, config }) {
      mkdirSync(`${config.root}/logs`, { recursive: true });
      middlewares.use('/scores', scores(`${config.root}/logs/scores.json`));
    },
  }, {
    name: 'boss-fight-log', // testing only, see src/fightlog.ts
    apply: 'serve',
    configureServer({ middlewares, config }) {
      middlewares.use('/__fight', (req, res) => {
        let body = '';
        const reply = (code: number) => { res.statusCode = code; res.end(); };
        if (req.method !== 'POST' || req.headers.origin !== `http://${req.headers.host}`) return reply(403); // only the game's own page
        req.on('data', (part) => { if ((body += part).length > 200_000) req.destroy(); });
        req.on('end', () => {
          try {
            const line = JSON.stringify(JSON.parse(body));
            mkdirSync(`${config.root}/logs`, { recursive: true });
            appendFileSync(`${config.root}/logs/boss-fights.jsonl`, `${line}\n`);
            reply(204);
          } catch { reply(400); }
        });
      });
    },
  }],
});

// Testing only: records each fight with the High Priest, and has the dev server add it to logs/boss-fights.jsonl.
import { CHANGED } from './data.ts';
import type { Enemy } from './enemy.ts';
import type { Player } from './player.ts';

const state = ({ fighter: f, guns: { revolver: r, shotgun: s } }: Player) => ({ health: Math.round(f.health), stamina: Math.round(f.stamina), bandages: f.bandages, rounds: r.loaded + r.spare, shells: s.loaded + s.spare });
const nameOf = (e: Enemy, damage: number, kind: string) =>
  kind === 'bullet' ? 'pistol' : e.kind === 'priest' ? 'blade' : e.state === 'leap' ? 'leap' : damage === CHANGED.slamDamage ? 'slam' : e.lost.has('legL') || e.lost.has('legR') ? 'crawling swipe' : 'swipe';

export class FightLog {
  /** The player's last kind of attack: damage to the boss is put down to it. */
  attack = '';
  private fight?: ReturnType<FightLog['begin']>;
  private boss?: Enemy;
  private over?: Enemy; // its fight is already written down, though the body or the player still lies there
  private last = { health: 0, lost: 0, state: '' };

  constructor() { addEventListener('pagehide', () => this.end('left')); }

  private begin(player: Player) {
    return {
      at: new Date().toLocaleString('sv'), result: '', hardcore: false, form: '', seconds: 0, priestSeconds: 0, revealSeconds: 0, changedSeconds: 0, bossHealthLeft: 0,
      start: state(player), finish: state(player), swings: {} as Record<string, number>, dealt: {} as Record<string, { hits: number; damage: number }>,
      events: [] as { t: number; what: string; [detail: string]: unknown }[],
    };
  }

  private note(what: string, detail: object = {}): void { const f = this.fight; if (f) f.events.push({ t: +f.seconds.toFixed(1), what, ...detail }); }

  rage(): void { this.note('enraged'); }
  heart(left: number): void { this.note('heart broken', { left }); }

  /** An attack of the player's, whether or not it hits. */
  swing(attack: string): void { this.attack = attack; const s = this.fight?.swings; if (s) s[attack] = (s[attack] ?? 0) + 1; }

  /** An attack that reached the player. Those that began but are not followed by one of these missed. */
  struck(from: Enemy, damage: number, kind: string, outcome: string, lost: number, player: Player, busy: boolean): void {
    if (from !== this.boss) return;
    this.note(outcome, { by: nameOf(from, damage, kind), lost: Math.round(lost), distance: +from.position.distanceTo(player.position).toFixed(1), weapon: player.weapon, busy, ...state(player) });
  }

  step(dt: number, boss: Enemy | undefined, player: Player): void {
    if (!boss || boss === this.over || boss.mood !== 'fighting') return;
    this.fight ??= this.begin(player);
    const f = this.fight;
    if (boss !== this.boss) {
      if (this.boss) this.note('changed form');
      this.boss = boss;
      this.last = { health: boss.health, lost: 0, state: '' };
    }
    f.seconds += dt;
    if (boss.kind === 'changed') f.changedSeconds += dt; else if (boss.state === 'broken') f.revealSeconds += dt; else f.priestSeconds += dt;
    const { last } = this, health = Math.max(0, boss.health);
    if (health < last.health) {
      const d = (f.dealt[this.attack] ??= { hits: 0, damage: 0 });
      d.hits++;
      d.damage += Math.round(last.health - health);
    }
    if (boss.lost.size > last.lost) this.note('limb off', { limb: [...boss.lost].at(-1), with: this.attack });
    if (boss.state !== last.state && ['windup', 'leapWarning', 'aim', 'broken'].includes(boss.state)) this.note(boss.state === 'broken' ? 'priest beaten' : `boss: ${boss.state}`);
    const now = state(player);
    if (now.bandages < f.finish.bandages) this.note('bandaged', { health: now.health });
    for (const k of ['bandages', 'rounds', 'shells'] as const) if (now[k] > f.finish[k]) this.note('picked up', { [k]: now[k] - f.finish[k] });
    f.finish = now;
    f.form = boss.kind;
    f.hardcore = boss.thick > 1;
    f.bossHealthLeft = Math.round(health);
    this.last = { health, lost: boss.lost.size, state: boss.state };
    if (now.health <= 0) this.end('died'); else if (boss.kind === 'changed' && !boss.alive) this.end('won');
  }

  end(result: 'won' | 'died' | 'left'): void {
    const f = this.fight;
    this.over = this.boss;
    this.fight = this.boss = undefined;
    if (!f) return;
    f.result = result;
    for (const k of ['seconds', 'priestSeconds', 'revealSeconds', 'changedSeconds'] as const) f[k] = Math.round(f[k]);
    navigator.sendBeacon('/__fight', JSON.stringify(f)); // still arrives when the page is closing
  }
}

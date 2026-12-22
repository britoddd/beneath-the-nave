# Enemies

Everything that wants you to stay in the temple. All numbers come from the game itself ([data.ts](../src/data.ts)) and are for a normal game. [Hardcore](#hardcore) changes some of them.

> **Spoilers:** the last two entries give away the final fight.

| Enemy | Health | Damage | Speed | Where | In short |
|---|---|---|---|---|---|
| [Cultist](#cultist) | 100 | 20 | 3.9 m/s | Cells, Crypt, Nave, Ossuary | Circles, feints, rushes |
| [Rifleman](#rifleman) | 80 | 14 | 3.4 m/s | Nave, Library | Shoots from afar, then hides |
| [Brute](#brute) | 220 | 45 | 2.6 m/s | Nave, Library | Slow, heavy, armoured |
| [Thrall](#thrall) | 150 | 25 | 5 m/s | Ossuary | Fast monster that fights on without its head |
| [High Priest](#the-high-priest) | 300 | 30 | 4.2 m/s | Sanctum | Boss, first form: blade and pistol |
| [The changed form](#the-changed-form) | 600 | 30-45 | 3.7 m/s | Sanctum | Boss, second form: protected by three hearts |

You have 100 health. You run at 4.8 m/s with the knife, a little slower with heavier weapons, so only a thrall, or the boss at its fastest, can catch you.

## How many hits to kill

Close up, from full health, without finishers.

| Weapon | Cultist | Rifleman | Brute | Thrall | High Priest |
|---|---|---|---|---|---|
| Knife | 5 | 4 | 11 | 8 | 15 |
| Axe, quick | 2 | 2 | 4 | 3 | 5 |
| Axe, fully charged | 1 | 1 | 3 | 2 | 3 |
| Revolver, head | 1 | 1 | 6 | 3 | 6 |
| Revolver, body | 2 | 2 | **4** | 3 | 8 |
| Shotgun, every pellet | 1 | 1 | 4 | 1 | 6 |

The changed form is not in this table, because its hearts decide how much it feels. See [its own section](#the-changed-form).

## Rules they all share

**Noticing you**
- They see 18 m ahead while your lantern is lit, and 7 m while it is out. Crouching cuts that by 40%.
- They hear walking within 5 m and running within 9 m, but less far in the Cells. Shots bring every human. Monsters further than 7 m away ignore a shot unless they can see where it came from.
- One that notices you calls everyone within 9 m. Monsters only rouse those they can see.
- If they lose sight of you for 5 seconds they search, and after a while they give up.

**Attacking**
- Every attack has a warning you can see and hear.
- At most two attack up close at the same time, and only one shoots.

**Defending yourself**

| You do | What happens |
|---|---|
| Block | Takes away 70% of a blow. Does not stop bullets |
| Perfect parry: block within 0.2 seconds before the hit | No damage. The attacker, and everyone fighting within 4 m and in sight, is stunned |
| Dash | Nothing can hurt you for the first 0.25 seconds |
| Shove | Stuns for 0.7 seconds. Brutes and both forms of the boss ignore it |

**Finishing them:** humans who are stunned with less than a quarter of their health left can be finished with **E**, using the knife or the axe. Monsters cannot.

**Silent kills:** a knife kills any human who has not noticed you in one stab, even a brute, but not the High Priest.

**Fear:** cultists and riflemen may freeze for a second when somebody near them dies violently. Badly hurt, about a third of them run away for a while.

---

## Cultist

<img src="images/cultist.jpg" width="260" alt="A cultist in a red hooded robe and white mask, holding a sickle">

The temple's ordinary guard, armed with a sickle. Harmless alone if you can parry, dangerous in pairs.

| Attribute | |
|---|---|
| Health | 100 |
| Damage | 20 (6 if blocked) |
| Walk / run | 1.5 / 3.9 m/s |
| Stunned by a parry | 1.7 seconds |
| Can be finished below | 25 health |

**Attacks**

| Attack | Warning | Damage |
|---|---|---|
| Swing, punch or kick, picked at random | 0.62 seconds | 20 |
| Feint: starts a swing, then steps back | - | None |

**Special**
- **Punishes openings:** rushes in while you reload, bandage or recover from a swing.
- **Reads the axe:** when you charge a heavy blow close by, it either leaps back or rushes you, half the time each.

**How to beat it:** wait for the real swing and parry it. A charged axe blow or a headshot kills at once.

---

## Rifleman

<img src="images/rifleman.jpg" width="260" alt="A rifleman in a pale hooded robe, aiming a rifle">

Stays 6 to 15 m away, shoots once, and runs behind cover to reload.

| Attribute | |
|---|---|
| Health | 80 |
| Damage | 14 (a shot cannot be blocked) |
| Walk / run | 1.6 / 3.4 m/s |
| Stunned by a parry | 1.7 seconds |
| Can be finished below | 20 health |

**Attacks**

| Attack | Warning | Damage |
|---|---|---|
| Rifle shot | 1 second: a growing white glint on the gun | 14 |
| Rifle butt, if you stand within 1.5 m | 0.5 seconds | 6 (2 if blocked) |

**Special**
- **Fixed aim:** the shot goes to where you stood when the glint appeared. Step aside and it misses.
- **One round at a time:** after every shot it hides and needs 1.8 seconds to reload.

**How to beat it:** move as soon as you see the glint, then close in while it reloads. Up close it is nearly harmless.

---

## Brute

<img src="images/brute.jpg" width="260" alt="A brute in a brown robe and iron helmet, holding a long hammer">

Slow, and almost impossible to stop. Three hits kill you.

| Attribute | |
|---|---|
| Health | 220 |
| Damage | 45 (13.5 if blocked) |
| Walk / run | 1.2 / 2.6 m/s |
| Stunned by a parry | Only 0.75 seconds |
| Can be finished below | 55 health |

**Attacks**

| Attack | Warning | Damage |
|---|---|---|
| Hammer swing, reaching 2.5 m | 0.95 seconds | 45 |

**Special**
- **Too heavy to stop:** cannot be shoved. The knife, quick axe blows and the revolver do not interrupt it. Charged axe blows, the shotgun and parries do.
- **Iron helmet:** a revolver headshot does only a quarter of its damage. **Shoot the body instead:** 60 damage against 37.
- **Thick hide:** takes 37.5% of shotgun damage, 63 at most.
- **Fearless:** never feints, hesitates or flees.

**How to beat it:** it is far slower than you, so back away, let it swing, and answer with charged axe blows. A knife in the back before it notices you ends the fight at once.

---

## Thrall

<img src="images/thrall.jpg" width="260" alt="A thrall: a thin, bent figure with a pale, eyeless head split by a dark toothed mouth">

A cultist the temple has changed. A **monster**: fast, twitching, and it loses limbs without dying.

| Attribute | |
|---|---|
| Health | 150 |
| Damage | 25 (7.5 if blocked) |
| Walk / run | 1.8 / 5 m/s |
| Stunned by a parry | 2.5 seconds, the longest of all |
| Can be finished | No |

**Attacks**

| Attack | Warning | Damage |
|---|---|---|
| Swipe | 0.44 seconds | 25 |
| Leap, from 2.8 to 5.2 m away | 0.55 seconds: it crouches and screeches | 25 |
| Swipe while crawling | 0.44 seconds | 15 |
| Lunge, once both arms are gone | 0.44 seconds | 12 |

**Special**

| It loses | What changes |
|---|---|
| Head | Keeps fighting at 40% speed, and no longer leaps |
| One arm | Still swipes with the other |
| Both arms | Only the weak lunge is left |
| A leg | Crawls at 1.15 m/s |

- **Taking limbs:** a charged axe blow takes the part it hits. So does the shotgun within 5 m, if enough pellets hit the same part. One revolver shot bursts the head.
- **No weak head:** a headshot does no more damage than a shot to the body, but it does slow the thrall down.
- **Erratic:** weaves from side to side, and sometimes stops dead for a moment.

**How to beat it:** shoot the head first to slow it, then use the axe. The shotgun kills one with a single close shot.

---

## The High Priest

<img src="images/priest.jpg" width="260" alt="The High Priest in a red robe, a mask and a crown of spikes, holding a long blade">

**Boss, first form.** Fights with a ritual blade and a pistol, and never stays in one place. The door shuts behind you until it is over.

| Attribute | |
|---|---|
| Health | 300 (900 in hardcore) |
| Damage | 30 (9 if a blow is blocked) |
| Walk / run | 2.4 / 4.2 m/s |
| Stunned by a parry | 1.7 seconds |
| Can be finished below | 75 health (225 in hardcore) |

**Attacks**

| Attack | Warning | Damage |
|---|---|---|
| Blade swing, punch or kick | 0.55 or 0.85 seconds, at random | 30 |
| Second blow, after almost half of them | 0.45 seconds | 30 |
| Two pistol shots | 0.85 seconds each, with a white glint | 30 each, cannot be blocked |
| Feint | - | None |

**Special**
- **Circles you:** runs around you before about half of its attacks, so you have to turn to parry.
- **Breaks away:** after a stun, or after 80 damage during one, it springs clear, then often draws the pistol.
- **Uses the pillars:** hides after shooting or being shot, and half the time charges out of cover.
- **Dodges guns:** steps aside when you hold a loaded gun on it for 0.3 seconds.
- **Tough:** cannot be shoved, and takes 70% of revolver body shots, 35% of headshots and 30% of shotgun damage.
- **Rules the fire:** every 8 to 12 seconds it takes the light of the torches, for 4 to 6 seconds. It glows red in the dark. Stunning it brings the light back at once.

**How to beat it:** do not stand still. Parry, take your free hits, and expect it to leap away. Save your ammunition for the second form.

---

## The changed form

<img src="images/changed.jpg" width="260" alt="The changed High Priest: a hulking red monster with a horned, toothed head">

**Boss, second form.** What the temple makes of the High Priest: a **monster** almost twice your size that always knows where you are.

| Attribute | |
|---|---|
| Health | 600 (1800 in hardcore) |
| Damage | 30 to 45 (9 to 13.5 if blocked) |
| Walk / run | 1.8 / 3.7 m/s |
| Stunned by a parry | 2.2 seconds |
| Can be finished | No |

**Attacks**

| Attack | Warning | Damage |
|---|---|---|
| Swipe or kick, reaching 3.2 m | 0.9 seconds | 30 |
| Slam | 1.15 seconds: both arms overhead | 45 |
| Leap, from 4.5 to 11 m away | 0.85 seconds: it crouches and screeches | 30 |
| Swipe while crawling | 0.9 seconds | 30 |

**Special: the hearts.** Three hearts grow on the pillars, tied to it by glowing threads. While any of them beats, it cannot die.

| Hearts beating | Damage that gets through |
|---|---|
| 3 | 10% |
| 2 | 25% |
| 1 | 50% |
| None | 130% |

Each heart has 90 health, and any weapon can break it. Every one that breaks stuns the boss for 3 seconds and lights two torches again.

**Special: losing limbs.** A limb comes off after 90 damage, or 270 in hardcore. Only charged axe blows, close shotgun blasts and, for the head, the revolver count towards it. With no hearts left, one charged axe blow is enough outside hardcore. Each loss stuns it for 3 seconds and opens its chest, which then takes 50% more damage from the axe and knife.

| It loses | What changes |
|---|---|
| An arm | No more slams |
| Head | Slows to 85% speed, but still leaps |
| A leg | Can only crawl, at 1.6 m/s |

**Special: the rage.** Once in every fight, 6 seconds after losing a leg or at a quarter of its health at the latest, it grows everything back, along with one new heart. From then on it moves 35% faster, recovers 35% sooner and leaps more often. It cannot die before this. Limbs taken afterwards stay off.

**Also:** it cannot be shoved, and takes 70% of revolver damage and 30% of shotgun damage.

**How to beat it:** follow the threads and break the hearts first, using each stun to reach the next one or to bandage. Then go for the limbs. When it rages, find the new heart and do it once more.

---

## Hardcore

Chosen when you start a new game, and kept until it ends. The leaderboard marks these runs.

- **You take 50% more damage** from every blow, bullet and falling stone. Blocking still takes away 70%.
- **Everyone has 50% more health.** Both forms of the boss have three times as much, and the limbs of its second form take three times the damage to remove.
- **They hear your steps 40% further away:** walking within 7 m and running within 12.6 m. Crouching still makes no sound, and shots are heard as before.

| Enemy | Health | Damage |
|---|---|---|
| Cultist | 150 | 30 |
| Rifleman | 120 | 21 |
| Brute | 330 | 67.5 |
| Thrall | 225 | 37.5 |
| High Priest | 900 | 45 |
| The changed form | 1800 | 45 to 67.5 |

Hits to kill in hardcore:

| Weapon | Cultist | Rifleman | Brute | Thrall | High Priest |
|---|---|---|---|---|---|
| Knife | 8 | 6 | 17 | 12 | 45 |
| Axe, quick | 3 | 2 | 5 | 4 | 13 |
| Axe, fully charged | 2 | 2 | 4 | 3 | 9 |
| Revolver, head | 1 | 1 | 9 | 4 | 18 |
| Revolver, body | 3 | 2 | 6 | 4 | 22 |
| Shotgun, every pellet | 1 | 1 | 6 | 2 | 18 |

**How to survive it:** do not trade blows. Wait for an attack, parry it, then strike. Crouch past anyone you do not have to fight: a knife in the back still kills any human at once.

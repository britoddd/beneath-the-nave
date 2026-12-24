# Beneath the Nave: Requirements

Draft 2, 2026-12-22. Contains full story spoilers.

## 1. Summary

A first-person horror game that runs in the browser. It is 1928. You came to a remote temple to find your missing sibling, and woke in a cell beneath it, due to be sacrificed. You fight your way out with whatever you can find. The cultists are human and dangerous. What they worship is worse, and you meet it before you leave.

**Goal:** escape the temple alive.

**First version:** a complete 20-30 minute game with a start, a boss and an ending.

### Decisions made

| Topic | Decision |
|---|---|
| Camera | First-person 3D |
| Platform | Desktop browser, Three.js |
| Combat tone | Brutal but scarce: few fights, each one costly |
| Scope | Vertical slice, 20-30 minutes |
| Era | 1920s-30s |
| Enemies | Human cultists first, monsters later |
| Violence | Full gore, including dismemberment |
| Assets | Free asset packs with a retro low-poly look |
| Story | Told through notes and surroundings; the escape turns out to be the ritual |

**Priority:** *Must* means the first version is not finished without it. *Should* means it goes in unless time runs out. All numbers are starting values, to be tuned by playing.

### Story

**What the player believes.** Your sibling, Ellis, joined a religious community two years ago and stopped writing. Then one last letter came, asking for help. You followed it to the temple, were caught, and now have to get out, with Ellis if you can.

**What is true.** The temple was built over something alive. The cult calls it the Foundation. It is woken by violence: not by quiet sacrifice, but by someone fighting with everything they have to stay alive. Ellis is the High Priest and wrote the letter to bring you here. The cell was meant to be escaped, and the weapons were left where you would find them. The last offering is Ellis, killed by their own family.

**Who knows.** Only Ellis and the inner circle. Ordinary cultists think you are a sacrifice who got loose, so their fear and anger are real.

**The ending.** Ellis dies, the seals break, and the temple starts to fall. You run for the surface and reach it at dawn. The inner circle is waiting outside. They do not attack. They kneel. Behind you, the ground opens along the path you fought through, and the Foundation begins to rise. Cut to black.

| ID | Priority | Requirement |
|---|---|---|
| ST-1 | Must | The player and Ellis wear matching rings. The player's is on the right hand, in view whenever a weapon is held. Ellis's is shown clearly when the priest's mask comes off. |
| ST-2 | Must | A player who reads no notes still understands two things: the priest was Ellis, and the fighting was what the cult wanted. |
| ST-3 | Must | The temple responds to killing. After each fight, blood drains into the floor and a low pulse sounds from below, stronger at every stage. The game never explains this before the ending. |
| ST-4 | Must | Something small feels wrong about the escape from the start: an unlocked door, a weapon placed on an altar, or a guard looking away. At least one such sign appears in each of stages 1-4. |
| ST-5 | Must | The Foundation is never fully shown and never described as a known god or creature. |
| ST-6 | Must | The player character is unnamed and never speaks. Letters and notes do not state their gender or Ellis's. |
| ST-7 | Must | The ending plays the same way however many enemies were killed. Only Ellis's death is required. |
| ST-8 | Must | A short opening always shows Ellis's letter and a photograph of the two of you wearing the rings, so the reveal works for players who skip every note. |

## 2. Player

| ID | Priority | Requirement |
|---|---|---|
| PL-1 | Must | Walk, crouch, jump, interact, and sidestep (dash) in any direction. Every sprint starts with a sidestep. A jump costs 10 stamina and is high enough to climb low cover. |
| PL-2 | Must | 100 health. It does not regenerate. A bandage restores 40, takes 3 seconds, and is cancelled by being hit. Carry at most 2. |
| PL-3 | Must | 100 stamina, spent on sprinting, melee, blocking and sidestepping. It refills at 25 per second after 0.8 seconds without use. |
| PL-4 | Must | At zero stamina the player can still move and shoot, but cannot sprint, sidestep, block or use heavy attacks. |
| PL-5 | Must | A lantern lights the way. It is held in the left hand with the knife or revolver. The axe and shotgun need both hands, so the lantern hangs from the belt and lights much less. |
| PL-7 | Must | The weapon in hand slows walking and running by its weight: knife 0%, revolver 5%, axe 10%, shotgun 15%. A sidestep is equally fast with all of them. |
| PL-8 | Must | The view bobs with each footstep, more the faster the player moves and much less while aiming. It can be switched off, and the choice is remembered. |
| PL-6 | Must | Health and stamina are shown through blood, breathing and sound, plus a small on-screen display that can be switched off. |

## 3. Combat

Combat is the core of the game. Every fight should make the player choose between spending ammunition and taking the risk of getting close.

### 3.1 Weapons

| Weapon | Range | Damage | Role | Found in |
|---|---|---|---|---|
| Knife | 1.5 m | 20 | Fast, cheap on stamina. Kills an unaware human in one hit. | Cells |
| Fire axe | 2.2 m | 70 light, 100 heavy | Slow and tiring. A light attack takes 0.48 s to land and 0.47 s to recover from. A heavy attack is charged for 1.08 s, lands 0.16 s after release, takes 0.7 s to recover from, staggers for 1.1 s and severs limbs. | Crypt |
| Revolver | Accurate to 40 m when aimed | 60 body, 150 head | Long range. 6 rounds, reloaded one at a time (0.7 s each). | Nave |
| Double-barrel shotgun | Full damage to 8 m, none past 18 m. Against the brute and the High Priest 5 m and 12 m | 168 if all 12 pellets hit | Emergency stopping power. 2 shells, 2.5 s reload. Severs limbs up close. | Library |

### 3.2 Close combat

| ID | Priority | Requirement |
|---|---|---|
| CM-1 | Must | Light attack and charged heavy attack for the axe; light attack for the knife. |
| CM-2 | Must | Blocking with a melee weapon cuts damage by 70% and costs stamina. Bullets cannot be blocked. |
| CM-8 | Should | The knife and the axe each have four different swings, and cultists and the High Priest three different blows, picked at random and never the same twice running. The brute only ever swings its hammer, so that the blow is easy to see coming. Damage and timing are the same for all of them. |
| CM-3 | Must | Blocking within 0.2 seconds before a melee hit lands is a parry: no damage, and the attacker is staggered. So is everyone else who is fighting within 4 metres and in sight, so that a group can be fought too. An axe charge begun within 1.2 seconds of a parry takes 0.43 seconds instead of 1.08. |
| CM-4 | Must | The sidestep costs 20 stamina and avoids all damage for 0.25 seconds. |
| CM-5 | Must | A shove costs 15 stamina, deals no damage and makes space. It works with any weapon in hand. |
| CM-6 | Should | One finisher each for the knife and axe, usable on a staggered human below 25% health. |

### 3.3 Ranged combat

| ID | Priority | Requirement |
|---|---|---|
| CR-1 | Must | Hip fire and aiming down sights. Aiming slows movement and narrows the view. |
| CR-2 | Must | Shots hit instantly. Damage depends on the body part hit. |
| CR-3 | Must | Reloading can be interrupted. Rounds already loaded stay loaded. |
| CR-4 | Must | Loaded and spare ammunition are shown on screen while a gun is held, and can be switched off with the rest of the display. Holding the reload key also checks the weapon. Reloading also works during the High Priest's change of phase, while firing does not. |
| CR-5 | Must | Gunshots alert every human in the current area, and monsters that see the player or are within 7 m. |
| CR-6 | Must | Maximum spare ammunition: 12 revolver rounds and 6 shells. |
| CR-7 | Must | A marker at the centre of the screen confirms each shot that hits: white for a hit, larger and red for a kill. |

### 3.4 Impact and gore

| ID | Priority | Requirement |
|---|---|---|
| GO-1 | Must | Every hit gives immediate feedback: sound, blood, an enemy reaction, a brief pause on heavy hits, and slight camera movement. |
| GO-2 | Must | Heads, arms and legs can be severed by heavy axe attacks and by the shotgun within 5 m. A revolver headshot destroys a monster's head. |
| GO-3 | Must | **Humans** lose limbs only on the killing blow. |
| GO-4 | Must | **Monsters** lose limbs while still alive, and it changes the fight: losing an arm removes an attack, and losing a leg makes them crawl. |
| GO-5 | Must | Blood marks surfaces. Bodies and severed limbs stay until the player leaves the area. The oldest marks fade first when limits are reached. |
| GO-6 | Must | A reduced-gore setting turns off dismemberment and most blood. Monsters are still slowed or disarmed by the same hits. |

GO-3 is deliberate. It keeps the graphic result for every enemy, but only monsters need the extra animations for fighting on while maimed.

## 4. Enemies

| Enemy | Health | Damage | Behaviour | Count |
|---|---|---|---|---|
| Cultist | 100 | 20 | Sickle or club. Circles, feints, and rushes when the player reloads. | 6 |
| Rifleman | 80 | 14 | Keeps its distance and uses cover. The aim is visible for 1 second before firing, and its direction is fixed as soon as it appears. | 3 |
| Brute | 220 | 45 | Slow, with a sledgehammer. Too heavy to shove. A parry staggers it only briefly. Takes 37.5% of shotgun damage (63 at most) and, thanks to the iron helmet, a quarter from revolver headshots, which ring off it with sparks. | 2 |
| Thrall (monster) | 150 | 25 | A changed cultist. Fast and erratic. Headshots do no extra damage, and it keeps fighting without its head, at 40% of its speed and without leaping. | 4 |
| High Priest (boss) | 300, then 600 | 30-45 | See 4.2. | 1 |

### 4.1 Behaviour

| ID | Priority | Requirement |
|---|---|---|
| EN-1 | Must | Enemies are unaware, searching or fighting. They notice the player by sight and sound. |
| EN-2 | Must | Every attack has a visible and audible warning, so each hit taken could have been avoided. |
| EN-3 | Must | At most 5 enemies are active at once, with no more than 2 melee attackers and 1 shooter attacking together. |
| EN-4 | Must | Enemies find their way around obstacles and through doorways without getting stuck. |
| EN-5 | Should | Humans react to the fight: they call out, hesitate when an ally dies violently, and sometimes flee when badly hurt. |

Sneaking is limited to crouching past enemies and knife kills on unaware humans. There are no detection meters, hiding places or distraction items.

### 4.2 Boss: the High Priest

The High Priest is Ellis, the player's sibling, and wears a mask until the change of phase.

- **Human phase (300 health):** fights with a ritual blade and a pistol, and uses pillars for cover. Sidesteps when a loaded gun is held on them for 0.3 seconds, at most every 1.5 seconds, and runs for cover after being shot, at most every 5 seconds. Takes 30% of shotgun damage (50 at most), 35% from revolver headshots and 70% from other revolver hits. It cannot be beaten from one spot: the first shots come within a second or so, it sidesteps between them, and half the time it charges out of cover. After reeling, or after 80 damage while it reels, it springs clear, then draws the pistol or comes again. Before more than half of its attacks it runs around the player. Blows land after 0.55 or 0.85 seconds, at random, and 45% are followed by a second after 0.45 seconds. This tests parrying, aiming and footwork.
- **Between phases:** the mask comes off and the matching ring is shown. This lasts under 10 seconds, and the player keeps control of the camera. Weapons are lowered: guns can be reloaded but not fired.
- **Changed phase (600 health):** the Foundation takes hold and Ellis becomes a large monster. An arm, a leg or the head comes off after 90 damage. Without a leg it can only crawl. Without its head it keeps 85% of its speed and still leaps. Losing one removes attacks, stuns it for 3 seconds and opens its chest, which then takes 50% more damage from the axe and knife. The revolver does 70% damage. The shotgun does 30%, but takes limbs as if it did 60%. This form always knows where the player is.
- **The rage:** once in every fight, 6 seconds after losing a leg or at 25% health at the latest, the changed form grows back everything it has lost, and one new heart grows on a pillar where none beats. From then on it moves 35% faster, rests 35% less after a blow and leaps more often. It cannot die before this. Limbs taken afterwards stay off.
- **The hearts:** as Ellis changes, three hearts grow on the pillars, one in each row, on a random pillar and side each time. Glowing threads run from them to the boss, so they can be found in the dark. With 3, 2 or 1 beating, only 10%, 25% or 50% of all damage to the boss counts, and it cannot die. Each heart has 90 health and can be broken with any weapon. When one breaks, the boss reels for 3 seconds. With none left the boss takes 30% more damage than usual. The game says how many still beat, and so does the reminder on Tab.
- **The flames:** the sanctum is the brightest room in the temple, but the High Priest rules its fire. Before the fight only the altar candles burn. When it begins, the six side torches catch one by one over about 5 seconds, from the altar to the door, each lighting only its own corner until more of them burn. The High Priest takes them 5 seconds after that, then every 8-12 seconds. The torches go out one by one over 1.3 seconds, which is the warning, stay out for 4-6 seconds, and catch one by one again. The taken fire glows red around the boss, so they can always be found in the dark. Anything that staggers the High Priest breaks the hold and brings all the light back at once. The flames sink while the mask is off. As the boss changes they go out: the hall is lit only by the red glow around it, the hearts and the player's lantern. Each heart that breaks gives two torches back, burning red. This changes only the light, not the boss's health, damage or attacks.
- The sanctum door shuts behind the player until the fight is over. It shuts as soon as the High Priest is roused with the player inside, even from the doorway. If roused from outside, the High Priest stays in the sanctum, and the door shuts once the player comes in.
- The arena holds 6 revolver rounds, 4 shells and a bandage. The boss must also be beatable with the axe alone.
- **In hardcore** both forms have three times the health, and each limb takes three times the damage to remove. It must still be beatable with the axe alone.

## 5. The temple

Seven stages, mostly linear, with the nave as a hub. The sealed sanctum door is visible early and needs two seals to open.

| # | Stage | What happens | Enemies | Minutes |
|---|---|---|---|---|
| 1 | Cells | Escape your cell. Learn movement and the knife. | 1 cultist | 3 |
| 2 | Crypt | Find the axe. Learn blocking and heavy attacks. | 2 cultists | 4 |
| 3 | Nave | Find the revolver. A sightline of at least 35 m makes this the main long-range fight. | 2 cultists, 2 riflemen, 1 brute | 6 |
| 4 | Library | Find the shotgun, the first seal and the ossuary key. | 1 rifleman, 1 brute | 4 |
| 5 | Ossuary | First monsters. Human tactics stop working. Second seal. | 1 cultist, 4 thralls | 5 |
| 6 | Sanctum | Boss fight. | High Priest | 4 |
| 7 | Escape | A run through the collapsing temple to the surface, then the ending. Stone falls in waves at random over a wide area, with a ring on the floor where it can hurt. In the way up, only grit falls in the low passages, and stones only in the tall broken shafts. | None; hazards only | 2 |

| ID | Priority | Requirement |
|---|---|---|
| LV-1 | Must | The game autosaves at the start of each stage. Dying restarts the stage with the health, items and ammunition held on arrival. The escape starts with at least 60 health. |
| LV-2 | Must | If the player reaches a stage with less than 50 health, a bandage is available near its start. |
| LV-3 | Must | Outside the boss arena, the temple holds 14 revolver rounds and 6 shells in total. At 70% accuracy that covers about 70% of enemy health, so the player must also fight up close. |
| LV-4 | Must | The current objective is always clear from the environment or a short text reminder, shown while Tab is held. The reminder also says how many items are still to be found in the current part. |
| LV-6 | Must | The lantern and the four weapons cannot be left behind: the door out of their part stays shut, says what is missing, and that item then shines brightly until taken. Leaving anything else behind gives one warning, and using the door again goes through. |
| LV-8 | Must | The knife lies closer to where the player wakes than the guardroom does, and running past the guardroom does not rouse the guard. |
| LV-9 | Must | In the first two parts, the game holds still the first time each of these matters: stabbing somebody unaware, blocking just before a blow lands, and striking a stunned enemy. It says which mouse button to press and goes on when it is pressed, and that press succeeds. Each is shown once per new game. |
| LV-7 | Must | Everything that can be taken glows. The lantern, weapons, keys and seals have a tall shaft of light. |
| LV-5 | Should | Seven short notes, each under 80 words, tell the story below. Only the first, shown in the opening, and the last, which begins the escape, cannot be missed. |

| Note | Stage | What it tells the player |
|---|---|---|
| Ellis's last letter | Cells | Why you came. Always shown in the opening (ST-8). |
| Guard's complaint | Cells | He was ordered to leave your door unlocked and does not know why. |
| Mason's record | Crypt | The foundations were warm, and the builders heard a pulse. |
| Hymn sheet | Nave | "We are built upon it." The first hint at the name. |
| Sermon draft | Library | "It does not stir for those who lie down." The meaning is clear only later. The handwriting matches Ellis's letter. |
| Follower's diary | Ossuary | A cultist describes changing into a thrall and being grateful. |
| Unsent letter | Sanctum | Ellis writes to you, sorry but certain. It falls beside the body when the changed High Priest dies. The sanctum stays shut and quiet until it has been read; closing it opens the door and starts the collapse. The game is saved when the High Priest dies, so the fight is never repeated. |

## 6. Horror

| ID | Priority | Requirement |
|---|---|---|
| HO-1 | Must | Darkness matters. Unlit areas cannot be crossed comfortably without the lantern, and rooms fade to black between torches. Enemies stay visible within fighting distance. |
| HO-2 | Must | Sound is directional. The player can place footsteps, chanting and breathing by ear. |
| HO-3 | Must | Quiet stretches separate the fights. No two full fights happen back to back before the boss. |
| HO-4 | Must | Monsters are hinted at through sound, remains and notes from stage 2, and first seen in stage 5. |
| HO-5 | Must | At most 3 scripted jump scares in the whole game. |
| HO-6 | Should | Music responds to danger, and is often absent. |

## 7. Controls and interface

| Action | Input |
|---|---|
| Move / look | WASD / mouse |
| Attack or fire | Left mouse (hold for a heavy axe attack) |
| Block or aim | Right mouse |
| Sidestep, then sprint while held | Shift with a direction |
| Jump / crouch | Space / Ctrl (or C) |
| Shove / interact | F / E |
| Reload (hold to check) | R |
| Bandage / lantern | Q / L |
| Weapons | 1-4 or mouse wheel |
| Show the objective | Tab |
| Pause | Esc |

| ID | Priority | Requirement |
|---|---|---|
| UI-1 | Must | Main menu, pause menu, settings, death screen and ending with the final time, deaths and credits. The pause menu leads back to the main menu and says whether the game is saved. The main menu stands before the nave by torchlight; each time the torches sink, a hooded figure is standing nearer. It works with mouse or keyboard. |
| UI-2 | Must | Holding Ctrl to crouch must not set off browser shortcuts. The game runs in full screen, where Chrome and Edge let it keep Ctrl+W. Browsers without this ask before closing the tab, and C also crouches. |
| UI-3 | Must | The game starts with a click, which browsers require for sound and mouse capture. Losing mouse capture or switching tabs pauses the game. |
| UI-4 | Must | Settings: mouse sensitivity, raw mouse (on at first), field of view, brightness, volume, graphics quality, reduced gore, view bobbing, the run's timer (shown at first) and the FPS counter (hidden at first), and the player's name. One button puts everything but the name back to its default. |
| UI-5 | Must | Accessibility: subtitles with speaker or sound direction, controls that can be reassigned, and switches for camera shake and flashing. |
| UI-12 | Must | Every key and mouse button but Esc and the wheel can be changed in the controls panel, from the main or the pause menu. A key that is already taken swaps places, so no action is ever left without one. The choice stays in the browser between visits, all hints and the weapon list name the chosen keys, and one button brings back the default. The buttons for thumbs stay as they are. |
| UI-13 | Must | A program can play at the address `?ai`: with words, for language models, or with numbers and rewards, for training. It gets data instead of pictures, only about enemies in sight or fighting close by and things already seen, and the way to the next goal. Time stands still between commands. Practice games with the same seed and moves are identical, are not saved and do not count. Its name, save and best run are kept apart from those of people. See `wiki/AI-players.md`. |
| UI-14 | Should | The wiki can be read from the main and the pause menu. It is made from the files in `wiki/`, so it never differs from them, and what gives away the final fight stays hidden until asked for. |
| UI-7 | Must | A list on the right of the screen shows the full silhouette of each weapon found, its key and its ammunition, which one is in hand, and the bandages and lantern. It can be switched off with the rest of the display. |
| UI-8 | Must | Playable by touch on a phone held sideways. The left thumb walks, the right thumb looks and presses buttons for attack, block or aim, dash, jump, shove, crouch, reload and use, and weapons, bandages and the lantern are tapped at the top. All hints name the buttons instead of keys. Revolver bullets that pass within 15 cm still hit. The picture is drawn smaller on phones that cannot keep up. |
| UI-6 | Must | A content warning for graphic violence and flashing lights appears before the menu. |
| UI-9 | Must | Nobody goes in without a name of 1-20 characters, asked for before the first game. The page says that everyone can see it. No two players can have the same name, whatever its capitals and spaces: a taken one is refused, and whoever loses theirs is asked for another and keeps their best run. |
| UI-11 | Must | Each new game asks for normal or hardcore, which stays until the game ends. In hardcore the player takes 50% more damage, enemies have 50% more health (the High Priest three times as much), and steps are heard 40% farther away. Monsters hear shots as before, or one shot would empty the ossuary. Running past the guardroom still rouses nobody. |
| UI-10 | Must | A leaderboard in the menu shows everyone's best run: the furthest stage reached or the escape, then the time it took, and the deaths. Pointing at a time, or tapping it, shows how long each stage took and the day the run was recorded. Under each name stands whether the run was played on a PC or on a mobile, and whether it was hardcore. AI players have a tab and a ranking of their own. Time stops while paused. Only games begun in the Cells count. It shows the first 100, and the player's own row wherever it is. |

## 8. Technical

| ID | Priority | Requirement |
|---|---|---|
| TE-1 | Must | Runs in current desktop Chrome, Edge and Firefox, and in Chrome on Android and Safari on iPhone, using WebGL 2. Shows a clear message on unsupported devices. |
| TE-2 | Must | At 1080p: 60 fps on a GTX 1060-class graphics card, and 30 fps on integrated laptop graphics at low quality. On phones the picture adapts between 270 and 600 lines to stay near 60 fps, and the lantern's shadows are renewed at every third frame. |
| TE-8 | Must | Slow frames never turn the view by themselves: false jumps the browser reports as mouse movement are ignored, and so is whatever the mouse did while the picture stood still for over a quarter of a second. Enemies and effects are prepared for drawing before the menu opens, so the first one does not freeze the game. |
| TE-3 | Must | Loads at most 30 MB before play starts and 100 MB in total. Later stages load in the background. |
| TE-4 | Must | No account. Saves and settings stay in the browser. The game plays without a server; only the leaderboard needs one, which keeps names, best runs with their stage times, day, device (PC, mobile or AI) and difficulty, and nothing else. A run that could not be sent is sent at the next visit. A missing or damaged save starts a new game instead of crashing. |
| TE-5 | Must | Weapon, enemy and pickup numbers live in one data file, so balance can change without touching game logic. |
| TE-6 | Must | Combat rules (damage, stamina, severing, ammunition) have automated tests that run without graphics. |
| TE-7 | Should | At most 2 lights cast moving shadows at once. |

**Stack:** Three.js, TypeScript and Vite. No physics engine: Three.js add-ons handle collision with the temple, and severed limbs follow simple arcs. Add one only if that looks wrong in play.

## 9. Assets

| ID | Priority | Requirement |
|---|---|---|
| AS-1 | Must | Only licences that allow use in a public, possibly commercial, game: CC0 preferred, CC-BY accepted. No non-commercial licences. |
| AS-2 | Must | Every asset is recorded with its source, author and licence. Credits are shown in the game. |
| AS-3 | Must | Mixed packs are unified by low-resolution textures, a limited colour palette, fog, film grain and a reduced rendering resolution. |
| AS-5 | Must | The temple's textures and decoration are made in code. Each area has its own look, and decoration never blocks movement or shots. The standing temple stays under 60,000 triangles. |
| AS-4 | Must | Human enemies share one skeleton, so animations and severing work for all of them. |

A browser game sends its asset files to every player. Check that a licence allows this, since some free sources permit use in games but not sharing the raw files.

## 10. Risks

| Risk | Response |
|---|---|
| Free packs may lack 1920s cultists, monsters or first-person weapon animations. This is the biggest risk. | Test it in milestone 1. Fallbacks: robes and masks over generic characters, then buying a few key assets. |
| Full gore is hard with models not built for it. | Hide the limb on the body, cover the wound with a cap, and spawn a separate limb. Low-poly art makes this convincing. |
| First-person melee can feel weightless. | Settle combat feel in one test room before building the temple. |
| Lighting and gore may be too slow in a browser. | Measure from milestone 1 on both target machines. |

## 11. Not in the first version

Multiplayer, gamepad, difficulty levels, crafting, skill upgrades, inventory management, full stealth, random layouts, voiced dialogue, multiple endings, and extra weapons such as a rifle or thrown fire.

## 12. Milestones

1. **Combat room:** one plain room, the axe and revolver, one cultist from a free pack, with blocking, parrying and dismemberment. *Continue only if the fight is fun and the assets work.*
2. **Full combat:** all weapons and regular enemies, still in test rooms.
3. **Playable temple:** all seven stages in rough form, from start to escape.
4. **Horror and art:** final lighting, sound, models and story notes.
5. **Finish:** balance, performance, accessibility and testing in all browsers.

## 13. Done when

- Five people who have never played finish it, or fail for reasons they consider fair.
- Their typical completion time is 20-30 minutes, not counting repeated attempts.
- Most can say afterwards who the priest was and why the cult let them fight.
- Every weapon is used by most of them, and most run out of ammunition at least once.
- No crashes or blocked progress in a full playthrough on each supported browser.
- All *Must* requirements are met.

## 14. Open questions

Each has a default, so neither blocks milestone 1.

| # | Question | Default |
|---|---|---|
| 1 | Will it be sold, or released free? | Free, with licences that keep selling possible |
| 2 | Which languages? | English only |

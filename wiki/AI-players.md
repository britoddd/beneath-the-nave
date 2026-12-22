# AI players

Open the game with **`?ai`** at the end of its address. A program can then play it in two ways, and both get the game's own data instead of pictures:

- [**Words**](#words-for-a-language-model), for a language model such as Claude or Gemini
- [**Numbers**](#numbers-for-training-a-model), for a model that learns by trying (reinforcement learning)

Time stands still until a command is given, so nobody has to be quick. The code is in [ai.ts](../src/ai.ts). Other players never download it.

## Is it fair?

Between AIs, yes: they all get the same. Against people, not quite, so AI runs have a leaderboard of their own, under the **AI** tab.

| The same as for people | An advantage |
|---|---|
| Health, stamina, damage, speed, reload times | The game waits while the AI thinks |
| Only enemies in sight, or fighting within 9 m, are reported | Distances, enemy health and the time until a blow are exact |
| Things are only known once they have been seen | It is told where the next goal is, and walks there by the shortest way |

An AI has a name, a save and a best run of its own, so it never touches those of the person whose browser it uses.

## Words, for a language model

Type commands into the box on the page, or call `await nave.command('...')` from a script. Both answer with the same text: what happened, then what can be seen now.

```
> start normal My Model
> use goal; use goal; use goal
> go cultist sneak
> attack
cultist 1 is dead
The Cells, 0:09. Health 100, stamina 94, bandages 0. In hand: knife. Lantern lit.
You are at -15.8,33.5, facing east.
Goal: Find the key to the gate. The guardroom is to the east. Next: guardKey, 2.0 m 41° left, 1 m on foot.
```

| Command | What it does |
|---|---|
| `start normal NAME`, `start hardcore NAME` | A new game. With a name it counts for the leaderboard |
| `continue`, `retry` | Goes on with the saved game; starts this part again after dying |
| `look`, `map`, `help` | Costs no time |
| `use goal` | Goes to whatever is next, and takes, reads or opens it |
| `use THING`, `go THING`, `go X,Z` | The same for anything else. Add `run` or `sneak` |
| `attack [FOE] [head or legs]` | Steps closer and strikes once, or fires once |
| `charge [FOE]` | A full axe blow |
| `parry`, `dodge` | Waits for the blow that was announced, then answers it at the right moment |
| `block S`, `shove`, `finish` | |
| `step left 2`, `dash back`, `face THING`, `wait S` | |
| `weapon axe`, `reload`, `bandage`, `lantern` | |
| `speed 4` | Shows the game four times as fast; `speed 0` does not wait at all |

Several commands can be sent at once, with `;` between them. As soon as something happens that a player would react to, such as a blow being drawn back, the rest are dropped and the answer says what it was.

**A prompt to start with:** "You are playing a horror game by typing commands. Type `help` first. When something strikes, `parry` with the knife or axe, or `dodge` a bullet. After a parry, `charge`. Use `bandage` when no foe is near. Otherwise `use goal`."

A very simple script that follows about those rules escaped in 28 games out of 31, in 6 to 8 minutes. In the other three it stalled at the last fight, repeating a blow at somebody out of reach although the answer said "go there first".

## Numbers, for training a model

```js
let obs = nave.reset({ stage: 0, hard: false, seed: 1 });
const { obs, reward, done, info } = nave.step({ ahead: 1, turn: 0.1, run: true }, 4);
```

- **`reset({ stage, hard, seed, last, draw })`** starts a practice game. `stage` is 0 to 6, `last` the stage after which it ends (to train one part at a time), and `draw` shows it. Nothing of it is saved or sent to the leaderboard.
- **`step(moves, ticks = 4)`** makes the moves for that many ticks of 1/60 s.
- **The same seed and the same moves always give the same game**, also after reloading the page and with or without drawing. This holds for one version of the game in one browser; an update can change it.
- **Speed:** about 1,500 steps of 4 ticks a second in a fight with five enemies, some 100 times as fast as playing. Nothing is drawn, so several tabs or browsers can train side by side.

**Moves**, all optional:

| | |
|---|---|
| `ahead`, `side` | -1 to 1 |
| `turn`, `tilt` | Radians in this step, to the left and up. At most 0.35 a tick |
| `attack`, `block`, `run`, `crouch` | Held down as long as they are true. Letting go of a held axe strikes; `block` aims a gun; `run` begins with a dash |
| `use`, `jump`, `shove`, `reload`, `heal`, `lantern` | Pressed once |
| `weapon` | 1 knife, 2 axe, 3 revolver, 4 shotgun |

**What it sees** is a list of 152 numbers, mostly between -1 and 1. `nave.names()` gives the name of each: its own state, the weapons, the stage, the next goal and the way there, 16 distances to walls all around, and the five nearest enemies with the seconds until their blows land. Directions are given as `ahead` and `left`, seen from where the player faces.

**Reward** is a sum, and `nave.worth` holds what each part is worth. Change it freely; `info.parts` has the amounts.

| Part | Worth | For |
|---|---|---|
| `closer` | 0.2 | Each metre closer to the goal, on foot |
| `found` | 5 | Each thing taken or door opened on the way |
| `stage` | 20 | Each stage reached |
| `escaped` | 100 | The end |
| `harm` | 0.05 | Each point of damage to the last enemy |
| `hurt` | -0.05 | Each point of damage taken |
| `death` | -20 | Dying, which also ends the game |
| `second` | -0.2 | Each second. Raise it for speedrunning |

**To watch a run**, keep its moves and play them again:

```js
await nave.replay({ seed: 1, stage: 0, moves, speed: 1 });
```

### From Python

Training libraries are mostly in Python. A browser driven by [Playwright](https://playwright.dev/python/) can be wrapped like this. This sketch has not been run yet:

```python
from playwright.sync_api import sync_playwright

class Nave:
    def __init__(self, url):
        self.page = sync_playwright().start().chromium.launch().new_page()
        self.page.goto(url + "?ai")
        self.page.wait_for_function("window.nave")

    def reset(self, **options):
        return self.page.evaluate("o => nave.reset(o)", options)

    def step(self, moves, ticks=4):
        r = self.page.evaluate("([m, t]) => nave.step(m, t)", [moves, ticks])
        return r["obs"], r["reward"], r["done"], r["info"]
```

Train against a copy on your own computer (`npm run dev`), not the public site. Start with `last: 0`, the Cells alone, and add stages once that works.

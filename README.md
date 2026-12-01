[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/ovokai/survival-game-20261130-v2/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/ovokai/survival-game-20261130-v2/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200)

# Ash: Survive the Long Night

A complete original survival game for the [make.fun bounty](https://make.fun/c/best-survival-game-20261130-2200) — wanderer Ash, a forest clearing, and a 150-second day/night cycle. Gather by day, build by dusk, survive the gloomhounds by night. Survive 3 days to win.

![Gameplay screenshot](game/screenshot.png)

## Play it

```sh
node main.ts        # regenerates game/index.html (deterministic, zero deps)
```

Then open `game/index.html` in a desktop browser. One static file, zero network requests, keyboard + mouse.

## Controls

- **WASD / arrows** — move
- **Click** — gather the nearest resource / strike a gloomhound
- **1** — build campfire (5 wood + 3 stone)
- **2** — build spike wall (4 wood + 2 fiber)
- **3** — cook a meal at a campfire (2 berries)
- **E** — eat berries · **F** — eat a cooked meal · **M** — mute · **R** — restart after game over

## Systems

- **Day/night**: 150-second cycle (day → dusk → night → dawn) with a sun/moon dial; hounds only hunt at night.
- **Health + hunger**: hunger drains constantly; starving drains health; standing by a campfire slowly restores health.
- **6-slot backpack**: wood, stone, berries, fiber, cooked meals.
- **Gathering**: trees, rocks, berry bushes, tall grass — resources regrow after a while.
- **Building**: campfires give light, warmth and a cooking spot; spike walls bleed hounds that touch them.
- **Cooking**: 2 berries at a campfire become a meal (+48 food, +12 health).
- **Threats**: gloomhounds with glowing eyes stalk out of the dark; rain rolls in with lightning and synthesized thunder.
- **Sound**: every effect (chop, pickup, cooking, thunder, growls) is synthesized live with WebAudio — no audio files.

See [dossier.md](dossier.md) for the full design notes.

## Tech notes

- `main.ts` is the entrypoint: it generates the whole game (`game/index.html`) from scratch with only the Node.js standard library. No dependencies, no timestamps, fixed seed — run it twice and the output is byte-identical.
- The game is a single self-contained HTML file: canvas rendering, in-canvas HUD, no external assets.

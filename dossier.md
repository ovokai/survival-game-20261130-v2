# Dossier — Ash: Survive the Long Night

## What it is

A complete, original, single-file browser survival game. You are Ash, a
wanderer in a forest clearing. Each day lasts 150 seconds. Survive 3 days.

## The loop

1. **Day — gather.** Click trees (wood), rocks (stone), berry bushes
   (berries) and tall grass (fiber). Everything goes into a 6-slot backpack.
   Resources regrow after ~25 seconds.
2. **Dusk — build.** Spend wood + stone on a campfire (light, warmth, a
   cooking spot) and wood + fiber on spike walls (they bleed anything that
   touches them).
3. **Night — survive.** Gloomhounds with glowing red eyes stalk out of the
   dark and chase you. Click to strike them, or let the spike walls and the
   campfire's light do the work. Standing near the fire slowly heals you.
4. **Eat or starve.** Hunger drains the whole time; at zero, health drains.
   Eat berries raw (+16 food) or cook 2 berries into a meal at a campfire
   (+48 food, +12 health).

## Weather and sound

Rain can roll in at any time, with lightning flashes and thunder that arrives
a beat late. Every sound — chopping, pickups, eating, cooking, hound growls,
thunder, victory — is synthesized live with WebAudio. There are no audio
files and no network requests at all.

## Win / lose

- **Win:** live to the dawn of day 4 (survive 3 full days).
- **Lose:** health reaches zero — starved, or mauled by a hound. Press R to
  wander again.

## Controls

WASD / arrows move · click gather or strike · 1 campfire · 2 spike wall ·
3 cook meal · E eat berry · F eat meal · M mute · R restart.

## Originality and build

Every line of code was written by hand in this session for this competition:
the generator (`main.ts`, Node.js standard library only) emits the game as
one self-contained `game/index.html`. The world layout comes from a fixed
seed, so the output is byte-identical on every run. The screenshot
(`game/screenshot.png`) was captured from the game itself in its staged
dusk scene (`?shot=1`): night falling, stocked backpack, campfire and spike
walls built, a gloomhound closing in, rain falling.

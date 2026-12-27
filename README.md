# Bridge Gym

A cozy solo Contract Bridge web game built with Three.js, Sculta, and Bun. Play against a data-driven roster of club regulars on both phone and laptop.

Play live on GitHub Pages at [hulkholden.github.io/bridge-gym](https://hulkholden.github.io/bridge-gym/).

## Running locally

```sh
bun install --frozen-lockfile
bun run dev
```

Open `http://localhost:3000/`. Run `bun run build` to produce the standalone static bundle in `dist/` (uses relative `./` asset paths for GitHub Pages).

## Features

- **Flexible Match Setup:** Pick your Partner (North) and Opponents (West & East), choose **Single Hand**, **Chicago (4-Hand)**, or **Rubber Bridge**, and set global bot difficulty (**Easy / Club / Hard**) independently of bot personalities.
- **Pluggable Bidding Systems:** Switch between **Acol** (4-card majors, 12–14 NT) and **Standard American / SAYC** (5-card majors, 15–17 NT) in Settings, with plain-English bid tooltips.
- **Relaxed Coaching & Mobile QoL:** Toggleable Hints, Undo, "Always Declare for Your Team" (default on), Two-Tap phone safeguard, Last Trick peek, Claim remaining tricks, Auto-play forced singletons, 4-Color Suits, and Jumbo High-Contrast cards.
- **3D Cozy Club Vignette:** Modeled in Sculta (`models/table-scene.sculta` → `public/assets/table-scene.glb`), orbiting in menus and between hands before swooping into a crisp top-down view during play.
- **Subtle SFX Bundle:** Sound effects live in `resources/sfx/` and pack into a single binary `public/assets/sfx-bundle.bin` via `bun run build:sfx`.
- **LocalStorage Stats:** Tracks hands played, matches won, declarer/defense success rates, per-bot partner & opponent records, streaks, slams, and a 20-hand history log.

## Adding new bots

Bots are 100% data-driven in `src/data/bots.ts`. Append a new `BotProfile` entry to `BOT_CATALOG` — table selectors, bidding/lead personality traits, table banter, and per-bot stats wire up automatically.

## Publishing to GitHub Pages

The [Pages workflow](.github/workflows/pages.yml) typechecks, runs tests, builds `dist/`, and deploys whenever you push a tag matching `v*`:

```sh
git tag -a v0.1.0 -m "Release v0.1.0"
git push origin refs/tags/v0.1.0
```

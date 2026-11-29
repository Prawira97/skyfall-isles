# skyfall-isles

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/Prawira97/skyfall-isles/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/Prawira97/skyfall-isles/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

A 3D voxel sandbox of floating isles where gravity flips every forty seconds and you fall up to build on the underside — collect all six sky-shards, top and bottom.

## Run it

```
node serve.ts
```

Then open http://localhost:8080 and click to play. A desktop browser with WebGL and a mouse is all it needs: plain static files, no build step and no network request at runtime.

- **W A S D** walk · **mouse** look (pointer lock) · **Space** jump
- **Left click** mine · **right click** place · **1–6** pick a block
- **R** restart · **Esc** pause · **M** mute
- **Flip pads** turn gravity early; every 40 seconds it turns by itself

The HUD keeps the run honest: shard pips with how many are still **above** and **under**, the current gravity arrow, a countdown that turns rose and ticks a warning for the last six seconds before a turn, and your altitude. The end screen adds the number of flips it took, so a run reads back as a story rather than a score.

## Screenshots

| | |
|---|---|
| ![Title screen](screenshots/1-cover.jpg) | ![Playing](screenshots/2-play.jpg) |
| ![Gravity flipped](screenshots/3-twist.jpg) | ![All six shards](screenshots/4-end.jpg) |

Each frame is a real render staged by `?shot=start|play|twist|end&seed=7`; `shots.json` lists the scene behind each file.

## Checks

```
node tools/playtest.mjs   # plays the game in headless Chrome through real input events
node tools/capture.mjs    # re-shoots the four screenshots from the staged scenes
```

Both talk to a Chrome started with `--remote-debugging-port=9333` while `node serve.ts` serves `game/`.

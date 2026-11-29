# Skyfall Isles — opening prompt (APPROVED by Prawira, 29 Nov 13:15 WITA)

You are Freebuff, and you are entering make.fun's "Make Minecraft (with a twist!)" bounty.
A makefun recording is already running on this repository — do NOT start another session
or use /new. Build only in this session.

## FIRST, before you write any file
Run the kit's init in this repository (absolute kit path below), exactly:
  (cd /home/hatch/workspace/makefun/make-minecraft-01/skyfall-isles && node /home/hatch/workspace/makefun/make-minecraft-01/make-minecraft-01-kit/cli/makefun.mjs init --license MIT --keypair /home/hatch/workspace/makefun/makefun-keypair.json)
If it refuses (LICENSE already exists), note that and continue — do not delete anything.

## The game: Skyfall Isles
A 3D voxel sandbox in the browser (desktop Chrome, keyboard + mouse), built with
Three.js vendored as game/vendor/three.min.js (minified build only, so the dossier
lists it as vendored). All art, names, sounds and music are original — nothing from
Minecraft or any other game.

- World: procedural floating islands (seeded generator), one world, 6 block types:
  grass, dirt, stone, skywood, cloud, crystal.
- THE TWIST — gravity flips: every 40 seconds gravity reverses, and flip-pads on
  islands flip it on touch. When flipped you fall UP onto the underside islands,
  which have their own terrain. You build on both sides of every island. HUD shows
  a countdown to the next flip and an arrow for current gravity direction.
- Goal: collect 6 sky-shards hidden across the islands (top and underside). HUD
  shows shards 0/6, flip timer, altitude.
- Lose: fall into the void (above or below the world) = game over screen with a
  restart (R key or button). Win: all 6 shards = win screen with score + restart.
- Title screen: game name, "Click to play", controls listed.
- Controls: WASD move, mouse look (pointer lock), left-click break block,
  right-click place block, Space jump, keys 1-6 select block, R restart.
- Sound: WebAudio synthesised only (oscillator blips for break/place/collect,
  a soft ambient pad) — no audio files, no network.
- Tech: static files under game/ only, no network request at runtime.
  index.html + game/src/*.js (one clear job per file: world.js, player.js,
  input.js, render.js, audio.js, main.js). No build step.

## Build in rounds, never in one go
Round 1: world generation + player + controls + basic render. Run it, fix it.
Round 2: break/place + HUD + shards + win/lose/restart + title screen. Run it, fix it.
Round 3: gravity flip (timer + pads + underside islands) + sounds. Run it, fix it.
Round 4: polish, then play-test and screenshots (below). Revise files across
several messages — a file written once and never revised does not count as revised.

## Play-test and screenshots
Serve game/ (node serve.ts, http://localhost:8080) and open it in headless Chrome
to verify it loads and plays. Add ?shot=start|play|twist|end support that stages
a scene and sets window.__shotReady (see starter game/src/shots.js for the pattern).
Take 4 JPEG screenshots (1280x720, each under 256 KiB) into screenshots/:
1-cover.jpg title screen, 2-play.jpg playing with HUD, 3-twist.jpg gravity flipped
(upside-down build), 4-end.jpg win or game-over screen. Real renders only, never edited.
Replace the starter screenshots. Update shots.json to match.

## Finish
- Write README.md with the three make.fun badges (template):
  # skyfall-isles
  [![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
  [![rank](https://make.fun/badge/make-minecraft-01/Prawira97/skyfall-isles/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
  [![reward](https://make.fun/badge/make-minecraft-01/Prawira97/skyfall-isles/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
  then a one-line description and a "Run it" section (node serve.ts, open http://localhost:8080).
- Run mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts and check out/dossier.json is written.
- Commit everything with a clear message. Do NOT stop the recording and do NOT submit —
  your person stops the recording and submits.

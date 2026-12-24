# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Masaüstü Ralli is a multiplayer toy-car racing game for an office network. One Node process serves the static files and runs the races over WebSocket; the client is plain ES modules and Canvas 2D. There is no build step, framework, database or linter, and `ws` is the only dependency. The README lists this as a feature, so keep it that way.

User-facing text, server log lines and docs are in Azerbaijani. Code comments, test names and commit messages are in English.

## Commands

Needs Node.js 20 or newer.

```bash
npm install
npm start                    # http://localhost:5050, set PORT to change it
npm run dev                  # restarts when server/ or shared/ changes; for public/ just reload the page
npm test                     # everything, about 7 seconds
node --test test/sim.test.js                                   # one file
node --test --test-name-pattern="knockout" test/sim.test.js    # one test by name
```

Rooms live in memory, so every restart, including the ones from `npm run dev`, closes all open rooms.

## Architecture

### One simulation, run on both sides

`stepWorld` in `shared/sim.js` is the whole game in fixed steps of 1/60 s. The server runs it with authority. Every browser runs the same code with `authority: false` to predict movement, which skips what only the server may decide: lap progress, picking up and using items, item hits, the reset key, passing the bomb and the mode rules.

The path of one input:

1. `Race.step` in `public/js/session.js` reads the controls, applies them at once, sends `[seq, steer * 100, keys]` and keeps a copy in `pending`.
2. `Room.nextInput` in `server/room.js` plays one numbered input per tick. If it has not arrived, the last one is repeated and the number still counts as played.
3. Every second tick the room sends `packWorld` together with `a`, the last input number it played for that player.
4. `Race.reconcile` takes the snapshot as the truth, replays the inputs after `a` and hides the remaining difference in an offset that fades out.

What this means for changes:

- A new car field that affects movement must be added to the `RAW`, `TWO` or `FOUR` list next to `packWorld`. If it is missing, browsers predict with an old value and drift away from the server without any error. A test in `sim.test.js` names the missing field; one that only the server needs goes into `serverOnly` there. If the renderer needs the field, add it to `Session.poses` too.
- `shared/` runs in Node and in the browser, so it cannot use Node or DOM APIs. Each side builds the track for itself from a seed and the results must match, so `shared/tracks.js` cannot use `Math.random`.
- Events from `stepWorld` go one of two ways. The ones in `LOCAL_EVENTS` (`server/room.js`) are predicted by the browser, never sent, and handled by `localEvent` in `public/js/main.js`. All others are sent and handled by `serverEvent`.
- `server/hub.js` accepts key bits only as `int(keys, 0, 31)`. With a new bit, widen the range, or the server silently drops every input that contains it.

### Server

`start.js` is the entry point, `index.js` serves files and starts the `Hub`, `hub.js` owns sockets, players, the room list and the clock, and `room.js` is one lobby with its race.

- All state is in one process, which is why PM2 must stay at `instances: 1`. Only best laps are saved, in `data/records.json` (gitignored).
- `Hub.run` is a single timer loop for all rooms. It stops when nobody is racing.
- A player is identified by a token in the tab's `sessionStorage`. After a lost connection the seat is kept for 25 seconds while a bot drives the car (`takeOver`, `takeSeat`), and that car can no longer set a record in that race (`car.helped`).
- Messages are `{ t: type, ... }`, except the input array above. Messages from clients are handled in `Hub.welcome` and `Hub.handle`, messages from the server in the `on` object in `public/js/main.js`. Nothing from a client is trusted: numbers go through `int()`, options are looked up in `shared/catalog.js`, bad values are ignored. A client message over 1 KB closes the connection.
- `resolveFile` in `index.js` serves only `public/` and `shared/`, and only the extensions in `TYPES`. A new asset type returns 404 until it is listed there.

### Client

- Browser modules import `../../shared/...`. The path works both as a URL and on disk, so the tests import client modules directly in Node. Keep `session.js`, `meter.js`, `bake.js` and `cars.js` free of DOM access at load time; the last two and `input.js` get a small fake page from their tests.
- `main.js` connects the socket (`Net`), the session, the renderer (`View`) and the menus (`ui.js`). A session is either `Race`, online and predicted, or `Demo`, a local world with bots that runs behind the menu.
- Apart from the fonts and `icon.svg` there are no asset files: all pictures and sounds are made in code. Expensive drawing happens once: `paintTiles` paints the track in tiles, a few milliseconds per frame, `CarSprites` keeps every car at 64 angles, name tags are cached canvases. A frame mostly copies these pictures, which keeps weak computers smooth, so paint new art into a cached canvas and not in every frame.
- `paintTile` in `bake.js` paints the whole ground again for every tile and skips only what is far away. So everything in it must come out the same each time (random numbers only from the `rng` argument), and a prop that reaches further than its size, height and 80 units is cut off at a tile edge.
- Pictures with a blurred shadow go through `softCanvas` in `paint.js`. Painted directly, several of them at once come out broken on some graphics cards.
- Prop painters in `props.js` must take randomness only from their `rng` argument. Tall props are painted twice, into the track and as a cut-out that covers cars behind them, and the two must look the same.
- Names and other text from players go through `textContent`, never `innerHTML`.

## Adding content

These places have to agree with each other:

| To add | Change |
| --- | --- |
| Track | `DEFS` in `shared/tracks.js`, `THEMES` in `public/js/bake.js`; with `edge: 'wall'` also the wall colour in `border` in `bake.js` |
| Prop | `PROPS` in `shared/tracks.js`, a painter with the same key in `PAINT` in `public/js/props.js` |
| Car | `CARS` in `shared/catalog.js` and `MODELS` in `public/js/cars.js`, matched by position |
| Item | `ITEM`, `useItem` and `rollItem` in `shared/sim.js`; `ITEM_NAMES` and `ITEM_ART` in `public/js/icons.js`; `ITEM_HELP` in `public/js/ui.js`; the sound in `serverEvent` in `public/js/main.js` |
| Mode | `MODES` in `shared/catalog.js`; `RULES` and `standings` in `shared/sim.js`; `Room.setOpts`, which ties bomb mode to the arena track; `updateHud` and `showResults` in `public/js/ui.js` |
| Room option | a list in `shared/catalog.js`, `Room.setOpts`, `buildLobby` and `showRoom` in `public/js/ui.js` |

Props are scattered in one seeded sequence, so changing a track's `pts`, `width`, `seed` or `scatter` moves its other props as well.

## Tests

- `netcode.test.js` connects a real `Room` to a real browser `Race` over a simulated slow line on a virtual clock. Run it after changes to `sim.js`, `session.js` or input handling. It drives one car without rivals or items, so prediction of those is not covered.
- `sim.test.js` runs whole bot races with a seeded generator. New circuits in `DEFS` are tested automatically: the road stays on the desk, props stay off the road, bots reach the finish.
- `server.test.js` starts a real server on a free port, without a records file.
- `bake.test.js`, `cars.test.js` and `input.test.js` run browser code against a small fake page. They check what is done and when, not how it looks: after changes to drawing or layout look at a real race, also in a narrow window and with touch emulation.

## Stutter reports

After every race the server logs whether hitches came from a player's computer, the network or the server itself (`Meter` in `public/js/meter.js`, `Stalls` in `server/stalls.js`). The README section "Oyun tutulursa" explains how to read these lines.

## Deploy

PM2 on a Linux server over plain HTTP; the steps are in `docs/DEPLOY.md`. A restart ends all running races. Change the port in the local `ecosystem.config.cjs`, because every deploy overwrites the copy on the server. The `data/` folder on the server holds the records and must not be deleted.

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

`stepWorld` in `shared/sim.js` is the whole game in fixed steps of 1/60 s. The server runs it with authority. Every browser runs the same code with `authority: false` to predict movement, which skips what only the server may decide: lap progress, picking up and using items, item hits, the reset key, passing the bomb, goals, when the cat strikes or the phone rings, and the mode rules.

The path of one input:

1. `Race.step` in `public/js/session.js` reads the controls, applies them at once, sends `[seq, steer * 100, keys]` and keeps a copy in `pending`.
2. `Room.nextInput` in `server/room.js` plays one numbered input per tick. If it has not arrived, the last one is repeated and the number still counts as played.
3. Every second tick the room sends `packWorld` together with `a`, the last input number it played for that player.
4. `Race.reconcile` takes the snapshot as the truth, replays the inputs after `a` and hides the remaining difference in an offset that fades out.

What this means for changes:

- A new car field that affects movement must be added to the `RAW`, `TWO` or `FOUR` list next to `packWorld`. If it is missing, browsers predict with an old value and drift away from the server without any error. A test in `sim.test.js` names the missing field; one that only the server needs goes into `serverOnly` there. If the renderer needs the field, add it to `Session.poses` too.
- `shared/` runs in Node and in the browser, so it cannot use Node or DOM APIs. Each side builds the track for itself from a seed and the results must match, so `shared/tracks.js` cannot use `Math.random`.
- Events from `stepWorld` go one of two ways. The ones in `LOCAL_EVENTS` (`server/room.js`) are predicted by the browser, never sent, and handled by `localEvent` in `public/js/main.js`. All others are sent and handled by `serverEvent`.
- Whatever puts a car somewhere else at once has to reach `Race.jump` in the browser, as `swap` does. Without it a jump of less than 260 units is shown as a slide across the table.
- `server/hub.js` accepts key bits only as `int(keys, 0, 31)`. With a new bit, widen the range, or the server silently drops every input that contains it.

### Server

`start.js` is the entry point, `index.js` serves files and starts the `Hub`, `hub.js` owns sockets, players, the room list and the clock, and `room.js` is one lobby with its race.

- All state is in one process, which is why PM2 must stay at `instances: 1`. What outlives a restart is the `office`, `{ records, daily, week }`: three `Store`s, each with a JSON file in `data/` (gitignored). People are known by their name there. The day and the week follow the local time of the server; tests set `now`.
- The limit `clients` counts seats (`Hub.players`, also those kept after a lost connection), not sockets. Without a free seat `Hub.knock` puts the socket into `queue`; a player goes only through `Hub.remove`, followed by `admit()`. `Hub.wake` takes seats from idle front pages, only while somebody waits.
- `Hub.run` is a single timer loop for all rooms. It stops when no room is `busy`, which means racing or between two races of a cup.
- `Room.start` decides who drives, `Room.begin(roster)` starts the race. A roster row holds what does not change during a race: name, car, colour (of the team, if there are teams), `team`, `crown`.
- A room has `players` and `screens`. A screen is a television: it gets everything and drives nothing. `audience()` is both. A player with `pad` looks at the television and uses the phone as a controller.
- A player is identified by a token in the tab's `sessionStorage`. After a lost connection the seat is kept for 25 seconds while a bot drives the car (`takeOver`, `takeSeat`). The same happens while the boss key hides the game (`away`, `Room.hide`). Whoever came first leads the room and gets it back together with the seat (`fixHost`). `car.led` counts the seconds with a bot at the wheel: after the first one the car can no longer set a record in that race, with half of the race it gets no points for the week.
- Messages are `{ t: type, ... }`, except the input array above. Messages from clients are handled in `Hub.welcome` and `Hub.handle`, messages from the server in the `on` object in `public/js/main.js`. Nothing from a client is trusted: numbers go through `int()`, options are looked up in `shared/catalog.js`, bad values are ignored. A client message over 1 KB closes the connection.
- `addressOf` in `hub.js` believes `X-Forwarded-For` only from a proxy on the same computer. The limits per address, for sockets and for wrong room codes, depend on it. A room with `opts.hidden` is left out of `list()` and `quick`, and gets a new code when it is hidden, because the old one was public.
- `resolveFile` in `index.js` serves only `public/` and `shared/`, and only the extensions in `TYPES`. A new asset type returns 404 until it is listed there.

### Client

- Browser modules import `../../shared/...`. The path works both as a URL and on disk, so the tests import client modules directly in Node. Keep `session.js`, `meter.js`, `director.js`, `qr.js`, `net.js`, `bake.js` and `cars.js` free of DOM access at load time; the last three and `input.js` get a small fake page from their tests.
- `main.js` connects the socket (`Net`), the session, the renderer (`View`) and the menus (`ui.js`). A session is either `Race`, online and predicted, or `Demo`, a local world with bots that runs behind the menu. `document.body.dataset.screen` says which screen is shown, the classes of `body` say what kind of page this is: `tv`, `whole` (the television shows the entire track instead of following a car), `remote` (the phone is a controller), `solo` (race of the day), `unarmed` (no items). `arrange` in `main.js` sets the first three.
- Apart from the fonts and `icon.svg` there are no asset files: all pictures and sounds are made in code. Expensive drawing happens once: `paintTiles` paints the track in tiles, a few milliseconds per frame, `CarSprites` keeps every car at 64 angles, name tags are cached canvases. A frame mostly copies these pictures, which keeps weak computers smooth, so paint new art into a cached canvas and not in every frame. If a big picture is needed at some moment of the race, add it to `View.prepare`, which paints such things before the start.
- `paintTile` in `bake.js` paints the whole ground again for every tile and skips only what is far away. So everything in it must come out the same each time (random numbers only from the `rng` argument), and a prop that reaches further than its size, height and 80 units is cut off at a tile edge.
- Pictures with a blurred shadow go through `softCanvas` in `paint.js`. Painted directly, several of them at once come out broken on some graphics cards.
- Prop painters in `props.js` must take randomness only from their `rng` argument. Tall props are painted twice, into the track and as a cut-out that covers cars behind them, and the two must look the same.
- Names and other text from players go through `textContent`, never `innerHTML`. A page finds its own rows in the tables by the name, so `cleanName` in `shared/catalog.js` cleans it on both sides. Swear words (`shared/rude.js`) leave an empty name; a new word there needs a look at decent names that contain it.
- The results lie over the page. Open and close them only with `cover` in `ui.js`: it also takes the page below away from the keyboard. On a television everything has to fit, nobody can scroll there: look at 5, 8 and 12 cars.

## Adding content

These places have to agree with each other:

| To add | Change |
| --- | --- |
| Track | `DEFS` in `shared/tracks.js`, `THEMES` in `public/js/bake.js` under the same id. An arena names the one mode that is played there (`arena: 'bomb'`), circuits serve all the others |
| Prop | `PROPS` in `shared/tracks.js`, a painter with the same key in `PAINT` in `public/js/props.js`; `UPRIGHT` in `tracks.js` if there is text on it |
| Car | `CARS` in `shared/catalog.js` and `MODELS` in `public/js/cars.js`, matched by position; `crown` in `MODELS` is where the crown sits |
| Item | `ITEM`, `useItem` and `bagOf` in `shared/sim.js`; `ITEM_NAMES` and `ITEM_ART` in `public/js/icons.js`; `ITEM_HELP` in `public/js/ui.js`; the sound in `serverEvent` in `public/js/main.js` |
| Mode | `MODES` in `shared/catalog.js` (`teams: true` if it is always two sides); `RULES` and `standings` in `shared/sim.js`; `Room.worth` for its points; `updateHud` and `showResults` in `public/js/ui.js` |
| Room option | a list in `shared/catalog.js`, `Room.setOpts`, `buildLobby` and `showRoom` in `public/js/ui.js`. One that is only on or off: the default in `Room.opts`, `setOpts`, and `EXTRAS` in `ui.js` |
| Title after a race | `AWARDS` in `shared/catalog.js`; `COUNTED` and `Tally.see` in `server/awards.js` |

Props are scattered in one seeded sequence, so changing a track's `pts`, `width`, `seed` or `scatter` moves its other props as well.

## Where a feature lives

| Feature | Files |
| --- | --- |
| Race of the day | `server/daily.js` picks the track and the car and keeps the runs. `server/solo.js` is a `Room` for one driver and one run. The ghosts are `Race.shadows` in `session.js` |
| Football | `shared/ball.js`, the track `pitch`, `football` in `shared/bots.js`. The ball is predicted like a car |
| Cup | `server/cup.js`, `Room.rest` is the pause between two races; `showCup` and `showPause` in `ui.js`, `podium.js` |
| Living table | `shared/alive.js`: the server only decides when something begins, the rest follows from the tick. Drawn by `Extras` in `scene.js` |
| Drawn track | `shared/drawing.js` turns a hand-drawn loop into control points and says what is wrong with it. It travels as `opts.own` in every room message, so it has to stay small. The editor is `draw.js` |
| Television | `tv.js` (its lobby), `director.js` (whom to follow), `qr.js`, `View.setWhole` |
| Steering on a phone | `WAYS` in `input.js`: joystick (`aim`), wheel, two halves (`keys`), `tilt`. The page turns all of them into the one `steer` number, the server knows nothing of it. `aim` needs the heading of the car and `steerTowards` in `sim.js`, which undoes `drive`: change them together. The choice is made in the lobby, `arrange` in `main.js` |
| Admin page | `server/admin.js`, `server/admin.html`, `public/js/admin.js`. Address and password are in `data/admin.txt`, never in the code. What the owner has decided (bans, forbidden words, limits, pause) is in `server/guard.js` and outlives a restart; what it does to people is in `Hub` (`enforce`, `kick`, `unname`, `closeRoom`). The game does not decide for the owner how far a measure goes: the page offers the choices and says whom they hit. A ban is on a browser (`device`, a random id in its storage) or on an address. Every `Store` of the office needs `forget(name)` |
| Boss key | `boss.js`, `hideGame` in `main.js`, `Race.asleep` |
| Champion of the week | `server/week.js`; `crownSpot` in `cars.js` |

## Tests

- `netcode.test.js` connects a real `Room` to a real browser `Race` over a simulated slow line on a virtual clock. Run it after changes to `sim.js`, `session.js` or input handling. It drives one car. Rivals stand still, so prediction of their movement is not covered.
- `sim.test.js` runs whole bot races with a seeded generator. New circuits in `DEFS` are tested automatically: the road stays on the desk, props stay off the road, bots reach the finish.
- `server.test.js` starts a real server on a free port, without files in `data/`.
- `player.js` holds the helpers: people without a socket, a clock that plays a whole race at once (`playRoom`), visitors of a real server, and an `office()` that lives in memory. Most features have a test file of their own that uses them.
- `bake.test.js`, `cars.test.js` and `input.test.js` run browser code against a small fake page. They check what is done and when, not how it looks: after changes to drawing or layout look at a real race, also in a narrow window and with touch emulation.

## Stutter reports

After every race the server logs whether hitches came from a player's computer, the network or the server itself (`Meter` in `public/js/meter.js`, `Stalls` in `server/stalls.js`). The README section "Oyun tutulursa" explains how to read these lines.

## Deploy

PM2 on a Linux server over plain HTTP; the steps are in `docs/DEPLOY.md`. A restart ends all running races. Change the port in the local `ecosystem.config.cjs`, because every deploy overwrites the copy on the server. The `data/` folder on the server holds the records, the race of the day and the table of the week and must not be deleted.

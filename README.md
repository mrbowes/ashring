# Ashring

A dark, pixel-art dungeon crawl through six rings of a crypt. Fight outward from the 50 ring to the 100 ring, raise your skills by using them, and try to survive other players. The world wipes every two hours; your skills don't.

**Art:** draw in Aseprite and drop the files in the repo. [docs/ART_GUIDE.md](docs/ART_GUIDE.md) lists every slot, size and animation tag.

**Side-scroller prototype:** `side.html` is a side-view take on the 50 and 60 rings, to compare with the top-down game. See [docs/SIDE_PROTOTYPE.md](docs/SIDE_PROTOTYPE.md).

**Online play is switched off for now.** Set `ONLINE_ENABLED` in `client/src/config.js` to `true` to bring back the Online room option; the server, status and all online code are unchanged.

**Gameplay rules** (rings, skills, weapons, monsters, loot, boons, PvP) are written up in [docs/GAME_RULES.md](docs/GAME_RULES.md). That file is the design source of truth: change the rules there first, then the code.

The game runs two ways:

- **Online:** the browser sends your input to a game server (Node.js + [Colyseus](https://colyseus.io)), which runs the world for up to 50 players per room and sends back what each player can see.
- **Solo:** the same game rules run inside the browser against AI rivals. No server needed.

## Project layout

| Folder | What it is |
|---|---|
| `shared/` | Game rules used by both sides: constants, ring geometry and movement, and the full simulation (`sim.js`). |
| `server/` | Colyseus game server. `room.js` runs a room at 20 ticks a second and sends each player a snapshot of what is near them. |
| `client/` | Vite web app: rendering, sound, input, menus. Talks to the server, or runs `shared/sim.js` locally for Solo. |
| `tests/` | Node tests for the simulation (`npm test`). |

The server is authoritative. Clients send only input (movement direction, aim, attack, one-off actions like jump or drink a potion). Hits, loot, skill gains and the wipe timer all happen on the server, so a modified client can't raise its own skills. Your own movement is predicted in the browser so it feels instant, then corrected toward the server's position.

## Run it locally

Needs Node 20 or newer.

```sh
npm install
npm run dev:server   # game server on http://localhost:2567
npm run dev:client   # web app on http://localhost:5173
```

Open two browser windows on http://localhost:5173, choose **Online room**, and both players land in the same room.

Server settings (environment variables):

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `2567` | Port to listen on. Fly sets `8080`. |
| `BOTS` | `4` | AI rivals in each room. |
| `FAST_SKILLS` | unset | Set to `1` for +1 skill gains while testing. |

## Deploy

### Game server on Fly.io

1. Install `flyctl` and sign in: `fly auth login`.
2. From the repo root: `fly launch --no-deploy --copy-config`. Pick a unique app name (for example `ashring-game`) and the `sjc` region. Update `app` in `fly.toml` if it changes.
3. Deploy with a single machine (rooms live in memory, so there must be only one): `fly deploy --ha=false`.
4. The server is now at `https://<app-name>.fly.dev`.

To deploy from GitHub, create a deploy token (`fly tokens create deploy`) and add it to the GitHub repo as the secret `FLY_API_TOKEN`. While online play is switched off, the `Deploy game server` workflow only runs when you start it (Actions → Deploy game server → Run workflow). To deploy on every push to `main` again, restore the `push` trigger noted at the top of the workflow. It skips itself until the secret exists.

`fly.toml` stops the machine when nobody is connected and starts it again on the next visit, which keeps a small game inside Fly's free $5 a month. The first player after a quiet spell waits a few seconds.

### Check the live server

```sh
npm run smoke -- https://ashring.fly.dev
```

Joins two test players, walks one around, and reports PASS or FAIL for: joining, both in the same room, world seed, snapshots, seeing each other, movement, monsters and the leaderboard.

### Web client on Cloudflare

The client is static files served by a Cloudflare Worker. `wrangler.jsonc` points it at `client/dist`. Connect the repo under **Workers & Pages → Create → Import a repository**, then use:

| Setting | Value |
|---|---|
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Non-production branch deploy command | `npx wrangler preview` |
| Build variable `VITE_SERVER_URL` | `https://ashring.fly.dev` |
| Build variable `NODE_VERSION` | `22` |

The Worker's name in the dashboard must match `name` in `wrangler.jsonc` (`ashring`). Every pull request gets its own preview URL for playtesting.

### Server status on the main menu

The title screen shows who is online ("Crypt of Ash · 3 players online · world wipes in 1:12:40", or "The crypt sleeps" when the server is stopped) without ever calling the game server, so browsing the menu can't wake it or load it.

- The game server posts a short summary to `https://ashring.mrbowes.workers.dev/api/status` (`server/src/status.js`): when it wakes or goes to sleep, at most every 90 s when the player count changes, and a heartbeat every 10 minutes. That stays under Cloudflare's free 1,000 KV writes a day.
- The Worker (`worker/index.js`) checks the shared secret, keeps the summary in the `STATUS` KV namespace, and serves it to browsers with a 30 s cache.

Setup, once:
1. Create a KV namespace in Cloudflare (**Storage & Databases → Workers KV**) and put its ID in `wrangler.jsonc` (both places).
2. Pick a long random string as the shared secret and set it in both places as `STATUS_SECRET`:
   - Fly: the app's **Secrets → New Secret**, then **Deploy Secrets**.
   - Cloudflare: the Worker's **Settings → Variables and Secrets → Add → Secret** (runtime, not build).
3. `STATUS_URL` is already in `fly.toml`.

## Status and next steps

This is the multiplayer proof of concept.

- Profiles and the all-time leaderboard are kept **in server memory** and reset when the server restarts. Next: move them to Firestore (written only by the server) and use Firebase Auth, with anonymous sign-in for guests.
- Snapshots are about 2–4 KB, sent 20 times a second. Next: delta-compress them before rooms get busy.
- One room per server process. Colyseus opens a new room when one fills; scaling past one machine needs Redis presence.
- Custom pixel art loads per browser from the Esc menu. Next: commit art to `client/public/art/` so everyone sees it.

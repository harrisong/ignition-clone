# Ignition — Recharged

A playable, original low-poly browser racer inspired by **Ignition (1997)**. Tiny vehicles, chunky scenery, drifts, rechargeable nitro, and a healthy disregard for sensible driving.

## Play in your browser

[Play Ignition — Recharged](https://harrisong.github.io/ignition-clone/) — solo races, two-player local split-screen, and online co-op, with no installation.

GitHub Actions builds and publishes the game on every push to `main`. All three modes work on GitHub Pages; online co-op connects browsers directly using Trystero and WebRTC.

To build the same static demo locally:

```sh
npm ci
npm run build -- --base=/ignition-clone/
```

## Run locally

Requires **Node.js 22+**.

```bash
npm install
npm run dev
```

Open **http://localhost:5173**. Vite serves the game; online co-op connects browsers with **Trystero + WebRTC**. No multiplayer backend, accounts, or API keys are needed. Online play requires HTTPS or localhost because Trystero uses Web Crypto. For testing on another device, use an HTTPS deployment or HTTPS development tunnel.

## Game modes

- **Solo:** three laps against five AI opponents.
- **Local co-op:** two-player split-screen on one keyboard, against four AI opponents. Choose P1's car in the garage and P2's car with the P2 selector. On narrow displays, the screen splits top/bottom.
- **Online co-op:** two browsers, one private room, four AI rivals. Create a room and share its invite link or six-character code. The countdown starts automatically when your teammate joins. The host's browser owns physics, collisions, lap validation, and finish order; both players have independent cameras.

In co-op, both drivers form **Team Ignition**. Six places earn **6, 5, 4, 3, 2, 1 points**. Your combined score competes with two AI teams. The team's best individual finishing position breaks a points tie. You can also race each other for individual bragging rights. Both teammates must finish; races have a five-minute limit.

### Controls

| Action | Solo / online / local P1 | Local P2 |
|---|---|---|
| Accelerate / reverse | W / S (arrows also work in solo/online) | ↑ / ↓ |
| Steer | A / D (or ← / → in solo/online) | ← / → |
| Nitro | Space | Enter or numpad 0 |
| Drift / handbrake | Left Shift or X | Right Shift or / |
| Reset to track | R | Backspace |
| Chase / overview camera | C (solo/online) | — |
| Pause / menu | Escape or P | Shared |

On iPad and other touchscreens, hold **GAS** with one thumb and steer with the other. Slide between the arrows to change direction, hold **BRAKE** to slow down or reverse, and use **DRIFT** or **NITRO** while driving. In local co-op each half of the screen has its own controls. Keyboard controls also work when a keyboard is attached.

The online menu **does not pause the shared race**. Keep the host's game tab open and in the foreground while racing. If the guest disconnects, the host returns to the lobby and the guest can rejoin with the same code for a fresh race. If the host leaves or reloads, the room closes; create a new room to play again. The host can start a rematch from the results screen. Personal bests are saved per browser, track, vehicle, and mode.

## Play with your sister over the internet

1. Open the game and select **Online → Create a room**.
2. Click **Copy invite link** and send it to your teammate, or share the room code.
3. Your teammate opens the invite and clicks **Join**. The race starts automatically after the countdown.

Trystero uses public Nostr relays to discover peers and exchange connection details. Controls and race snapshots then travel over encrypted **WebRTC data channels**. No port forwarding or dedicated game server is required. Room discovery uses a shared, versioned app ID, so compatible builds on different URLs (including two localhost development servers) can connect using the same code. An invite link must point to a URL your teammate can open.

You can test with two tabs in the same browser: each tab gets its own temporary Trystero identity.

### Static hosting

Run `npm run build` and publish **`dist/`** to an HTTPS static host such as Render Static Sites, Netlify, Cloudflare Pages, or GitHub Pages. Configure Vite's `base` if serving from a subdirectory. Online play works directly from the static site.

### Deploy on Render

1. Push this folder to a GitHub repository.
2. On [Render](https://render.com), create a **Blueprint** from the repository. The included `render.yaml` configures a static site.
3. Open the site's `https://…onrender.com` URL, create a room, and send its invite link to your teammate.

You can also create a Render **Static Site** manually:

```text
Build command: npm ci --include=dev && npm run build
Publish directory: dist
Node version: 22
```

### Restricted networks and TURN

Trystero includes STUN servers for direct internet connections. Networks that block direct WebRTC connections need a **TURN relay**. Support is built in:

- Copy `.env.example` to `.env.local`.
- Set `VITE_TURN_CREDENTIALS_URL` to an HTTPS endpoint that returns short-lived TURN credentials as the JSON array below. Cross-origin endpoints must allow the game origin through CORS. Credentials are fetched on each room connection.
- Alternatively, set `VITE_TURN_SERVERS` to that JSON array for a local test or a provider's browser-public credentials. Vite embeds this value in the public bundle; use the credential endpoint for private, rotating credentials.
- Restart Vite or rebuild/redeploy after changing environment variables. Both players should use the configured build.

```json
[
  {
    "urls": ["turn:relay.example.com:3478?transport=udp", "turns:relay.example.com:443?transport=tcp"],
    "username": "temporary-user",
    "credential": "temporary-password"
  }
]
```

Use credentials from a TURN provider or your own coturn deployment. The public signaling relays discover rooms; TURN provides a separate encrypted traffic fallback when direct connectivity fails. Joining shows connection progress, supports cancellation, and times out after 30 seconds with a retry message.

`VITE_TRYSTERO_APP_ID` optionally overrides the shared discovery namespace. It must match for both players; the built-in default works without configuration.

### Run on your own server

```bash
npm ci
npm run build
npm start
```

The optional Node server serves the built static game at **http://localhost:3001** and exposes `/health`. Set `PORT` to override. Use an HTTPS reverse proxy for public access. The repository includes a Dockerfile:

```bash
docker build -t ignition-recharged .
docker run --rm -p 3001:3001 ignition-recharged
```

## Included

- Seven circuits: Moosejaw Falls, Gold Rush, Snake Island, Lost Ruins, Yodel Peaks, Cape Thor and Tokyo Bullet. The main racing lines and heights in `src/course-lines.json` were resampled from BW’s [original-game time-trial recordings](https://www.epe-production.org/ignition.html). Each line follows one uninterrupted lap, sampled at 100 equal horizontal distances, rotated and scaled to the browser world. Alternate roads and scenery are reconstructions informed by the [period track guides](https://www.bobulous.org.uk/ignition/tracks.html) and [original gameplay screenshots](https://store.steampowered.com/app/577990/Ignition/).
- The road, terrain and building textures in `public/textures/` are resized and color-graded [Poly Haven CC0](https://polyhaven.com/license) diffuse maps: `worn_asphalt`, `stony_dirt_path`, `aerial_grass_rock`, `leafy_grass`, `rock_face`, `old_sandstone_02`, `snow_02`, `weathered_brown_planks`, `brick_wall_001` and `aerial_rocks_02`.
- **Victoria Harbour** is an eighth, original Hong Kong circuit. Race past the ferry and observation wheel, time the double-decker tram crossing, and choose between the hillside switchbacks and a shorter side road.
- Forks rejoin the same lap counter. Wooden decks, dirt, snow, cinder and tarmac mark different sectors; the train, mine cart, hovercraft, boulders, avalanche and taxiing aircraft cross on a timed cycle. Cars carry momentum over crests and can jump the drop at Lost Ruins.
- All eleven vehicles are available in quick race, with original low-poly models and individual acceleration, cornering, grip and mass. Top speed, turbo speed and recharge time use the [period vehicle guide](https://www.bobulous.org.uk/ignition/cars.html).
- Flat-shaded 3D scenery, shadows, trackside props, and dust / nitro particles.
- Keyboard steering, handbrake drift, rechargeable boost, off-road slowdown, and car collisions.
- Three-lap races, ordered checkpoints, timing, live minimap, team scoring, and results.
- AI drivers that follow the track and slow for bends.
- Optional synthesized engine and countdown audio, fullscreen, and saved personal bests.

All visuals are built from procedural geometry or original inline SVG. No original game assets are needed.

## Development

```bash
npm test        # physics, full AI races, host authority, and multiplayer protocol/lifecycle
npm run build  # strict TypeScript checks and production bundle
```

| File | Purpose |
|---|---|
| `src/main.ts` | Interface, input, race lifecycle, local split-screen, online client integration |
| `src/config.ts` | Track layouts and vehicle tuning |
| `src/physics.ts` | Shared car simulation, collision response, AI, checkpoints |
| `src/track.ts` | Spline geometry and road lookup |
| `src/scene.ts` | Three.js renderer, cameras, scenery, cars, particles |
| `src/audio.ts` | Synthesized audio |
| `src/network.ts`, `src/protocol.ts` | Trystero room discovery, WebRTC transport, lifecycle, and typed messages |
| `src/online-race.ts` | Browser-hosted authoritative simulation and automatic race start |
| `server/index.ts` | Optional production static server and health check |

This is a first playable prototype: single-race modes, two human players, and three circuits. Original Ignition-style vehicle unlocks, championships, gamepad input, and larger online lobbies are future extensions.

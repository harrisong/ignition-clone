# Ignition — Recharged

A playable, original low-poly browser racer inspired by **Ignition (1996)**. Tiny vehicles, chunky scenery, drifts, rechargeable nitro, and a healthy disregard for sensible driving.

## Play in your browser

[Play Ignition — Recharged](https://harrisong.github.io/ignition-clone/) — solo races and two-player local split-screen, with no installation.

GitHub Actions builds and publishes the browser demo on every push to `main`. It sets `VITE_STATIC_DEMO=true` to show only the modes supported by a static host. Online co-op is available when running the Node/WebSocket server described below.

To build the same static demo locally:

```sh
npm ci
VITE_STATIC_DEMO=true npm run build -- --base=/ignition-clone/
```

## Run locally

Requires **Node.js 22+**.

```bash
npm install
npm run dev
```

Open **http://localhost:5173**. This runs Vite and the multiplayer server together; Vite proxies WebSocket connections to port 3001. Other devices on your Wi-Fi can open `http://YOUR-COMPUTER-LAN-IP:5173`.

## Game modes

- **Solo:** three laps against five AI opponents.
- **Local co-op:** two-player split-screen on one keyboard, against four AI opponents. Choose P1's car in the garage and P2's car with the P2 selector. On narrow displays, the screen splits top/bottom.
- **Online co-op:** two computers, one private room, four AI rivals. The server owns the physics, collisions, lap validation, and finish order. You each have an independent camera.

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

Touch controls are available for solo and online play. Local co-op needs a keyboard. Some keyboards limit simultaneous key presses; the alternate drift and boost keys help with keyboard rollover.

The online menu **does not pause the shared race**. A disconnected driver returns their teammate to the lobby; the other driver can rejoin using the same room code. Rooms and active races are in memory and disappear when the server restarts. Personal bests are saved per browser, track, vehicle, and mode.

## Play with your sister over the internet

Both of you need to open **the same publicly reachable game server**. A room code by itself does not connect two separate local servers.

### Deploy on Render

1. Push this folder to a GitHub repository.
2. On [Render](https://render.com), create a **Blueprint** from the repository. The included `render.yaml` configures a Node web service with WebSocket support.
3. Wait for the deployment, then open the service's `https://…onrender.com` URL. The free instance may take a little while to wake up after being idle.
4. Select **Online → Create a room → Copy invite link** and send the link to your sister.
5. She opens the link, enters the prefilled room, and you click **Let’s race together**.

You can also create a Render web service manually:

```text
Build command: npm ci && npm run build
Start command: npm start
Health check: /health
Node version: 22
```

Use **one server instance**; room state is in memory. This is a persistent Node/WebSocket application, so a static-only host will not run online mode. HTTPS automatically uses secure `wss://` connections, on the same public port and hostname as the website.

### Run on your own server

```bash
npm ci
npm run build
npm start
```

The production server serves the built game and WebSockets together at **http://localhost:3001**. Set `PORT` to override. A public reverse proxy should forward HTTP and WebSocket upgrades to this port. The repository includes a Dockerfile:

```bash
docker build -t ignition-recharged .
docker run --rm -p 3001:3001 ignition-recharged
```

## Included

- Three tracks: Copper Canyon, Alpine Rush, Dockside Dash.
- Three vehicles with different speed, handling, acceleration, and mass: Dust Devil, The Enforcer, School’s Out.
- Flat-shaded 3D scenery, shadows, trackside props, and dust / nitro particles.
- Keyboard steering, handbrake drift, rechargeable boost, off-road slowdown, and car collisions.
- Three-lap races, ordered checkpoints, timing, live minimap, team scoring, and results.
- AI drivers that follow the track and slow for bends.
- Optional synthesized engine and countdown audio, fullscreen, and saved personal bests.

All visuals are built from procedural geometry or original inline SVG. No original game assets are needed.

## Development

```bash
npm test        # physics, full AI races, and two-client multiplayer integration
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
| `src/network.ts`, `src/protocol.ts` | WebSocket transport and typed messages |
| `server/index.ts` | Private rooms, authoritative simulation, production static server |

This is a first playable prototype: single-race modes, two human players, and three circuits. Original Ignition-style vehicle unlocks, championships, gamepad input, and larger online lobbies are future extensions.

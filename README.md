# THE BLACK NIGHT

**Developer:** Mohammed Al‑Shahrani  
**TikTok:** @nqf  
**Project:** Browser-based cooperative horror prototype for up to four investigators.

## Current build

This repository now contains the THE BLACK NIGHT rebuild of the previous SAW WITH HAMOOD browser prototype. The new entry point is `index.html`; the previous game engine files have been removed from `main`.

### Included in this vertical-slice build

- New THE BLACK NIGHT identity, animated haunted-house splash screen, developer credit, story introduction and responsive lobby.
- Four original investigator identities (two male and two female) with procedural Three.js preview rigs. They are original archetypes, not copies of Leon, Chris, or other licensed characters.
- Lobby profile with editable username, locally saved XP/level, and automatic mobile/PC label.
- Six story chapter selectors, three difficulty presets, player-ready flow, private rooms by code, public room browser, and room invitation links.
- First-person browser scene with flashlight, simple pistol view model, mobile joystick/look controls, keyboard/mouse controls, ambient procedural audio, footsteps, knocks, pickup and scare sounds.
- Node.js WebSocket server for up-to-four-player rooms, server-validated player positions, ready/start gating, item collection de-duplication, door objective synchronization, and host-broadcast ghost position.
- WebRTC mesh voice-chat signaling with a public STUN server. Voice requires microphone permission; restrictive networks may require a TURN relay which is not bundled.
- A Render free-service blueprint, GitHub Pages deployment workflow for the static client, and automated server/browser smoke-test workflows.

### Not yet a finished commercial game

This is an early vertical slice, not a 100%-complete photorealistic game. The six chapter buttons currently select chapter-themed dressing on a shared prototype layout; they are not six fully authored, connected maps. Character previews are procedural blockout rigs, not finished high-detail scanned/rigged character assets. The current prototype does not yet contain the full ghost AI roster, complete loot economy, finished revive/spectator systems, persistent cloud accounts, server-side XP persistence, TURN relay for restrictive voice networks, or production-grade anti-cheat. The browser-generated audio is a placeholder sound layer, not a complete recorded soundtrack.

These distinctions are intentional: the branch establishes the new project structure and the first playable/multiplayer slice without pretending unimplemented systems are finished.

## Run locally

Requires Node.js 20+ and npm.

### Browser client

Serve the repository root over HTTP (do not open `index.html` as a `file://` URL):

```bash
python3 -m http.server 4173
```

Open `http://localhost:4173` in a modern browser with WebGL enabled.

### Multiplayer server

In another terminal:

```bash
cd server
npm install
npm start
```

The server listens on `PORT` (default `2567`) and exposes:
- `GET /health`
- `WebSocket /ws`

In the lobby, open the connection settings and set the server URL:
- Local: `ws://localhost:2567/ws`
- Hosted: `wss://YOUR-SERVICE.onrender.com/ws`

For a public HTTPS game site, use `wss://` for the game server.

## Stable multiplayer hosting

GitHub Pages serves only the browser client. It does **not** run the multiplayer WebSocket server. The browser starts in clearly labelled local solo mode until a server URL is configured.

The previous free Render blueprint has been removed from this branch. A sleeping free-tier service is suitable only for experiments and is not the production recommendation.

### Run the multiplayer server in a persistent container

Build and run with Docker Compose on an always-on VPS or managed container host:

```bash
docker compose up -d --build
```

The container listens on port 2567 and exposes:
- `GET /health`
- `WebSocket /ws`

Put a TLS reverse proxy (for example, Caddy or Nginx) in front of the server and configure the browser with its secure WebSocket address:
`wss://YOUR-DOMAIN/ws`

Do not expose plain `ws://` from a public HTTPS page. The lobby's network settings accept the WebSocket endpoint.

### Production caveats

The current room server is an authoritative prototype for room membership, movement limits, collision checks, item proximity and door objectives. It keeps rooms in memory. A process restart drops active rooms. Before a public release, add durable player accounts/progression, a persistent database, matchmaking rate limits/abuse controls, server-side movement and ghost simulation at fixed ticks, metrics, backups and a TURN relay for WebRTC voice on restrictive networks.

The current browser voice-chat implementation uses STUN-only peer connections. It is not guaranteed to connect on every carrier, campus or corporate network without TURN. Real device-to-device voice testing is still required.

## Validation

The branch includes:
- `node --input-type=module --check < src/blacknight.js` for the browser module syntax.
- `node --check server/index.js` for the WebSocket server.
- `server/smoke.test.js` to exercise room creation/joining, privacy, readiness, movement relay, host ghost-state broadcast, collection de-duplication, and door synchronization.
- `scripts/blacknight-browser-smoke.cjs` to smoke-test splash-to-lobby navigation, profile/character/stage selection, and desktop/mobile startup in Chromium plus the WebKit engine (Safari-family coverage).

A successful WebKit/Chromium smoke test does not replace testing on real iOS Safari and Android Chrome devices, different network types, and multiple physical players. Voice chat in particular needs device-to-device testing and TURN fallback before production.

## Design references

The game takes high-level inspiration from cooperative investigation and survival-horror conventions:
- Ghost Janitors: short co-op task loops, varied monster rules, and proximity voice as tension tools.
- Phasmophobia: evidence gathering, team roles, equipment trade-offs, and a restrained HUD.
- Dead by Daylight: readable survivor silhouettes and clear character selection.
- The supplied reference images: rain-soaked gothic mansion, warm lantern against cold moonlight, first-person flashlight framing, and four-person character lineup.

All character names, story, and visual assets in this project are original or generated for this project.

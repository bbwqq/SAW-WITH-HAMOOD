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

## Free hosting setup

The repository includes `render.yaml` for a free Render Web Service. Connect the GitHub repository to Render and deploy the blueprint. Then copy the Render service URL into the game's network settings.

Important free-tier limits:
- Free web services can spin down after 15 minutes without inbound HTTP/WebSocket traffic.
- Waking a sleeping service may take about a minute.
- Service restarts can interrupt rooms; the current room state is in memory and is not persisted across restarts.

Use a persistent paid service and durable storage for a public release with reliable matchmaking.

The repository includes `.github/workflows/deploy-pages.yml` to publish the static client from `main`. Before the first deployment, open **Settings → Pages** and set the source to **GitHub Actions**. GitHub Pages does not run the multiplayer Node.js server; it only serves the client files. See the [GitHub Pages publishing setup](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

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

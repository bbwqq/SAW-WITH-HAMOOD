# SAW WITH HAMOOD — Rebuilt browser game

**Owner / designer:** Mohammed Al-Shahrani  
**TikTok:** @nqf

A mobile-first, Arabic horror escape-room game built with Three.js and served as a static HTTPS site.

## Project layout

- `index.html` — interface, HUD, menus and touch zones.
- `src/game.js` — Three.js scene, controls, collisions, interactions, puzzle logic, settings, audio and progress saving.
- `assets/textures/` — texture asset notes; lightweight concrete/rust/metal CanvasTextures are generated at runtime.
- `assets/audio/` — audio asset notes; ambient/SFX are synthesized and briefings use browser Speech Synthesis.

## Run locally

Serve this folder from a static web server (not by opening the file URL directly). For example:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in a modern browser. A secure HTTPS origin is required for the public deployment. The Three.js module is loaded from jsDelivr, so network access is needed on first load.

## Publish on GitHub Pages

Upload the **contents** of this folder to the repository root, preserving the `src` and `assets` folders. Make sure the repository root contains `index.html` and `src/game.js`. Then open Settings → Pages and select `Deploy from a branch`, branch `main`, folder `/ (root)`.

## Controls

- Mobile: left virtual joystick to move; drag the right side of the screen to look; center reticle to aim; Interact appears when a usable object is in range; flashlight toggle at lower left.
- Desktop: WASD to move, mouse drag to look, E to interact, Shift to move faster, Escape to pause.

## Gameplay

1. Cell: pick up the key, enter `417`, unlock the exit.
2. Gears: pull levers in the order `2 → 1 → 3`, then use the exit.
3. Trap corridor: collect all three batteries, activate the power panel, then exit.
4. Final chamber: enter the combined code `417583`, then use the exit.

## Verification notes

- JavaScript syntax is checked with Node.js during packaging.
- Actual WebGL rendering, touch feel, speech synthesis availability, and frame rate must still be tested on target iOS Safari / Android devices. No 60 FPS guarantee is claimed without device profiling.
- Browser speech synthesis depends on available Arabic voices; if none exists, captions and controls remain usable.
- This is a substantial playable prototype, not a finished commercial production with authored photogrammetry, baked lightmaps, recorded voice acting, or professional motion-captured characters.
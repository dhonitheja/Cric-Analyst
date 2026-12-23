# React + Vite Migration Design (Analyst Page & Two-Player Game)

**Date:** 2026-12-23
**Status:** Ready for approval

## Intent & Why

Both the IPL AI Analyst page (`web/index.html`, `web/app.js`, `web/stage.js`) and the live two-player cricket game (`web/game.html`, `web/game.js`) share a Three.js 3D stadium engine (`web/ground.js`). Moving both UIs to **React + Vite (JSX)** gives a component-based UI, cleaner state management across screens/modals/controls, and an easier foundation for future UI work — while keeping the existing 3D rendering, physics, and peer-relay networking fast and intact.

## Goals

- Migrate **both** the analyst page and the two-player game UI to React + Vite (JavaScript / JSX).
- Include the current uncommitted analyst-page features in the migration:
  - **Draggable fielders + live MCC Law 28.4 HUD** (`#field-hud`, `#field-penalty` slow over-rate toggle, `#field-warn`, `#places-list`, `#field-reset`).
  - **IPL career & venue Records section** (`#records`, backed by `scripts/export_stats.py` and `stats.json`).
- Preserve **100% of existing functionality**, visual design, team theming (`data-team`, `data-theme=day`), mobile responsiveness, accessibility attributes (`aria-*`, `role="status"`, keyboard controls), and 3D animation behavior.
- Keep `ground.js` (Three.js stadium & rigged figures), `sim.js` (cricket physics & match rules), `link.js` (encrypted MQTT relay client), `fields.js` (coaching field placement), and `pie.js` (batter run-split SVG) as **framework-free ES modules** so 60fps 3D loops stay outside React's render cycle.
- Keep `pytest` able to import and test `sim.js`, `link.js`, `ground.js`, and `fields.js` directly in Node without needing a bundler step.
- Deploy cleanly to **both GitHub Pages** (`.github/workflows/tests.yml`) and **Netlify** (`netlify.toml`) from `main`.
- Preserve zero external runtime CDN dependencies (fonts, Three.js, photos, and JSON data stay bundled/local).

## Non-Goals

- Rewriting the 3D stadium, rigged figures, or ball/player animation loops in React Three Fiber (R3F).
- Changing match physics, solver logic, rating math, or the MQTT relay protocol.
- Adding a backend server.
- Migrating to TypeScript or converting Python tests to a JS test runner.

## Anti-Goals (Failure Modes to Avoid)

- Putting 60fps `requestAnimationFrame` physics/camera/bone updates inside React state.
- Breaking existing `game.html?room=XXXXXX` invite links, `sessionStorage` match recovery, or the Cancel button on `#invite`.
- Dropping any of the uncommitted draggable-field / Law 28.4 / Records features.
- Leaving broken asset URLs (`data.json`, `photos.json`, `photos/*`, `fonts/*`, `stats.json`) under the GitHub Pages subpath (`/Cric-Analyst/`).
- Leaving stale legacy `web/` files duplicated into `dist/` or breaking Netlify builds.

## Constraints

- **GitHub Pages subpath:** Deployed under `/Cric-Analyst/`, so Vite uses `base: './'`.
- **Netlify:** Active per `CLAUDE.md`; currently has no `netlify.toml`, so adding `netlify.toml` (`command = "npm run build"`, `publish = "dist"`) keeps it aligned with `dist/`.
- **Existing Python tests:**
  - `tests/test_game.py` imports `sim.js`, `link.js`, and `ground.js` directly in Node and checks `game.html` / `game.js` IDs and `style.css` collisions.
  - `tests/test_web.py` checks team names/colors, IDs and local asset links, `tight`/`spread` legal field coordinates in `stage.js`, and `photos.json` / `photos/*`.
- **No external runtime URLs:** Built HTML must contain no `https://` in `src`/`href` attributes.
- **Browser compatibility:** Desktop and mobile browsers, preserving WebGL fallback handling on both pages.
- **Python exporters:** `scripts/export_web.py`, `scripts/fetch_player_photos.py`, and `scripts/export_stats.py` must write to `public/` (single canonical static asset location).

## Approaches Considered

| Approach | Description | Trade-offs |
|---|---|---|
| **1. React + Vite wrapping existing Three.js engine *(Selected)*** | Single migration of both UIs to React + Vite (JSX) multi-page app (`index.html`, `game.html`). `ground.js`, `sim.js`, `link.js`, `fields.js`, `pie.js` remain plain ES modules wrapped by thin React canvas components (`useRef` + `useEffect`). Static assets move to `public/` and legacy `web/` is removed in the cutover. | Reuses the working 550-line 3D engine and keeps 60fps outside React; Node tests continue importing pure JS modules directly. Requires Node build step in GitHub Actions and `netlify.toml`. |
| **2. React + Vite + React Three Fiber (R3F)** | Rewrites `ground.js`, `stage.js`, and the game replay loop declaratively in R3F. | High rewrite risk for custom rigged figures/animations and heavier dependencies. |
| **3. Incremental migration (Approach 1 in two PRs)** | Migrate `game.html` first, then `index.html` in a second PR. | Smaller PRs, slower completion; user opted for migrating both together. |

## Decisions Made

1. **Uncommitted analyst-page changes:** **Included** — port draggable fielders + MCC Law 28.4 HUD (`#field-hud`, `#field-penalty`, `#field-warn`, `#places-list`, `#field-reset`) and the **Records** section (`scripts/export_stats.py`, `stats.json`).
2. **Netlify:** **Active** — add `netlify.toml` with `command = "npm run build"` and `publish = "dist"`.
3. **Static assets & `web/` cutover:** **Move** static assets (`data.json`, `photos.json`, `photos/`, `fonts/`, `stats.json`) into `public/`, update Python scripts (`export_web.py`, `fetch_player_photos.py`, `export_stats.py`) and tests to point to the new canonical paths, and **remove** legacy `web/` files in the cutover.
4. **Language:** **JavaScript (JSX)** — matches existing pure-JS engine modules with no `tsconfig` overhead.

## Architecture

### Directory Layout
- `package.json`, `vite.config.js`, `netlify.toml` at repo root.
  - `vite.config.js`: `base: './'`, `build.rollupOptions.input` with `main: 'index.html'` and `game: 'game.html'`.
  - `netlify.toml`: `[build] command = "npm run build"`, `publish = "dist"`.
- `index.html` & `game.html` at repo root (Vite multi-page entry points, preserving `<a href="game.html">` and `game.html?room=XXXXXX` with zero rewrite rules).
- `public/`:
  - `data.json`, `photos.json`, `photos/*`, `fonts/*`, `stats.json`.
- `src/engine/` (framework-free ES modules; tested directly by Node in `pytest`):
  - `ground.js` (Three.js stadium, crowd, rigged figures; keeps using vendored `src/engine/vendor/three.js` so the exact trimmed Three.js 0.188 bundle behavior is preserved — **builder call**).
  - `sim.js` (cricket physics & match state reducer).
  - `link.js` (`Host`, `Guest`, MQTT WebSocket client, encrypted relay `connect` including the recent handshake/reconnect/Cancel fixes).
  - `fields.js` (coaching field placement).
  - `pie.js` (batter run-split SVG helper).
  - `stageController.js` (extracted from `web/stage.js`: analyst 3D camera/choreography/field/face-off loop with `dispose()`; keeps `tight` / `spread` constants cleanly testable).
  - `gameController.js` (extracted from `web/game.js`: game 3D scene, ball/spot meshes, fielder placement, `requestAnimationFrame` replay loop, camera tracking, timing cue & release bar refs, with `dispose()`).
- `src/styles/`:
  - `style.css` (existing analyst styles + Law 28.4 + Records styles)
  - `game.css` (existing game styles)
- `src/shared/`:
  - `Pie.jsx` (renders batter run-split SVG)
- `src/analyst/`:
  - `main.jsx`, `AnalystApp.jsx`
  - `<StageCanvas />` (mounts `stageController`, disposes on unmount)
  - Section/UI components: navigation, hero/dock controls, team/toss/impact/bowler selectors, `<PlayerCard />` modal, `<VenueSection />`, `<MatchPlanSection />`, `<FieldExplorer />` (with draggable fielders + Law 28.4 HUD + slow over-rate toggle), `<RecordsSection />`, `<ProofSection />`, footer/photo credits.
- `src/game/`:
  - `main.jsx`, `GameApp.jsx`
  - `<GameCanvas />` (mounts `gameController`, disposes on unmount)
  - `<Scoreboard />`, `<LobbyCard />` (`start`, `joining`, `invite` with Cancel, `squads`, `toss`, `attack`, `finish`), `<BowlingPanel />`, `<BattingPanel />`, away banner, call overlay.

### Imperative 3D ↔ React Boundary
- 60fps animation loops (`requestAnimationFrame`), camera lerps, bone poses, ball physics, release meter bar width, and closing cue ring stay strictly inside `stageController.js` and `gameController.js` using DOM refs.
- React owns discrete state:
  - Analyst: selected team, scenario, absent player, venue, match-plan matchup/innings, field batter/bowler/phase/mode, custom dragged fielder overrides, slow over-rate penalty flag, records tab/team/sort/search, open player modal, theme (day/night).
  - Game: `me`, `S` (`sim.js` state), `who`, `ready`, `error`, `callText`, bowling `kind`/`mode`/`aim`, batting `shot`, high-level play phase flags.
- Both controllers implement `dispose()` (cancel `requestAnimationFrame`, remove event listeners, dispose WebGL context cleanly), and `<GameApp />` calls `link.close()` in effect cleanup so React StrictMode double-mounts in dev never leak contexts or duplicate MQTT connections.

### CI, Deployment & Tooling
- `.github/workflows/tests.yml`:
  - Add `actions/setup-node@v4` (Node 22).
  - Run `npm ci && npm run build` (outputs `dist/`).
  - Run `python -m pytest -q -rs`.
  - Upload `dist` instead of `web` to GitHub Pages.
- `.gitignore`: add `node_modules/` and `dist/`.
- `netlify.toml`: `command = "npm run build"`, `publish = "dist"`.
- Update `README.md` and `CLAUDE.md` commands/paths after cutover.
- Branch note: create a fresh branch from `origin/main` (`16b2ee4`) so local `main` being behind does not interfere, and preserve `scripts/export_stats.py` and `stats.json` cleanly.

### Tests
- `tests/test_game.py`:
  - Point Node imports to `src/engine/sim.js`, `src/engine/link.js`, and `src/engine/ground.js`.
  - Check built `dist/game.html` has no external `https://` in `src`/`href` (when `dist/` exists) and check CSS ID collision safety.
- `tests/test_web.py`:
  - Point static checks to `public/data.json`, `public/photos.json`, `public/photos/`, `src/engine/ground.js`, `src/engine/stageController.js`, `src/styles/style.css`, and `src/analyst/`.
  - Keep all solver, squad, photo-credit, and legal `tight`/`spread` field invariants intact.
- Manual verification:
  - Build and preview (`npm run build && npm run preview`) and verify both `index.html` and `game.html` under relative paths.
  - Verify analyst 3D stage, player modal, venue picker, match plan, draggable fielders + Law 28.4 warnings, and Records filtering/sorting.
  - Verify two-player game lobby handshake, Cancel button on `#invite`, team pick, toss, bowling, batting, running, refresh catch-up, and StrictMode cleanup.

## Calls Made by the Architect (Please Check While Reading)

- Keep the existing trimmed vendored `three.js` 0.188 bundle (`src/engine/vendor/three.js`) instead of switching to an npm `three` version, to guarantee identical 3D rendering, OrbitControls, and `mergeGeometries` behavior.
- Use root-level `index.html` and `game.html` as Vite multi-page entry points (matching Vite defaults and existing URLs).
- Work on a new branch created from `origin/main` (`16b2ee4`) because local `main` is behind `origin/main`.
- Keep `public/` as the single canonical asset folder and update `scripts/export_web.py`, `scripts/fetch_player_photos.py`, and `scripts/export_stats.py` to write there.

## Left to the Builder

- Exact React component breakdown and internal file naming within `src/analyst/` and `src/game/`.
- Exact Vite configuration details and npm dependency versions (`react`, `react-dom`, `vite`, `@vitejs/plugin-react`).
- Exact helper extraction for `test_every_team_has_a_name_and_colours` and `test_page_and_script_agree` once HTML is generated by React.

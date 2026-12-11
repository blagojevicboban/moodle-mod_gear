# GEAR (`mod_gear`) — Roadmap & Future Improvements

This document outlines the planned evolution of **GEAR** beyond **v4.4.0**, organized into concrete, incremental releases.

---

## Current Baseline (v4.4.0)

Recently completed milestones:
- **v4.0.1:** Removed all remaining `innerHTML` / `insertAdjacentHTML` calls in favor of safe DOM construction (`amd/src/dom.js`), added server-enforced per-hotspot quiz attempt limits (`maxAttempts`) with PHPUnit coverage, and synced `package.json`.
- **v4.1.0:** Added instant **iOS AR Quick Look** via on-the-fly `USDZExporter`, plus a **glTF animation timeline scrubber** (`MM:SS.d`) and optional **hotspot-to-animation timestamp sync** (`animClip` / `animTime`).
- **v4.4.0:** Animated gearbox and solar system, three new models (heart, 4-stroke engine, NaCl), hotspot layers, time-on-model and first-try analytics, zip scene packages.
- **v4.3.0:** Shared `three` AMD module plus on-demand chunks (`usdz_export`, `sync`, `measure`, `analytics_ui`, `ai_annotate`), `hotspots_ui.js` and `loader.js` extracted (`viewer.js` ~1,000 lines), backup/restore, Behat and PHPUnit 12 test hardening. First load fell from 965 KB to ~800 KB; the 35-45% target needs the Draco/KTX2/Meshopt decoders loaded only for models that use them (open, see Phase 2).
- **v4.2.0:** Extracted cohesive ES modules (`xr.js`, `ai_annotate.js`, `measure.js`, `analytics_ui.js`) out of monolithic `viewer.js` and `tools.js`.
- **Demo Ecosystem:** Added GEAR as the 14th plugin family on `codelabedu.com` and created bilingual English/Serbian demo courses (`GEAR-DEMO`, `GEAR-DEMO-SR`) with 5 built-in 3D models for `demo.codelabedu.com`.

---

## Phase 1 — v4.3.0 (DONE): Performance, Code-Splitting & Test Hardening

**Goal:** Faster initial load on mobile/classroom Wi-Fi, smaller core modules, and full automated test coverage for Moodle 4.5–5.3.

1. **AMD Bundle Splitting & Lazy Loading**
   - Split `amd/build/viewer.min.js` (~965 KB) into a lean core viewer bundle plus on-demand AMD chunks loaded via RequireJS only when triggered:
     - `usdz_export` (`USDZExporter` + `fflate`, loaded only when an iOS user taps AR)
     - `scene_tools` (`RoomEnvironment`, clipping, explode, parts inspector, measurement, split view)
     - `sync` (PeerJS collaboration, loaded only when collaborative mode is enabled)
   - Target: cut initial JS payload by 35–45% for standard student viewing.
2. **Finish `viewer.js` Modularization**
   - Extract `amd/src/hotspots_ui.js` (popup rendering, navigation menu, tooltip positioning, hotspot form wiring) and `amd/src/loader.js` (glTF/Draco/KTX2/Meshopt loader setup, progress overlay, auto-framing).
   - Bring `viewer.js` under ~1,200 lines so every module has a single clear responsibility.
3. **Expanded Automated Tests**
   - Add backup & restore PHPUnit test verifying `maxAttempts`, `animClip`, `animTime`, and `scene_config` round-trip cleanly.
   - Add Behat scenarios for hotspot attempt limits, Study Mode, and 3D library model loading.
   - Resolve remaining PHPUnit 11 deprecations/notices on Moodle 5.3.

---

## Phase 2 — v4.4.0 (DONE): Animated Library Models & Teacher Workflow

**Goal:** Showcase animation features out of the box and give teachers richer authoring and analytics tools.

0. **Carry-over from v4.3.0:** load the Draco, KTX2 and Meshopt decoders (about 110 KB) only when a model needs them, and make heatmap/study chunks truly lazy (they are fetched at start today).
1. **Animated Built-In 3D Library Models**
   - Upgrade *Mechanical Gearbox* (meshed gear rotation) and *Solar System* (planetary orbits) in `assets/library/` with real glTF keyframe animations, plus starter animation-synced hotspots.
   - Add 3 new CC0 educational models: *Human Heart* (biology/medicine), *4-Stroke Engine Cutaway* (mechanical engineering), and *Crystal Lattice / NaCl* (chemistry).
2. **Hotspot Layers (Visibility Groups)**
   - Allow teachers to tag hotspots into named layers (e.g., *Anatomy*, *Quizzes*, *Advanced Notes*) and let students toggle layers on/off in the viewer toolbar.
3. **Richer Analytics & Gradebook Insights**
   - Track time-on-model and per-hotspot attempt counts in `report.php` and Report Builder entities.
   - Add per-question difficulty / first-attempt pass rate to the CSV/Excel export and the 3D Heatmap panel.
4. **Portable Scene Packages (`.zip` Export / Import)**
   - Extend `export_scene` / `import_scene` so teachers can export a self-contained `.zip` containing the `.glb` model(s), hotspot media, guided tour, and quiz configuration for easy sharing between courses and schools.

---

## Phase 3 — v5.0.0: Interactive Authoring, Collaboration 2.0 & Ecosystem

**Goal:** Turn GEAR into a complete 3D/XR classroom platform for STEM and VET education.

1. **Guided Tour Keyframe Editor & Narration**
   - Add timeline-style reordering (drag-and-drop), per-step animation timestamps, clipping plane states, and optional recorded teacher audio narration per tour stop.
2. **Student 3D Submissions & Peer Review (Optional Mode)**
   - Optional activity mode where students upload their own `.glb` (e.g. from Blender, Tinkercad, FreeCAD, Fusion) and place explanatory hotspots for teacher grading directly on the 3D surface.
3. **Self-Hosted Collaboration Signaling & Classroom Polish**
   - Provide a documented Docker Compose template for a self-hosted PeerJS signaling server (for schools behind strict firewalls) with a one-click connection test in `settings.php`.
   - Add presenter laser-pointer color/trail persistence and synchronized clipping/animation playback in *Follow Presenter* mode.
4. **Open Educational 3D Model Repository (`codelabedu.com`)**
   - Publish a browsable catalog of ready-to-import GEAR `.mbz` activities and CC0 `.glb` scenes on `codelabedu.com`, linked directly from the Moodle activity setup screen.

---

## Priority Matrix

| Release | Focus | Effort | Impact | Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| **v4.3.0** | Lazy-loaded AMD chunks, `hotspots_ui.js`/`loader.js`, backup/restore & Behat tests | Medium | High (faster load & cleaner codebase) | None |
| **v4.4.0** | Animated `.glb` library models, Hotspot Layers, extended analytics, `.zip` scene export | Medium–High | High (immediate teacher & student value) | v4.3.0 |
| **v5.0.0** | Student 3D submissions, Tour audio/clipping keyframes, self-hosted PeerJS docs, model catalog | High | Transformative (full XR classroom suite) | v4.4.0 |

---

## Demo & Release Maintenance Checklist

- Keep `moodle-mod_gear/description.html` and `docs/description-plain.html` in sync before every Marketplace release (`node devtools/check-description.mjs mod_gear`).
- Rebuild `dist/mod_gear-<release>.zip` and push `codelabedu-demo` whenever new library models or demo activities are added.
- Verify `phpcs-gear.sh`, `check-review.mjs moodle-mod_gear`, ESLint/Stylelint, and `mod_gear_testsuite` (PHPUnit) on Moodle 4.5–5.3 before tagging each release.

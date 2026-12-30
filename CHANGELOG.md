# Changelog

All notable changes to mod_gear will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [5.2.1] - 2026-12-30

### Fixed
- The heatmap panel no longer fails with an "invalid parameter" error (the request had no activity id). Thanks to reha-charite-it for the report and the fix (pull request 16).
- Shared viewer (`mod_gear/embed`): a destroyed viewer frees its WebGL context at once, a model that cannot be loaded leaves no context or canvas behind, and a viewer that loses its context stops drawing.

## [5.2.0] - 2026-12-30

### Added
- Shared viewer (`mod_gear/embed`): initial camera preset support (`options.camera`, `getCamera()`, `setCamera()`) and per-marker colour support in `setMarkers()`.

## [5.1.0] - 2026-12-30

### Added
- Shared viewer (`mod_gear/embed`): multi-color part highlighting (`highlight(name, color)` and `highlightMany()`), camera reset (`resetCamera()`), animation play/pause (`pauseAnimation()`, `resumeAnimation()`, `isPlaying()`), auto-rotate toggle (`setAutorotate()`, `getAutorotate()`), optional wheel-zoom gating (`scrollZoom: false`), `webglcontextlost` callback, and keyboard controls (arrow keys to orbit, `+`/`-` to zoom, `R` to reset, `Space` to play/pause).
- Built-in model registry class `\mod_gear\local\library` so companion plugins (`tiny_gear`, `filter_gear`, `qtype_gear`) share a single source of truth for the library models.

## [5.0.1] - 2026-12-20

- Faster pages on the whole site: the Three.js library and the 3D viewer are no longer part of the JavaScript that Moodle loads on every page (first.js). They are now loaded only where a 3D model is shown.

## [5.0.0] - 2026-12-14

Release that brings together 4.6.0 to 4.10.0: guided tour keyframes and narration, student 3D submissions, peer review, the self-hosted PeerJS template with a connection test, the link to the free model catalog, and narration in the scene ZIP package. There is no breaking change; the major version marks the completion of the 5.0.0 plan. Upgrading from 4.5.0 or later adds the tables `gear_submissions` and `gear_peerreviews` and the fields `gear.submissionmode` and `gear.peerreviews`.

## [4.10.0] - 2026-12-14

### Added
- The scene ZIP package (export and import of a whole activity) now carries the narration of the guided tour steps in a `tour_audio/` folder. After an import the steps play their narration in the new activity, and the old narration of that activity is replaced. Packages from earlier versions still import (they just have no narration). Package format version 2.1.

## [4.9.0] - 2026-12-14

### Added
- **Peer review of student models (optional):** with *Students submit their own 3D model* on, the new setting *Reviews each student writes* (1 to 5) makes every student who handed in a model review that many classmates' models. The models with the fewest reviews are handed out first, nobody gets their own, and a student gets reviews only after handing in. The reviewer sees the model with the points the author marked and writes a rating (1 to 5) and a comment; the author sees the reviews as *Classmate 1, 2...* without names. Teachers see the names, and the submissions list has a *Reviews written / received* column. Reviews do not change the grade.
- New table `gear_peerreviews` and field `gear.peerreviews`, page `peerreview.php`, backup and restore of the reviews with user data, privacy export and deletion (the reviews a user wrote, and the reviews about their model).
- A model handed to a student for review can be opened by that student (file access), and by nobody else except its author and the teachers.

### Changed
- The "Known limits" of 4.7.0 no longer list peer review.

## [4.8.1] - 2026-12-14

### Added
- The activity settings page links to the free 3D model catalog (<https://codelabedu.com/gear-models>: eight CC0 glTF/GLB models with a browser preview and a ready-made demo course) under the model file picker.

## [4.8.0] - 2026-12-14

### Added
- **Self-hosted PeerJS server:** `docker/peerjs/` has a Docker Compose file and a short guide (nginx, HTTPS, WebSocket) for schools that do not want to use the public PeerJS cloud.
- **Connection test:** a *Test connection* button under *PeerJS server URL* in the plugin settings opens `peer_test.php` (administrators only), which asks the server for its description and reports an invalid URL, an unreachable server, a wrong HTTP code or an address that is not a PeerJS server.

## [4.7.0] - 2026-12-14

### Added
- **Student 3D submissions (optional mode):** the activity setting *Students submit their own 3D model* lets every student upload a `.glb` model (Blender, Tinkercad, FreeCAD, Fusion), give it a title and a description, click its surface to mark points and describe each one, then hand it in. Until it is graded the student can take it back and change it.
- **Grading:** teachers get a list of the submissions (`submissions.php`) and open a model in the same viewer with its points to give a grade and a feedback; the grade goes to the gradebook. In this mode the grade comes from the submissions, not from quiz points.
- New capability `mod/gear:submit` (students by default), table `gear_submissions`, file area `submission`, web service `mod_gear_save_submission_points`, AMD module `mod_gear/submission`.
- Backup and restore carry the submissions with user data; the privacy provider exports and deletes them with the model file.
- `mod_gear/embed` can draw marker spheres over the model (`setMarkers`, `focus`).

### Fixed
- A guided tour step that opens a hotspot kept the id of the original hotspot after the activity was duplicated or restored, so it opened the wrong hotspot or none; the ids are now remapped.
- The animation speed menu showed "1Â—" instead of "1×".

### Known limits
- Peer review (students looking at each other's models) is not part of this release.
- Only `.glb` files are accepted; the model is displayed as it is, without the activity tools.

## [4.6.0] - 2026-12-14

### Added
- **Guided tour keyframes:** every step now remembers the cross-section (axis, position, direction) next to the camera view and the explode state, and shows it again when the step opens. A step can have a narration, recorded in the browser or uploaded as an audio file (webm, ogg, mp3, m4a, wav); students get a player in the tour panel and nothing plays on its own.
- **Reorder by dragging:** teachers see the list of steps in the tour panel; drag a step to a new place or click one to jump to it. The arrow buttons still work.
- New file area `tour_audio` (served to people who can view the activity, included in backup and restore, removed with the activity) and `upload_tour_audio.php` (manage capability, session key, file type checked by content).

### Fixed
- The explode state of a tour step was dropped when the tour was saved; it is now kept.

### Known limits
- Scene zip packages do not carry tour narration yet; a step imported from a package has no narration.

## [4.5.0] - 2026-12-13

### Added
- **`mod_gear/embed` AMD module:** a small display-only viewer (orbit, animation clips, picking and highlighting of model parts) for other plugins, built as its own bundle on the shared `mod_gear/three` module. It is used by the new filter_gear, tiny_gear and qtype_gear plugins; the activity viewer is unchanged.

## [4.4.0] - 2026-12-11

### Added
- **Animated library models:** Mechanical Gearbox (meshing gears, clip Run) and Solar System (planets orbit, clip Orbit) with real glTF keyframes and starter hotspots tied to an animation moment. New models: Human Heart (clip Beat), 4-Stroke Engine (clip Cycle) and Sodium Chloride Crystal (clip Rotate). The generator is the maintainer script make-gear-library.mjs.
- **Hotspot layers:** optional layer name per hotspot; students switch layers on and off in the viewer, and hidden hotspots are neither drawn nor clickable.
- **Analytics:** time spent with the model (view_time events stored in the duration column), per quiz first try pass rate, attempts per student and error rate in report.php, the heatmap panel and a CSV download of the question analysis. Time in model is also a column of the student progress table and its download.
- **Portable scene packages:** export as a zip with the scene JSON, the model files and the hotspot audio and video; import replaces the models and hotspots of the target activity. The package is validated (file types, paths, size) before it is unpacked. The plain scene JSON export and import still work.

### Changed
- The export button now downloads the zip package; the scene JSON import also accepts a zip.

## [4.3.0] - 2026-12-11

### Changed
- **Shared Three.js module and on-demand chunks:** `amd/build` now holds `three.min.js` (only the Three.js names the plugin uses) and a lean `viewer.min.js`. These are loaded on demand with `import()`: `usdz_export` (iOS AR Quick Look), `sync` (collaboration, only when it is enabled), `measure`, `analytics_ui` and `ai_annotate`. The first load goes from 965 KB to about 800 KB; the chunks add 46 KB only when used. `Gruntfile.js` builds all bundles; the maintainer script `gen-gear-three-exports.mjs` regenerates the name list in `amd/src/three.js` when new Three.js names are used.
- **Viewer modularization finished:** `amd/src/hotspots_ui.js` (raycasting, tooltips, navigation menu, popups, hotspot form) and `amd/src/loader.js` (glTF, Draco, KTX2 and Meshopt loader setup, progress, auto-framing) are mixed into the viewer; `viewer.js` is down from 2,880 to about 1,000 lines. YouTube and Vimeo embed URLs are built by one helper.

### Tests
- Backup and restore test for `maxAttempts`, `animClip`, `animTime` and `scene_config`; the test duplicates the activity with the Moodle 5.2+ API when it exists.
- Behat scenarios for Study Mode and heatmap controls per role and the built-in library on an empty activity.
- Tests keep the `@covers` and `@dataProvider` doc-comments: the Moodle 4.5 code checker and PHPUnit 9.6 do not read attributes. Move to attributes when 4.5 support ends.

## [4.2.0] - 2026-12-11

### Changed
- **Frontend Modularization:** Extracted cohesive ES modules out of monolithic `amd/src/viewer.js` and `amd/src/tools.js` while keeping all public class methods backwards-compatible:
  - `amd/src/xr.js`: WebXR AR/VR session handling, VR hand controllers, and unified iOS AR Quick Look (static USDZ URL or on-the-fly `USDZExporter`).
  - `amd/src/ai_annotate.js`: Named-part extraction, AI auto-annotation, topic prompt modal, and content generation.
  - `amd/src/measure.js`: 2-point distance and 3-point angle 3D measurement tools and raycasting helpers.
  - `amd/src/analytics_ui.js`: 3D Analytics Heatmap, Study/Flashcard mode, printable Study Sheet export, and model geometry/material stats.

## [4.1.0] - 2026-12-11

### Added
- **iOS AR Quick Look (`USDZExporter`):** On iOS/iPadOS browsers that support `<a rel="ar">` without WebXR `immersive-ar`, the AR button stays active and exports the loaded 3D models on the fly to `.usdz` (`quickLookCompatible: true`) to launch native AR Quick Look.
- **glTF Animation Timeline Scrubber & Hotspot Sync:** Added an interactive timeline range slider and live `MM:SS.d` readout to the animation panel in `amd/src/extras.js`, plus optional animation clip and timestamp binding (`animClip` / `animTime`) with one-click time capture in the hotspot editor so opening a hotspot seeks and pauses the model on the exact animation frame.

## [4.0.1] - 2026-12-11

### Added
- **Per-Hotspot Quiz Attempt Limit (`maxAttempts`):** Optional attempt cap per quiz hotspot (`0` = unlimited) in the hotspot editor, enforced server-side in `mod_gear_submit_quiz` using existing `gear_tracking` records (no schema migration required), with remaining-attempts feedback in the quiz popup and PHPUnit coverage (`test_quiz_maxattempts_limit`).

### Changed
- **Safe DOM Construction:** Replaced all remaining `innerHTML` and `insertAdjacentHTML` assignments in `amd/src/extras.js`, `amd/src/modals.js`, and `amd/src/viewer.js` with `document.createElement`, `textContent`, `replaceChildren`, and a shared `iconEl` helper in `amd/src/dom.js`.
- **Packaging:** Synced `package.json` version with `version.php` (`4.0.1`).

## [4.0.0] - 2026-11-15

### Added
- **3D Pin-Drop Quiz (`pin`):** New spatial quiz type where students click directly on a 3D surface location and the server grades Euclidean 3D distance against a configurable tolerance radius (`pinRadius`), with target coordinates stripped from student responses.
- **3D Assembly / Reorder (`assembly`) & Sequence Mesh Quiz (`sequence`):** New multi-step spatial quiz types where students click 3D parts in exact order (`targetSequence`); in `assembly` mode, the model auto-explodes and each clicked part snaps back into place.
- **3-Point Angle Measurement Tool:** Measure vertex angles (`A–B–C`) in degrees directly on 3D model surfaces alongside 2-point distance measurement.
- **3D Analytics Heatmap (`mod_gear_get_heatmap_data`):** Managers can toggle color-coded 3D halos and error-rate/view summaries directly on the 3D scene.
- **Student Study / Flashcard Mode:** Blur/hide hotspot labels so students can self-test and track revealed hotspots without affecting Gradebook scores.
- **Guided Tour View Capture & Auto-Tour:** One-click *Capture current view* (camera + explode state) and *Generate tour from hotspots* in the Guided Tour editor.
- **Live Classroom 3D Surface Ink:** Presenters can draw persistent 3D ink strokes directly on the model surface and broadcast/clear them in real time over PeerJS.
- **3D Model Library (`assets/library/`):** Built-in catalog of 5 multi-part CC0-style educational models (*Mechanical Gearbox*, *Plant Cell*, *Water Molecule*, *Solar System*, *DC Electric Motor*) with starter hotspots and quizzes for instant activity setup.
- **PDF / HTML Study Sheet Export:** One-click printable study sheet (`templates/study_sheet.mustache`) embedding the current 3D snapshot and all unlocked hotspots/quiz prompts.
- **Before / After Split View & Model Optimization Stats:** Scissor-based split comparison slider (solid vs. wireframe) and live mesh/triangle/material breakdown inside the Parts Inspector.
- **AI Tour Narration, Mobile In-App View & Code Quality:** AI narration enrichment in Auto-Tour, `inApp="true"` Moodle App embedding, reduced ESLint complexity in `viewer.js`, and expanded PHPUnit coverage (`test_mesh_quiz_and_v3_scene_config`).

## [3.0.0] - 2026-11-15

### Added
- **Exploded View, Part Inspector & X-Ray:** Interactive assembly explosion slider (0%–100%, persisted in `scene_config`), global X-Ray wireframe mode, and click-to-inspect part isolation/hiding/X-Ray.
- **Studio Lighting (PMREM) & Presentation Mode:** Procedural `RoomEnvironment` lighting presets (*Default*, *Studio*, *Workshop*, *Dark Lab*) and fullscreen projector-ready Presentation Mode with Auto-Turntable.
- **Live Classroom Collaboration:** Real-time 3D Laser Pointer (`Alt` + pointer move) and **Broadcast / Follow Presenter** camera & explode sync over PeerJS data channels.
- **AI Auto-Annotate (`mod_gear_auto_annotate`):** Extracts named 3D meshes from the scene and uses Moodle AI to generate info and quiz hotspots automatically.
- **Click-the-Part Mesh Quiz, 3D Callout Lines & Time-Trial Stopwatch:** New `mesh` quiz type where students click directly on a 3D part to answer, optional 3D callout leader lines on hotspots, and a live Time-Trial stopwatch badge.
- **Mustache Refactoring:** Moved floating scene tool panels into `templates/tools_panels.mustache` rendered via `core/templates`.

## [2.0.0] - 2026-11-15

### Added
- **Per-Hotspot Question Bank Category Rotation (#13):** Teachers can link a quiz hotspot to a Moodle question bank category (`mod_gear_get_bank_categories`). Each student deterministically receives a question from that category pinned to the hotspot's 3D position and graded server-side without exposing answers.
- **Bundled Sample 3D Scene:** Empty GEAR activities now offer teachers (`mod/gear:manage`) a **Load sample 3D scene** button that loads a lightweight built-in `assets/sample_gear.glb` model with two starter hotspots (`info` and `quiz`).
- **Tests:** Added PHPUnit tests `test_load_sample_scene()` and `test_bank_category_rotation()`.

### Changed
- **Frontend Modularization:** Extracted quiz form/popup/submission logic into `amd/src/quiz.js` and help/leaderboard modals into `amd/src/modals.js`, rebuilding `amd/build/viewer.min.js`.
- **CI Optimization:** Limited `Moodle Plugin CI` push trigger to `main` with `concurrency.cancel-in-progress` to avoid duplicate runs on tag pushes.

## [1.9.1] - 2026-11-15

### Fixed
- **3D model upload regression (#14):** Reverted `accepted_types` in `mod_form.php` to `'*'` so `.glb`, `.gltf`, `.bin`, and `.usdz` files are accepted on standard Moodle sites without manually registering custom MIME types, and added server-side extension validation in `mod_gear_mod_form::validation()`.

### Security & Hardening
- **`upload_media.php`:** Added course/site upload size enforcement (`get_max_upload_file_size`), MIME type verification via `finfo`, and localized error messages (`lang/en/gear.php`, `lang/sr/gear.php`).
- **`composer.json` & Marketplace description:** Aligned PHP requirement to `^8.2` and updated `description.html` with v1.9 highlights.

## [1.9.0] - 2026-10-21

### Added
- **3D Scene Tools:**
  - **Snapshot PNG Export:** Teachers and students can download a clean, high-resolution PNG screenshot of the current 3D viewport via the camera button (`gear-[cmid]-[timestamp].png`).
  - **Cross-Section / Clipping Plane:** Interactive cross-section tool for exploring interior structures of 3D models (machinery, biology, geology) across X, Y, or Z axes with a percentage slider, direction flip, and persistence via *Save as default*.
  - **3D Measurement Tool:** Measure real distances on model surfaces by raycasting two points; displays 3D markers, connecting line, and floating distance badge formatted in metric units (mm, cm, m), with Escape/Clear cancellation.
- **File & Scene Management:**
  - **Direct Hotspot Media Upload:** Teachers can directly upload audio and video files in the hotspot form into the Moodle `hotspot_media` file area without external hosting; served via `gear_pluginfile()` with streaming/inline playback.
  - **Scene JSON Export and Import:** Teachers can export the entire scene (camera view, clipping plane, hotspots, quizzes, and relative prerequisites) to `.gear.json` and import it into another GEAR activity with automatic ID and dependency remapping.
- **Testing & Tooling:**
  - Expanded unit and integration test coverage (`tests/external_test.php`, `tests/backup_restore_test.php`, and `tests/behat/basic.feature`).
  - Modularized `amd/src/tools.js` class for 3D viewport tools.

## [1.8.0] - 2026-10-17

### Added
- **Quiz types:** besides one correct answer, a quiz hotspot can have several correct answers (check boxes, the student has to select exactly the right ones) or a typed answer (list of accepted answers, `*` wildcard, optional case sensitivity). Checked on the server (`gear_quiz_answer_is_correct()`); students never receive the answers. The question bank import also takes multiple answer and short answer questions.
- **Student progress in the analytics report:** every student (by group, without the teachers) with opened hotspots (of the hotspots available to that student), solved quizzes, points, grade and last activity; a details page per student (views per hotspot, quiz attempts, best score, locked hotspots); download as CSV, Excel, ODS and the other Moodle data formats (`classes/local/student_report.php`, PHPUnit test).
- **Heavy models and phones:** KTX2 (Basis Universal) textures are supported (self-hosted transcoder in `vendorjs/basis/`); the render resolution is capped at 1.5 on touch screens and at 1 for models above 500,000 triangles; teachers get a warning for models above 1 million triangles with a hint to simplify or compress them.
- The release workflow checks that the tag matches `$plugin->release` in `version.php`.
- **Questions from the question bank:** the quiz fields of the hotspot form have an *Import from question bank* button (single answer multiple choice and true/false questions of the course; Moodle 4.5 course context and the question banks of Moodle 5.x). The hotspot gets a copy of the text and the answers (images are not copied); options that contain commas are kept intact. New web service `mod_gear_get_bank_questions` (capability `mod/gear:manage`).
- **Report Builder source** *GEAR activity tracking*: custom reports (and aggregation, for example a count of hotspot views per student) over the tracked actions of the users, with the course, activity, user, action, time and duration. Tests for the source (`tests/reportbuilder`).
- **Animations:** the clips of a glTF model (play/pause, clip and speed selection, off by default under *reduced motion*); the teacher saves the default clip, speed and autoplay with *Save as default*.
- **Material variants** (`KHR_materials_variants`): a selector in the viewer; the teacher saves the default variant.
- **Guided tour:** the teacher walks the scene and adds steps (title, text and the current camera view); students follow them with *Previous/Next*, the camera flies to each view (jumps under *reduced motion*), the step text is read out by screen readers. Steps are stored in the scene configuration (no database change, included in backups) and validated on the server (at most 30 steps). A step can also open a hotspot, play an animation clip and show a material variant when the student reaches it (a hotspot that is still locked for the student is skipped).
- `mod_gear_save_scene_config` accepts the optional `animation`, `variant` and `tour` parameters next to `camera`.
- **Text alternative for the 3D scene:** a *Scene description* field in the activity settings (stored in the scene configuration); the canvas label uses it, or the activity name and the number of hotspots, and a visually hidden list of hotspots lets screen reader and keyboard users open every hotspot.
- Developer tooling: end-to-end chat check with a local PeerJS server (`devtools/check-gear-chat.mjs`), modal and scene description checks.

### Changed
- **Moodle app:** the app view was a raw template that the app could not show; it is now rendered on the server and shows the description, the student's progress (hotspots, quizzes, points) and a button that opens the 3D scene in the browser with automatic login (the WebGL/WebXR viewer needs a browser).
- Accessibility, checked with axe-core on the viewer, tour, help dialog and hotspot form (0 violations, `devtools/check-gear-axe.mjs`): the hotspot color and size controls have accessible names, hotspot popup and form headings are `h3` (no skipped heading level).
- Browser pop-ups are replaced by Moodle dialogs: the delete confirmation (`Notification.deleteCancelPromise`) and the topic dialog of the AI assistant (`core/modal_save_cancel`, focus in the field, Enter confirms).
- Chat messages show the user that the server lists for the sending peer ("User 7") instead of a name the message claims; the label and the viewer texts that were hard coded in English (error title, points awarded, hotspot fallback name, canvas label) are language strings now.
- The viewer source has no ESLint warnings any more; the hotspot list code is split into smaller methods.

### Verified
- Chat between two browsers over WebRTC with a local PeerJS server (message delivered, sender label correct, PeerJS loaded lazily).

## [1.7.1] - 2026-10-16

### Added
- PHPUnit test suite (`lib_test`, `external_test`, `privacy/provider_test`, `backup_restore_test`), data generator (`mod_gear_generator`), and Behat feature tests.
- Activity events (`quiz_submitted`, `hotspot_created`, `hotspot_updated`, `hotspot_deleted`, `model_updated`, `report_viewed`) and scheduled task `cleanup_sessions`.
- Course reset callbacks (`gear_reset_userdata`) and user outline/complete reports.
- `thirdpartylibs.xml` and `readme_moodle.txt` metadata for bundled Three.js and PeerJS.
- Accessibility: help, leaderboard and hotspot popups are real dialogs (`role="dialog"`, labelled, Escape closes, Tab stays inside, focus returns to the opener); icon buttons have accessible names; the chat is a live log; keyboard navigation announces the focused hotspot through a status region.
- `prefers-reduced-motion` is respected (no tooltip transition, hotspot blinking or pulsing).
- Teacher and student guides in `docs/`.
- **AR on iPhone and iPad:** upload a `.usdz` file with the same name as the model (for example `engine.glb` and `engine.usdz`) and Safari opens it in AR Quick Look (Apple does not offer WebXR AR on iOS). Experimental: it has been tested with a simulated Safari only, not on a device.
- **Completion rules** (Moodle custom completion API): *open every hotspot* (teleport points and still locked hotspots do not count) and *earn at least N quiz points*; they are evaluated when a hotspot is opened or a quiz answered and are shown on the course page.
- **Group mode** (`FEATURE_GROUPS`, `FEATURE_GROUPINGS`): with separate groups the leaderboard and the shared session show only members of the user's groups.
- Compressed models: **Draco** and **Meshopt** compressed glTF/GLB files load (the Draco decoder is self-hosted in `vendorjs/draco/`).
- Loading progress in percent and a visible error message when a model cannot be loaded (before, a blue placeholder cube replaced it silently).
- **Several models in one scene**: the transform of every model is saved with *Save Current View* (before, only the first one), and hotspots can be placed on any of them.
- The AI assistant now uses the **Moodle AI subsystem** (`core_ai`, `generate_text` action): the administrator configures providers, models, rate limits and logging in Site administration > General > AI, and every user has to accept the Moodle AI usage policy once. The button is shown only when the assistant is enabled in the GEAR settings, a provider supports text generation and the AI tools are not switched off for the course. Quiz answers are cut out of the model's text even when it adds markdown or a sentence around the JSON.
- Admin settings `collab_enabled` (collaborative mode, off for new installs) and `peerjs_server` (optional own PeerJS server); on upgrade the mode stays enabled where it was already in use.
- `gear_sessions.peerid`: every browser session uses a random WebRTC peer id that is shared only through the session list.

### Security
- `track_event` accepts only `ar_start`, `vr_start` and `hotspot_click` (size-limited JSON, no guests); quiz scores can no longer be forged, as they come from `submit_quiz` only.
- `save_hotspot` verifies that the hotspot and model belong to the activity, validates the type and JSON fields and cleans the content.
- The correct quiz answer is no longer sent to users who cannot manage the activity; hotspot content is cleaned on output.
- `report.php` takes hotspot titles from the hotspot table and escapes all output (stored XSS).
- `gear_pluginfile` requires `mod/gear:view`, serves only the `model` area as a download and no longer sends a CORS wildcard.
- Viewer: chat messages, quiz feedback and tooltips no longer insert untrusted text as HTML.
- Hotspots that require a quiz are no longer sent to students until the quiz is solved (before, the content was in the network response and unlocking was lost on reload); `submit_quiz` refuses locked quizzes.
- WebRTC: peer ids are random instead of `mod_gear_<activity>_<user>`, incoming calls and chat connections are accepted only from participants of the session list, and guests cannot join.

### Fixed
- **The AR and VR buttons were always disabled**, even in browsers with WebXR: the support flags were never stored, and the buttons were wired before WebXR was checked.
- Editing the activity settings no longer resets the saved camera and the hotspot checkboxes.
- The viewer is no longer started for an activity without a model.
- Grades are scaled so that the points of all quiz hotspots equal the full grade; the grade item and sessions are removed with the activity.
- Restore remaps `requires_id` of hotspots and skips tracking rows of users that were not restored; backup annotates the users.
- Missing `error:*` and Serbian `hotspotscale_help` strings; declared PeerJS in privacy metadata and fixed session export subcontext.
- The model file picker accepts only `.glb`, `.gltf`, `.bin` and images (20 files).
- Grades counted only one quiz submission per user (the query returned one row per user); every submission is now considered and the best score per hotspot is kept.
- Leaderboard and collaborative session list selected too few user name fields for `fullname()`.
- Quiz feedback used a core string that does not exist (`incorrect`); the plugin's own strings are used.
- Tooltip was a live region that was re-announced on every mouse move.

### Changed
- **Upgrade note:** the plugin's own OpenAI API key and model settings (`ai_apikey`, `ai_model`) were removed. After the upgrade configure an AI provider with text generation in Moodle's AI settings; the GEAR setting *Enable AI Assistant* stays as it was.
- Requires Moodle 4.5 or later (supported 4.5 to 5.3). Templates use Bootstrap 5 classes.
- Removed the unimplemented custom completion rules flag and unused `completion_type` column; added `timecreated` to `gear_hotspots` and `userid` foreign keys.
- Performance: the 3D scene is not rendered while the tab is hidden or the canvas is scrolled out of view, session polling pauses in a hidden tab, GPU resources and listeners are released when the page is left, and PeerJS is loaded only when a second participant joins the session.
- CI now runs PostgreSQL 16 (required by Moodle 5.2+) and tests Moodle 4.5 and 5.0 to 5.3.
- The viewer source is split into modules: `amd/src/viewer.js` (scene), `sync.js` (collaborative mode and WebRTC) and `dom.js` (safe text, dialogs); all are bundled into `amd/build/viewer.min.js`. ESLint warnings went from 43 to 21 (the rest are `window.confirm/prompt` and promise style).
- Moved `peerjs.min.js` out of `amd/src/` into `vendorjs/`; scoped CSS variables and rules to `.path-mod-gear` / `.gear-activity`.

## [1.7.0] - 2026-04-14

### Added
- **Hotspot Scale Control**: Teachers can now configure default hotspot diameter via activity settings form (0.1 to 3.0 scale)
- **Keyboard Navigation**: Full keyboard accessibility for 3D viewer - Tab to focus, Arrow keys to navigate hotspots, Enter/Space to activate, Escape to close tooltips
- **Screen Reader Support**: Tooltips now include `role="tooltip"`, `aria-live="polite"`, and `aria-label` attributes for proper screen reader announcements
- **Touch/Long-Press Support**: Mobile users can long-press (0.5s) on hotspots to view tooltips with haptic feedback on supported devices
- **Tooltip Animations**: Smooth fade-in/fade-out transitions with scale animation (200ms duration) for improved user experience
- **Visual Focus Indicator**: Canvas shows outline highlight when focused for keyboard users

### Changed
- Canvas is now focusable with `tabindex="0"` and `role="application"` for better accessibility
- Tooltip icons marked as `aria-hidden="true"` to prevent screen reader redundancy

## [1.6.0] - 2026-04-09

### Changed
- **Three.js Upgrade**: Migrated from Three.js r128.0 (2021) to r160.0 (2024), gaining 3+ years of security patches, performance improvements, and WebXR enhancements
- **ES Module Architecture**: Replaced legacy global `THREE` object with modern ES module imports (`import * as THREE from 'three'`)
- **Self-Hosted Dependencies**: Eliminated CDN dependencies for Three.js - now bundled locally via Rollup for improved reliability and performance
- **Build System**: Added Rollup bundler to convert ES modules to AMD format for Moodle compatibility
- **Deprecated APIs**: Updated `THREE.sRGBEncoding` to `THREE.SRGBColorSpace` (r152+ standard)
- **Hotspot Visibility**: Increased default hotspot scale from `1.0` to `1.5` and geometry from `0.08` to `0.12` radius for better visibility

### Added
- **Hover Tooltips**: Interactive tooltips showing hotspot type icon, title, and description on hover (see `docs/TOOLTIP_SYSTEM.md`)
- **Smart Positioning**: Tooltips follow mouse cursor with automatic edge detection to stay on-screen
- **Type-Specific Icons**: Font Awesome icons for each hotspot type (info, quiz, audio, video, teleport)
- Rollup configuration (`rollup.config.js`) for ES module bundling
- New build dependencies: `three`, `@rollup/plugin-node-resolve`, `@rollup/plugin-commonjs`, `rollup`, `grunt-rollup`
- Documentation: `docs/TOOLTIP_SYSTEM.md` with tooltip system details

### Removed
- CDN script loading for Three.js core, OrbitControls, TransformControls, and GLTFLoader from `view.php`

### Migration Notes
- See `MIGRATION_COMPLETE.md` for detailed migration guide and testing checklist
- No database changes required - fully backward compatible
- Run `npm install && npx grunt amd` to rebuild after updating

## [1.5.0] - 2026-04-05

### Added
- **WebXR Controllers**: Full hand tracking and laser pointer support for VR headsets to interact manually with hotspots.
- **Text Chat**: Added real-time Peer-to-Peer text chat using WebRTC Data Channels in the collaborative mode, alongside the existing voice chat.
- **Analytics Dashboard**: Added `report.php` offering visual bar charts and tabular tracking metrics (hotspot clicks, VR starts, etc.) for teachers with `mod/gear:manage` capabilities.
- Added Analytics button dynamically to the viewer header interface if the user has management permissions.

## [1.4.0] - 2026-04-05

### Added
- **Visual Authoring Gizmo**: Integrated `THREE.TransformControls` so teachers can move and position hotspots seamlessly dragging them along X/Y/Z axes in the 3D space, instead of manually clicking points.
- **WebRTC Spatial Voice Chat**: Integrated PeerJS for serverless P2P voice communication. Users' microphones are automatically spatialized as `THREE.PositionalAudio` attached to their collaborative avatars.
- **Auto Text-to-Speech (TTS)**: Added a native browser-based Speech Synthesis engine. Users can click the speaker icon on any Info hotspot to have its content narrated aloud automatically.
- **Gamification & Branching Scenarios**: Hotspots can now be locked until a specific quiz is completed correctly. This enables "Escape Room" style learning where solving puzzles unlocks new areas or information.
- **Teleport Waypoints**: A new hotspot type that doesn't show a popup but instead seamlessly flies the camera to a new location in the 3D scene, ideal for guided navigation.
- **Popup Animation**: Unlocked hotspots now appear with a smooth scaling "pop" animation when their condition is met.

### Changed
- **Performance Optimization**: Significant framerate improvements for mobile devices and WebXR by dynamically capping device pixel ratios and hinting `high-performance` power preference to the GPU.

## [1.3.0] - 2026-04-04

### Added
- **Video hotspot type**: authors can now attach a video URL to any hotspot, supporting both direct video files (`.mp4`, `.webm`, `.ogg`) and embedded iframes (YouTube, Vimeo, etc.)
- Video playback rendered inside the hotspot popup via a responsive `<video>` element or `<iframe>` depending on the URL type
- New language strings (`video_url`, `video_url_help`, `hotspot_type_video`) in English and Serbian

## [1.2.2] - 2026-04-03

### Fixed
- Removed `Zone.Identifier` Windows metadata file from the plugin package that caused `core_plugin/corrupted_archive_structure` validation error during Moodle plugin installation
- Improved ZIP build process to exclude all Windows/macOS metadata files

## [1.2.1] - 2026-03-29

### Changed
- Removed dev-only `vendor/` and `node_modules/` from the published plugin package
- Updated GitHub Actions release workflow to exclude dev dependencies and configuration files
- Added `.gitattributes` to ignore development files in `git archive` exports

## [1.2.0] - 2026-03-18

### Added
- Fully implemented Privacy Provider (GDPR) for mod_gear (metadata, export, and deletion of user tracking and session data)
- Declared external location link (OpenAI) in Privacy Provider for transparency

### Changed
- Replaced direct PHP `curl_init()` with Moodle's `\curl` wrapper for OpenAI API calls to support site proxy and security settings
- Reordered language strings (English and Serbian) alphabetically per Moodle standards
- Successfully minified `viewer.js` with correct `async/await` syntax in AMD modules
- Updated plugin version to 2026031800

### Fixed
- HTML validation error in `hotspot_popup.mustache` (moved `div` out of `h4`)
- Repaired `async/await` scope issues in `viewer.js` that was preventing minification

## [1.1.0] - 2026-03-11

### Added
- Localized editor instructions for adding hotspots (Shift + Click)
- Enhanced Instructions modal with localized strings for all controls
- New language strings for help modal categories

### Changed
- Improved "Save Current View" label to "Save Current View (Set as default)" for clarity
- Minified viewer.js and updated sourcemaps

## [1.0.0] - 2026-03-10

### Added
- Real-time Multi-user Collaborative mode with avatars
- Spatial Audio Guides (Three.js PositionalAudio)
- In-world Quiz functionality with automated grading
- Global Leaderboard system
- AI Content Assistant (OpenAI integration)
- Admin settings for AI configuration (API key, Model)
- User interaction tracking system

### Fixed
- Quiz results aggregation logic in Leaderboard
- Missing trackEvent calls in viewer.js
- Database field access in grading logic
- Security: Removed sensitive files and API keys from repository

## [0.2.0] - 2026-02-05

### Added
- Moodle 5.0/5.1 support
- MariaDB support in CI testing
- Source maps for AMD modules

### Changed
- Updated CI workflow to test multiple Moodle versions
- Language strings ordered alphabetically per Moodle standards

### Fixed
- ESLint errors (THREE.js global, curly spacing, case declarations)
- Stylelint CSS errors
- Mustache template example context
- PHPDoc documentation

## [0.1.0] - 2026-02-04

### Added
- Initial release
- 3D model viewer with Three.js
- AR mode support (WebXR)
- VR mode support (WebXR)
- Interactive hotspots
- Auto-rotate functionality
- Fullscreen mode
- English and Serbian language support
- Activity completion tracking
- Course module integration
- GitHub Actions CI/CD
- Moodle 4.4+ compatibility

[Unreleased]: https://github.com/blagojevicboban/moodle-mod_gear/compare/v1.7.1...HEAD
[1.7.1]: https://github.com/blagojevicboban/moodle-mod_gear/compare/v1.7.0...v1.7.1
[1.7.0]: https://github.com/blagojevicboban/moodle-mod_gear/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/blagojevicboban/moodle-mod_gear/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/blagojevicboban/moodle-mod_gear/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/blagojevicboban/moodle-mod_gear/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/blagojevicboban/moodle-mod_gear/compare/v1.2.2...v1.3.0
[1.2.2]: https://github.com/blagojevicboban/moodle-mod_gear/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/blagojevicboban/moodle-mod_gear/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/blagojevicboban/moodle-mod_gear/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/blagojevicboban/moodle-mod_gear/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/blagojevicboban/moodle-mod_gear/compare/v0.2.0...v1.0.0
[0.2.0]: https://github.com/blagojevicboban/moodle-mod_gear/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/blagojevicboban/moodle-mod_gear/releases/tag/v0.1.0

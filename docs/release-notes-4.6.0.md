# GEAR 4.6.0

Requires Moodle 4.5 LTS or later (tested on 4.5, 5.0, 5.1, 5.2 and 5.3) and PHP 8.2 or later. There are no database changes. This is the first part of the 5.0.0 plan (tour keyframes and narration).

## New

- **Cross-section and explode state per tour step:** a step stores the section plane (axis, position, direction) and the explode factor together with the camera view and restores them when it opens.
- **Narration per tour step:** record it in the browser or upload an audio file. Students get a player in the tour panel; nothing plays automatically.
- **Drag-and-drop order:** teachers see the list of steps and can drag a step to a new place or click it to jump there.

## Fixed

- The explode state of a tour step was dropped on save.

## Verified

- PHPUnit on Moodle 5.3 (MariaDB 11.4, PHP 8.3): external services including the new narration and cross-section test.
- Coding standard and ESLint clean.
- Browser check `devtools/check-gear-tour2.mjs`: upload gives a player in the form, narration persists and is served, drag reorder persists, no console errors.

Known limit: scene zip packages do not carry tour narration yet.

Full list of changes: [CHANGELOG.md](../CHANGELOG.md).

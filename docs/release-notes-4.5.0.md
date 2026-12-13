# GEAR 4.5.0

Requires Moodle 4.5 LTS or later (tested on 4.5, 5.0, 5.1, 5.2 and 5.3) and PHP 8.2 or later. There are no database changes and no change to the activity itself.

## New

- **`mod_gear/embed` viewer module:** a small display-only viewer for other plugins. It shows a model with orbit and zoom, plays an animation clip, turns automatically if asked, and can pick and highlight a part of the model by name. It has no hotspots, tools, collaboration or XR, so it stays light.
- **Shared Three.js build:** the module is its own bundle (`amd/build/embed.min.js`, 146 KB) on top of the existing `mod_gear/three` module, so a page that shows a model next to a GEAR activity downloads Three.js once.
- **New plugins built on it:** [filter_gear](https://github.com/blagojevicboban/moodle-filter_gear) shows a model in any page, book, lesson or label; [tiny_gear](https://github.com/blagojevicboban/moodle-tiny_gear) inserts it from TinyMCE; [qtype_gear](https://github.com/blagojevicboban/moodle-qtype_gear) is a question type where the student clicks the right part of a model. They need mod_gear 4.5.0 or later.

## Improved

- `Gruntfile.js` builds entry points for other plugins (`standalone`), which the activity viewer never imports.
- Marketplace description and README mention the new plugin family.

## Verified

- PHPUnit on Moodle 5.3 (MariaDB 11.4, PHP 8.3): 33 tests, 966 assertions.
- Moodle Plugin CI green on Moodle 4.5 to 5.3.
- Browser check with the three new plugins in WSL Moodle 5.3 (`devtools/check-gear-embed.mjs`): model on a page, a click picks a part in a quiz question, the editing preview and the TinyMCE dialog work, with no console errors.

Full list of changes: [CHANGELOG.md](../CHANGELOG.md).

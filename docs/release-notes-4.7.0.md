# GEAR 4.7.0

Requires Moodle 4.5 LTS or later (tested on 4.5, 5.0, 5.1, 5.2 and 5.3) and PHP 8.2 or later. The upgrade adds one setting and one table. Second part of the 5.0.0 plan.

## New

- **Students submit their own 3D model (optional mode):** a student uploads a `.glb` model, marks points on its surface, describes each point and hands the model in. The activity setting is *Students submit their own 3D model*; it is off by default.
- **Grading:** teachers see the list of submissions, open a model with its points and give a grade and a feedback. The grade goes to the gradebook.
- **Privacy, backup and restore:** the submissions are exported and deleted by the privacy provider and are kept in backups that include user data. New capability `mod/gear:submit`.

## Fixed

- A guided tour step that opens a hotspot kept the old hotspot id after the activity was duplicated or restored. The ids are now remapped.
- The animation speed menu showed a broken multiplication sign.

## Verified

- PHPUnit on Moodle 5.3 (MariaDB 11.4, PHP 8.3): 41 tests, 1008 assertions, including points cleaning, rules for saving, gradebook grades, privacy export and delete, saving the model from the form and a course backup and restore with user data.
- Coding standard and ESLint clean.
- Browser check `devtools/check-gear-submission.mjs`: student marks a point, saves it, hands in; the list and the grade form work; the student sees the grade. No console errors.

Known limits: no peer review yet; only `.glb` files.

Full list of changes: [CHANGELOG.md](../CHANGELOG.md).

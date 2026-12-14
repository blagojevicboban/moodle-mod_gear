# GEAR 4.10.0

Requires Moodle 4.5 LTS or later (tested on 4.5, 5.0, 5.1, 5.2 and 5.3) and PHP 8.2 or later. No database change. Last item of the 5.0.0 plan.

## New

- **Tour narration in the scene package:** exporting an activity as a ZIP now includes the recorded or uploaded narration of the guided tour steps, and importing the package restores it in the new activity (the narration the activity had before is replaced). Narration used to stay behind when a scene was moved to another course or site. Older packages still import.

## Verified

- PHPUnit on Moodle 5.3 (MariaDB 11.4, PHP 8.3): scene package tests including a round trip of the narration and a refusal of foreign file types in the narration folder.
- Coding standard clean.

Full list of changes: [CHANGELOG.md](../CHANGELOG.md).

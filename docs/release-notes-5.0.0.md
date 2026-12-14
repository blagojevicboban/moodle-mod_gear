# GEAR 5.0.0

Requires Moodle 4.5 LTS or later (tested on 4.5, 5.0, 5.1, 5.2 and 5.3) and PHP 8.2 or later. Upgrading from 4.5.0 adds two tables and two settings fields; nothing breaks. 5.0.0 completes the plan that began with 4.6.0.

## What is new since 4.5.0

- **Guided tour keyframes and narration (4.6.0):** every step remembers camera, cross-section and exploded view; a step can have recorded or uploaded narration; drag steps to reorder.
- **Students submit their own 3D model (4.7.0):** upload a `.glb`, mark points, describe them, hand in; teachers grade in the viewer and the grade goes to the gradebook.
- **Peer review (4.9.0):** each student reviews a chosen number of classmates' models (rating 1 to 5 and a comment). The least reviewed models go first; authors see reviews as "Classmate 1, 2..."; teachers see names. Reviews do not change the grade.
- **Self-hosted collaboration (4.8.0):** `docker/peerjs/` Compose template and a connection test button in the settings.
- **Free model catalog (4.8.1):** eight CC0 glTF models and a demo course at https://codelabedu.com/gear-models, linked from the activity settings.
- **Narration in the scene package (4.10.0):** the ZIP export and import now carry the tour narration.
- Fixes: guided tour steps keep the right hotspot after duplicating or restoring an activity; the animation speed menu shows a proper multiplication sign.

## Verified

- PHPUnit on Moodle 5.3 (MariaDB 11.4, PHP 8.3): 47 tests, 1061 assertions; Moodle Plugin CI green on Moodle 4.5, 5.0, 5.1, 5.2 and 5.3 (PHP 8.2 and 8.3, MariaDB and PostgreSQL).
- Browser checks for tours, submissions and peer review on the development site. Not checked: a real phone or iOS device, the Moodle mobile app.

Full list of changes: [CHANGELOG.md](../CHANGELOG.md).

# GEAR 4.9.0

Requires Moodle 4.5 LTS or later (tested on 4.5, 5.0, 5.1, 5.2 and 5.3) and PHP 8.2 or later. The upgrade adds one setting and one table. Third part of the 5.0.0 plan; 4.8.0 and 4.8.1 added the PeerJS Docker template, the connection test and the link to the free model catalog.

## New

- **Peer review of student models (optional):** next to *Students submit their own 3D model* there is a setting *Reviews each student writes* (none, or 1 to 5). A student who handed in a model gets that many classmates' models to review. The reviewer turns the model, reads the points the author marked, gives a rating from 1 to 5 and writes a comment.
- **Fair and anonymous:** the models with the fewest reviews go first, nobody reviews their own model, and a student gets reviews only after handing in. Authors see the reviews as *Classmate 1, 2...* without names; teachers see the names and a *Reviews written / received* column in the list. Reviews do not change the grade.
- **Backup, restore and privacy:** reviews are kept in backups with user data and are exported and deleted by the privacy provider.

## Verified

- PHPUnit on Moodle 5.3 (MariaDB 11.4, PHP 8.3): 46 tests, including handing out, spreading, rating limits, privacy deletion and a course backup and restore with reviews.
- Coding standard clean.
- Browser check `devtools/check-gear-peer.mjs`: reviewer sees two models, writes a review, a foreign review id is refused, the author sees the review anonymously, the teacher list shows written and received, the settings form has the new select. No console errors.

Known limits: only `.glb` files; reviews are text and a rating (no marks on the model); no deadline for reviews.

Full list of changes: [CHANGELOG.md](../CHANGELOG.md).

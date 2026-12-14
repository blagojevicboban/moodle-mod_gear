<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace mod_gear\local;

/**
 * Peer review of student 3D submissions: who reviews whom, and the reviews written.
 *
 * Reviews are anonymous for the students on both sides; teachers see the names.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class peer_review {
    /** @var int The review was handed out and is not written yet. */
    public const STATUS_ASSIGNED = 0;
    /** @var int The review is written. */
    public const STATUS_WRITTEN = 1;
    /** @var int Highest number of reviews a student can be asked for. */
    public const MAX_REVIEWS = 5;

    /**
     * Whether peer review is switched on in an activity.
     *
     * @param \stdClass $gear Activity
     * @return bool
     */
    public static function enabled(\stdClass $gear): bool {
        return !empty($gear->submissionmode) && (int) ($gear->peerreviews ?? 0) > 0;
    }

    /**
     * Hand out reviews to a student until they have as many as the activity asks for. The models with the fewest reviews
     * go first, so the work is spread evenly. A student gets reviews only after handing in their own model.
     *
     * @param \stdClass $gear Activity
     * @param int $userid The reviewer
     * @return \stdClass[] The reviews of the student with the submission title, ordered by id
     */
    public static function assign(\stdClass $gear, int $userid): array {
        global $DB;
        $own = submission::get((int) $gear->id, $userid);
        $wanted = min((int) $gear->peerreviews, self::MAX_REVIEWS);
        if ($own && (int) $own->status === submission::STATUS_SUBMITTED) {
            $have = $DB->count_records('gear_peerreviews', ['gearid' => $gear->id, 'reviewerid' => $userid]);
            if ($have < $wanted) {
                $candidates = $DB->get_records_sql(
                    "SELECT s.id, COUNT(r.id) AS reviews
                       FROM {gear_submissions} s
                  LEFT JOIN {gear_peerreviews} r ON r.submissionid = s.id
                      WHERE s.gearid = :gearid AND s.status = :submitted AND s.userid <> :userid
                            AND s.filename IS NOT NULL
                            AND NOT EXISTS (SELECT 1 FROM {gear_peerreviews} mine
                                             WHERE mine.submissionid = s.id AND mine.reviewerid = :reviewer)
                   GROUP BY s.id
                   ORDER BY reviews ASC, s.id ASC",
                    [
                        'gearid' => $gear->id, 'submitted' => submission::STATUS_SUBMITTED,
                        'userid' => $userid, 'reviewer' => $userid,
                    ]
                );
                $ids = array_keys($candidates);
                $now = time();
                foreach ($ids as $submissionid) {
                    if ($have >= $wanted) {
                        break;
                    }
                    try {
                        $DB->insert_record('gear_peerreviews', (object) [
                            'gearid' => $gear->id, 'submissionid' => $submissionid, 'reviewerid' => $userid,
                            'rating' => 0, 'comment' => null, 'status' => self::STATUS_ASSIGNED,
                            'timecreated' => $now, 'timemodified' => $now,
                        ]);
                        $have++;
                    } catch (\dml_exception $e) {
                        // Handed out in the meantime by a parallel request: carry on.
                        debugging($e->getMessage(), DEBUG_DEVELOPER);
                    }
                }
            }
        }
        return self::get_assigned($gear, $userid);
    }

    /**
     * The reviews a student has to write or has written, with the title of the model.
     *
     * @param \stdClass $gear Activity
     * @param int $userid The reviewer
     * @return \stdClass[]
     */
    public static function get_assigned(\stdClass $gear, int $userid): array {
        global $DB;
        return $DB->get_records_sql(
            "SELECT r.*, s.title
               FROM {gear_peerreviews} r
               JOIN {gear_submissions} s ON s.id = r.submissionid
              WHERE r.gearid = :gearid AND r.reviewerid = :userid
           ORDER BY r.id",
            ['gearid' => $gear->id, 'userid' => $userid]
        );
    }

    /**
     * The written reviews of a submission.
     *
     * @param int $submissionid Submission
     * @param bool $withreviewer Add the name fields of the reviewer (for teachers)
     * @return \stdClass[]
     */
    public static function get_received(int $submissionid, bool $withreviewer = false): array {
        global $DB;
        $fields = '';
        $join = '';
        if ($withreviewer) {
            $fields = ', ' . \core_user\fields::for_name()->get_sql('u', false, '', '', false)->selects;
            $join = 'JOIN {user} u ON u.id = r.reviewerid';
        }
        return $DB->get_records_sql(
            "SELECT r.* $fields
               FROM {gear_peerreviews} r $join
              WHERE r.submissionid = :submissionid AND r.status = :written
           ORDER BY r.timemodified, r.id",
            ['submissionid' => $submissionid, 'written' => self::STATUS_WRITTEN]
        );
    }

    /**
     * A review of a student, or null when it is not theirs.
     *
     * @param \stdClass $gear Activity
     * @param int $reviewid Review
     * @param int $userid The reviewer
     * @return \stdClass|null
     */
    public static function get_own(\stdClass $gear, int $reviewid, int $userid): ?\stdClass {
        global $DB;
        $record = $DB->get_record('gear_peerreviews', ['id' => $reviewid, 'gearid' => $gear->id, 'reviewerid' => $userid]);
        return $record ?: null;
    }

    /**
     * Save the review a student wrote.
     *
     * @param \stdClass $review Review record
     * @param int $rating 1 to 5
     * @param string $comment Text
     */
    public static function save(\stdClass $review, int $rating, string $comment): void {
        global $DB;
        $DB->update_record('gear_peerreviews', (object) [
            'id' => $review->id,
            'rating' => max(1, min(5, $rating)),
            'comment' => \core_text::substr(clean_param($comment, PARAM_TEXT), 0, 2000),
            'status' => self::STATUS_WRITTEN,
            'timemodified' => time(),
        ]);
    }

    /**
     * Whether a user may look at a submitted model because it was handed to them for review.
     *
     * @param int $submissionid Submission
     * @param int $userid The reviewer
     * @return bool
     */
    public static function is_reviewer(int $submissionid, int $userid): bool {
        global $DB;
        return $DB->record_exists('gear_peerreviews', ['submissionid' => $submissionid, 'reviewerid' => $userid]);
    }

    /**
     * Counts for the summary: [written, wanted].
     *
     * @param \stdClass $gear Activity
     * @param int $userid The reviewer
     * @return int[]
     */
    public static function progress(\stdClass $gear, int $userid): array {
        global $DB;
        $written = $DB->count_records('gear_peerreviews', [
            'gearid' => $gear->id, 'reviewerid' => $userid, 'status' => self::STATUS_WRITTEN,
        ]);
        return [$written, min((int) $gear->peerreviews, self::MAX_REVIEWS)];
    }
}

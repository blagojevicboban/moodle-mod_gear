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
 * Student 3D submissions: the record, the marked points and the grade.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class submission {
    /** @var int Student can still change the submission. */
    public const STATUS_DRAFT = 0;
    /** @var int Student handed it in for grading. */
    public const STATUS_SUBMITTED = 1;
    /** @var int Most points a student can mark. */
    public const MAX_POINTS = 30;
    /** @var string[] Model file types a student may submit. */
    public const EXTENSIONS = ['glb'];

    /**
     * The submission of a user, or null.
     *
     * @param int $gearid GEAR activity
     * @param int $userid Student
     * @return \stdClass|null
     */
    public static function get(int $gearid, int $userid): ?\stdClass {
        global $DB;
        $record = $DB->get_record('gear_submissions', ['gearid' => $gearid, 'userid' => $userid]);
        return $record ?: null;
    }

    /**
     * Create the submission of a user when it does not exist yet.
     *
     * @param int $gearid GEAR activity
     * @param int $userid Student
     * @return \stdClass
     */
    public static function get_or_create(int $gearid, int $userid): \stdClass {
        global $DB;
        $record = self::get($gearid, $userid);
        if ($record) {
            return $record;
        }
        $now = time();
        $record = (object) [
            'gearid' => $gearid, 'userid' => $userid, 'title' => '', 'description' => '', 'filename' => null,
            'points' => '[]', 'status' => self::STATUS_DRAFT, 'timecreated' => $now, 'timemodified' => $now,
        ];
        $record->id = $DB->insert_record('gear_submissions', $record);
        return $record;
    }

    /**
     * Keep only well formed points: a title, a text and a position, at most MAX_POINTS of them.
     *
     * @param mixed $points Decoded JSON
     * @return array
     */
    public static function clean_points($points): array {
        $clean = [];
        foreach (array_slice(is_array($points) ? $points : [], 0, self::MAX_POINTS) as $point) {
            $position = is_array($point) ? ($point['position'] ?? null) : null;
            if (!is_array($position) || count($position) !== 3) {
                continue;
            }
            $numbers = [];
            foreach ($position as $number) {
                if (!is_numeric($number) || abs((float) $number) > 1e6) {
                    continue 2;
                }
                $numbers[] = round((float) $number, 4);
            }
            $clean[] = [
                'title' => \core_text::substr(clean_param((string) ($point['title'] ?? ''), PARAM_TEXT), 0, 100),
                'text' => \core_text::substr(clean_param((string) ($point['text'] ?? ''), PARAM_TEXT), 0, 500),
                'position' => $numbers,
            ];
        }
        return $clean;
    }

    /**
     * The stored points of a submission.
     *
     * @param \stdClass $submission Record
     * @return array
     */
    public static function points(\stdClass $submission): array {
        $points = json_decode($submission->points ?? '[]', true);
        return is_array($points) ? $points : [];
    }

    /**
     * The model file of a submission, or null.
     *
     * @param \stdClass $submission Record
     * @param \context $context Module context
     * @return \stored_file|null
     */
    public static function get_file(\stdClass $submission, \context $context): ?\stored_file {
        if (empty($submission->filename)) {
            return null;
        }
        $file = get_file_storage()->get_file(
            $context->id,
            'mod_gear',
            'submission',
            $submission->id,
            '/',
            $submission->filename
        );
        return $file ?: null;
    }

    /**
     * URL of the model file of a submission.
     *
     * @param \stdClass $submission Record
     * @param \context $context Module context
     * @return string Empty when there is no file
     */
    public static function file_url(\stdClass $submission, \context $context): string {
        if (!self::get_file($submission, $context)) {
            return '';
        }
        return \moodle_url::make_pluginfile_url(
            $context->id,
            'mod_gear',
            'submission',
            $submission->id,
            '/',
            $submission->filename
        )->out(false);
    }

    /**
     * Store the model a student chose in the file manager (a single .glb) and name the submission after it.
     *
     * @param \stdClass $submission Record
     * @param \context $context Module context
     * @param int $draftitemid Draft area of the form
     * @return string Name of the stored file, empty when there is none
     */
    public static function save_file(\stdClass $submission, \context $context, int $draftitemid): string {
        global $DB;
        file_save_draft_area_files(
            $draftitemid,
            $context->id,
            'mod_gear',
            'submission',
            $submission->id,
            ['subdirs' => 0, 'maxfiles' => 1, 'accepted_types' => ['.glb']]
        );
        $filename = '';
        $files = get_file_storage()->get_area_files($context->id, 'mod_gear', 'submission', $submission->id, 'id', false);
        foreach ($files as $file) {
            $filename = $file->get_filename();
        }
        if ($filename !== ($submission->filename ?? '')) {
            // A new model: the points were placed on the old one.
            $DB->set_field('gear_submissions', 'points', '[]', ['id' => $submission->id]);
        }
        $DB->set_field('gear_submissions', 'filename', $filename !== '' ? $filename : null, ['id' => $submission->id]);
        return $filename;
    }

    /**
     * Grades of the graded submissions for the gradebook.
     *
     * @param \stdClass $gear Activity
     * @param int $userid One user, 0 for all
     * @return array
     */
    public static function get_grades(\stdClass $gear, int $userid = 0): array {
        global $DB;
        $conditions = ['gearid' => $gear->id];
        if ($userid) {
            $conditions['userid'] = $userid;
        }
        $grades = [];
        foreach ($DB->get_records('gear_submissions', $conditions) as $record) {
            if ($record->grade === null) {
                continue;
            }
            $grades[$record->userid] = [
                'userid' => $record->userid,
                'rawgrade' => (float) $record->grade,
                'usermodified' => $record->grader ?: 2,
                'dategraded' => $record->timegraded,
                'datesubmitted' => $record->timemodified,
                'feedback' => $record->feedback,
                'feedbackformat' => FORMAT_PLAIN,
            ];
        }
        return $grades;
    }
}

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

namespace mod_gear\external;

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use context_module;
use mod_gear\local\submission;

/**
 * Save the points that a student marks on the submitted 3D model.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class save_submission_points extends external_api {
    /**
     * Returns description of method parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'gearid' => new external_value(PARAM_INT, 'GEAR activity ID'),
            'points' => new external_value(PARAM_RAW, 'JSON list of points (title, text, position)'),
        ]);
    }

    /**
     * Save the points of the submission of the current user.
     *
     * @param int $gearid GEAR activity ID
     * @param string $points JSON list of points
     * @return array
     */
    public static function execute(int $gearid, string $points): array {
        global $DB, $USER;

        $params = self::validate_parameters(self::execute_parameters(), ['gearid' => $gearid, 'points' => $points]);

        $gear = $DB->get_record('gear', ['id' => $params['gearid']], '*', MUST_EXIST);
        $cm = get_coursemodule_from_instance('gear', $gear->id, 0, false, MUST_EXIST);
        $context = context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/gear:submit', $context);

        if (empty($gear->submissionmode)) {
            throw new \moodle_exception('submissionsoff', 'mod_gear');
        }
        $submission = submission::get((int) $gear->id, (int) $USER->id);
        if (!$submission || !submission::get_file($submission, $context)) {
            throw new \moodle_exception('submissionnofile', 'mod_gear');
        }
        if ((int) $submission->status !== submission::STATUS_DRAFT) {
            throw new \moodle_exception('submissionlocked', 'mod_gear');
        }

        $clean = submission::clean_points(json_decode($params['points'], true));
        $DB->update_record('gear_submissions', (object) [
            'id' => $submission->id,
            'points' => json_encode($clean),
            'timemodified' => time(),
        ]);

        return ['success' => true, 'count' => count($clean)];
    }

    /**
     * Returns description of method result value.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'success' => new external_value(PARAM_BOOL, 'Success status'),
            'count' => new external_value(PARAM_INT, 'Number of points saved'),
        ]);
    }
}

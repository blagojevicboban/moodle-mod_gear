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

use context_module;
use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;

/**
 * Get 3D analytics heatmap data per hotspot for managers.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class get_heatmap_data extends external_api {
    /**
     * Returns description of method parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'gearid' => new external_value(PARAM_INT, 'GEAR activity ID'),
        ]);
    }

    /**
     * Get aggregated hotspot views and quiz error rates.
     *
     * @param int $gearid GEAR activity ID
     * @return array
     */
    public static function execute(int $gearid): array {
        $params = self::validate_parameters(self::execute_parameters(), [
            'gearid' => $gearid,
        ]);

        $cm = get_coursemodule_from_instance('gear', $params['gearid'], 0, false, MUST_EXIST);
        $context = context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/gear:manage', $context);

        return ['hotspots' => \mod_gear\local\question_stats::for_activity((int) $cm->instance)];
    }

    /**
     * Returns description of method result value.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'hotspots' => new external_multiple_structure(
                new external_single_structure([
                    'hotspotid' => new external_value(PARAM_INT, 'Hotspot ID'),
                    'title' => new external_value(PARAM_TEXT, 'Hotspot title'),
                    'type' => new external_value(PARAM_ALPHA, 'Hotspot type'),
                    'views' => new external_value(PARAM_INT, 'Number of views'),
                    'attempts' => new external_value(PARAM_INT, 'Quiz attempts'),
                    'correct' => new external_value(PARAM_INT, 'Correct attempts'),
                    'students' => new external_value(PARAM_INT, 'Students with at least one quiz attempt'),
                    'errorrate' => new external_value(PARAM_INT, 'Error rate percentage (0-100)'),
                    'firstpass' => new external_value(PARAM_INT, 'Percent of students who solved on the first try, -1 if none'),
                    'avgattempts' => new external_value(PARAM_FLOAT, 'Attempts per student'),
                ])
            ),
        ]);
    }
}

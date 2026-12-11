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

defined('MOODLE_INTERNAL') || die();

require_once(__DIR__ . '/../../lib.php');

/**
 * Submit a quiz answer.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class submit_quiz extends external_api {
    /**
     * Returns description of method parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'gearid' => new external_value(PARAM_INT, 'GEAR activity ID'),
            'hotspotid' => new external_value(PARAM_INT, 'Hotspot ID'),
            'answer' => new external_value(PARAM_RAW, 'Selected answer index or value'),
        ]);
    }

    /**
     * Submit a quiz answer.
     *
     * @param int $gearid GEAR activity ID
     * @param int $hotspotid Hotspot ID
     * @param string $answer Selected answer
     * @return array
     */
    public static function execute(
        int $gearid,
        int $hotspotid,
        string $answer
    ): array {
        global $DB, $USER;

        $params = self::validate_parameters(self::execute_parameters(), [
            'gearid' => $gearid,
            'hotspotid' => $hotspotid,
            'answer' => $answer,
        ]);

        // Get the course module.
        $cm = get_coursemodule_from_instance('gear', $params['gearid'], 0, false, MUST_EXIST);
        $context = context_module::instance($cm->id);
        $gear = $DB->get_record('gear', ['id' => $cm->instance], '*', MUST_EXIST);

        // Check capability.
        self::validate_context($context);
        require_capability('mod/gear:view', $context);
        if (isguestuser()) {
            throw new \required_capability_exception($context, 'mod/gear:view', 'nopermissions', '');
        }

        // Get hotspot to verify answer.
        $hotspot = $DB->get_record('gear_hotspots', ['id' => $params['hotspotid'], 'gearid' => $gear->id], '*', MUST_EXIST);

        $solved = gear_get_solved_quiz_ids($gear->id, (int) $USER->id);
        if (!gear_hotspot_is_unlocked($hotspot, $solved, has_capability('mod/gear:manage', $context))) {
            throw new \moodle_exception('nopermissions', 'error', '', get_string('hotspot', 'mod_gear'));
        }

        $resolved = gear_resolve_hotspot_quiz($hotspot, (int) $USER->id, false, (int) $gear->course);
        $config = json_decode($resolved['config'], true);
        $maxattempts = (is_array($config) && isset($config['maxAttempts'])) ? max(0, (int) $config['maxAttempts']) : 0;
        $priorattempts = 0;
        if ($maxattempts > 0) {
            $priorattempts = gear_count_quiz_attempts((int) $gear->id, (int) $USER->id, (int) $hotspot->id);
            if ($priorattempts >= $maxattempts) {
                return [
                    'correct' => false,
                    'score' => 0,
                    'feedback' => get_string('quiz_maxattempts_reached', 'mod_gear', $maxattempts),
                    'attemptsremaining' => 0,
                ];
            }
        }

        $correct = false;
        $score = 0;
        $feedback = '';

        if (is_array($config)) {
            if (gear_quiz_answer_is_correct($config, $params['answer'])) {
                $correct = true;
                $score = isset($config['points']) ? (int)$config['points'] : 10;
                $feedback = get_string('quiz_correct', 'mod_gear');
            } else {
                $feedback = get_string('quiz_incorrect', 'mod_gear');
            }
        }

        // Record tracking data.
        $trackrecord = new \stdClass();
        $trackrecord->gearid = $gear->id;
        $trackrecord->userid = $USER->id;
        $trackrecord->action = 'quiz_submit';
        $trackrecord->data = json_encode([
            'hotspotid' => $hotspot->id,
            'answer' => \core_text::substr($params['answer'], 0, 255),
            'correct' => $correct,
            'score' => $score,
        ]);
        $trackrecord->timecreated = time();

        $DB->insert_record('gear_tracking', $trackrecord);

        // Trigger grade update.
        gear_update_grades($gear, $USER->id);
        gear_update_completion($cm, (int) $USER->id);

        $event = \mod_gear\event\quiz_submitted::create([
            'objectid' => $hotspot->id,
            'context' => $context,
            'other' => [
                'gearid' => $gear->id,
                'correct' => $correct,
                'score' => $score,
            ],
        ]);
        $event->trigger();

        $attemptsremaining = $maxattempts > 0 ? max(0, $maxattempts - ($priorattempts + 1)) : -1;

        return [
            'correct' => $correct,
            'score' => $score,
            'feedback' => $feedback,
            'attemptsremaining' => $attemptsremaining,
        ];
    }

    /**
     * Returns description of method result value.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'correct' => new external_value(PARAM_BOOL, 'Is answer correct'),
            'score' => new external_value(PARAM_INT, 'Score awarded'),
            'feedback' => new external_value(PARAM_TEXT, 'Feedback message'),
            'attemptsremaining' => new external_value(PARAM_INT, 'Remaining attempts (-1 for unlimited)', VALUE_OPTIONAL),
        ]);
    }
}

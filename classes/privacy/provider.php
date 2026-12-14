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

namespace mod_gear\privacy;

use core_privacy\local\metadata\collection;
use core_privacy\local\request\contextlist;
use core_privacy\local\request\approved_contextlist;
use core_privacy\local\request\transform;
use core_privacy\local\request\writer;

/**
 * Privacy provider for mod_gear.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class provider implements
    \core_privacy\local\metadata\provider,
    \core_privacy\local\request\core_userlist_provider,
    \core_privacy\local\request\plugin\provider {
    /**
     * Returns meta data about this system.
     *
     * @param   collection $collection The initialised collection to add items to.
     * @return  collection     A listing of user data stored through this system.
     */
    public static function get_metadata(collection $collection): collection {
        $collection->add_database_table('gear_tracking', [
            'gearid' => 'privacy:metadata:gear_tracking:gearid',
            'userid' => 'privacy:metadata:gear_tracking:userid',
            'action' => 'privacy:metadata:gear_tracking:action',
            'data' => 'privacy:metadata:gear_tracking:data',
            'duration' => 'privacy:metadata:gear_tracking:duration',
            'timecreated' => 'privacy:metadata:gear_tracking:timecreated',
        ], 'privacy:metadata:gear_tracking');

        $collection->add_database_table('gear_sessions', [
            'userid' => 'privacy:metadata:gear_sessions:userid',
            'gearid' => 'privacy:metadata:gear_sessions:gearid',
            'position' => 'privacy:metadata:gear_sessions:position',
            'rotation' => 'privacy:metadata:gear_sessions:rotation',
            'peerid' => 'privacy:metadata:gear_sessions:peerid',
            'timemodified' => 'privacy:metadata:gear_sessions:timemodified',
        ], 'privacy:metadata:gear_sessions');

        $collection->add_database_table('gear_submissions', [
            'gearid' => 'privacy:metadata:gear_submissions:gearid',
            'userid' => 'privacy:metadata:gear_submissions:userid',
            'title' => 'privacy:metadata:gear_submissions:title',
            'description' => 'privacy:metadata:gear_submissions:description',
            'filename' => 'privacy:metadata:gear_submissions:filename',
            'points' => 'privacy:metadata:gear_submissions:points',
            'status' => 'privacy:metadata:gear_submissions:status',
            'grade' => 'privacy:metadata:gear_submissions:grade',
            'feedback' => 'privacy:metadata:gear_submissions:feedback',
            'grader' => 'privacy:metadata:gear_submissions:grader',
            'timemodified' => 'privacy:metadata:gear_submissions:timemodified',
        ], 'privacy:metadata:gear_submissions');
        $collection->add_database_table('gear_peerreviews', [
            'gearid' => 'privacy:metadata:gear_peerreviews:gearid',
            'submissionid' => 'privacy:metadata:gear_peerreviews:submissionid',
            'reviewerid' => 'privacy:metadata:gear_peerreviews:reviewerid',
            'rating' => 'privacy:metadata:gear_peerreviews:rating',
            'comment' => 'privacy:metadata:gear_peerreviews:comment',
            'timemodified' => 'privacy:metadata:gear_peerreviews:timemodified',
        ], 'privacy:metadata:gear_peerreviews');
        $collection->add_subsystem_link('core_files', [], 'privacy:metadata:core_files');

        $collection->add_subsystem_link('core_ai', [], 'privacy:metadata:core_ai');

        $collection->add_external_location_link('peerjs', [
            'peerid' => 'privacy:metadata:external_peerjs:peerid',
            'message' => 'privacy:metadata:external_peerjs:message',
        ], 'privacy:metadata:external_peerjs');

        return $collection;
    }

    /**
     * Get the list of contexts where a user has stored data.
     *
     * @param   int $userid The user to search.
     * @return  contextlist   The list of contexts used in this plugin.
     */
    public static function get_contexts_for_userid(int $userid): contextlist {
        $contextlist = new contextlist();
        $contextlist->add_from_sql(
            "SELECT c.id
               FROM {context} c
               JOIN {course_modules} cm ON cm.id = c.instanceid AND c.contextlevel = :contextlevel
               JOIN {modules} m ON m.id = cm.module AND m.name = :modname
               JOIN {gear} g ON g.id = cm.instance
               LEFT JOIN {gear_tracking} gt ON gt.gearid = g.id AND gt.userid = :userid1
               LEFT JOIN {gear_sessions} gs ON gs.gearid = g.id AND gs.userid = :userid2
               LEFT JOIN {gear_submissions} gsub ON gsub.gearid = g.id AND gsub.userid = :userid3
               LEFT JOIN {gear_peerreviews} gpr ON gpr.gearid = g.id AND gpr.reviewerid = :userid4
              WHERE gt.id IS NOT NULL OR gs.id IS NOT NULL OR gsub.id IS NOT NULL OR gpr.id IS NOT NULL",
            [
                'contextlevel' => CONTEXT_MODULE,
                'modname' => 'gear',
                'userid1' => $userid,
                'userid2' => $userid,
                'userid3' => $userid,
                'userid4' => $userid,
            ]
        );

        return $contextlist;
    }

    /**
     * Export all user data for the specified user, in the specified contexts.
     *
     * @param   approved_contextlist $contextlist The approved contexts to export information for.
     */
    public static function export_user_data(approved_contextlist $contextlist) {
        global $DB;

        if (empty($contextlist->count())) {
            return;
        }

        $user = $contextlist->get_user();
        $subcontext = [get_string('pluginname', 'mod_gear')];

        foreach ($contextlist->get_contexts() as $context) {
            if ($context->contextlevel != CONTEXT_MODULE) {
                continue;
            }

            // Get the gear instance.
            $cm = get_coursemodule_from_id('gear', $context->instanceid);
            if (!$cm) {
                continue;
            }

            // Export tracking data.
            $trackings = $DB->get_records('gear_tracking', ['gearid' => $cm->instance, 'userid' => $user->id]);
            $data = [];
            foreach ($trackings as $tracking) {
                $data[] = (object) [
                    'action' => $tracking->action,
                    'data' => $tracking->data,
                    'duration' => (int) $tracking->duration,
                    'timecreated' => transform::datetime($tracking->timecreated),
                ];
            }

            if (!empty($data)) {
                writer::with_context($context)->export_data($subcontext, (object) ['tracking' => $data]);
            }

            // Export the submitted model, its points and the grade.
            $submission = $DB->get_record('gear_submissions', ['gearid' => $cm->instance, 'userid' => $user->id]);
            if ($submission) {
                writer::with_context($context)->export_data(
                    array_merge($subcontext, [get_string('submission', 'mod_gear')]),
                    (object) [
                        'title' => $submission->title,
                        'description' => $submission->description,
                        'points' => json_decode($submission->points ?? '[]', true),
                        'submitted' => transform::yesno($submission->status == 1),
                        'grade' => $submission->grade,
                        'feedback' => $submission->feedback,
                        'timemodified' => transform::datetime($submission->timemodified),
                    ]
                );
                writer::with_context($context)->export_area_files(
                    array_merge($subcontext, [get_string('submission', 'mod_gear')]),
                    'mod_gear',
                    'submission',
                    $submission->id
                );
            }

            // Export the reviews the user wrote about classmates.
            $written = $DB->get_records('gear_peerreviews', ['gearid' => $cm->instance, 'reviewerid' => $user->id]);
            if ($written) {
                $reviews = [];
                foreach ($written as $review) {
                    $reviews[] = (object) [
                        'rating' => (int) $review->rating,
                        'comment' => $review->comment,
                        'written' => transform::yesno($review->status == 1),
                        'timemodified' => transform::datetime($review->timemodified),
                    ];
                }
                writer::with_context($context)->export_data(
                    array_merge($subcontext, [get_string('peerreviewheading', 'mod_gear')]),
                    (object) ['reviews' => $reviews]
                );
            }

            // Export session data.
            $sessions = $DB->get_records('gear_sessions', ['gearid' => $cm->instance, 'userid' => $user->id]);
            $sessiondata = [];
            foreach ($sessions as $session) {
                $sessiondata[] = (object) [
                    'position' => $session->position,
                    'rotation' => $session->rotation,
                    'timemodified' => transform::datetime($session->timemodified),
                ];
            }

            if (!empty($sessiondata)) {
                writer::with_context($context)->export_related_data(
                    $subcontext,
                    'sessions',
                    (object) ['sessions' => $sessiondata]
                );
            }
        }
    }

    /**
     * Delete all user data which matches the specified context.
     *
     * @param   \context $context A module context.
     */
    public static function delete_data_for_all_users_in_context(\context $context) {
        global $DB;

        if ($context->contextlevel != CONTEXT_MODULE) {
            return;
        }

        $cm = get_coursemodule_from_id('gear', $context->instanceid);
        if (!$cm) {
            return;
        }

        $DB->delete_records('gear_tracking', ['gearid' => $cm->instance]);
        $DB->delete_records('gear_sessions', ['gearid' => $cm->instance]);
        $DB->delete_records('gear_peerreviews', ['gearid' => $cm->instance]);
        $DB->delete_records('gear_submissions', ['gearid' => $cm->instance]);
        get_file_storage()->delete_area_files($context->id, 'mod_gear', 'submission');
    }

    /**
     * Delete all user data for the specified user, in the specified contexts.
     *
     * @param   approved_contextlist $contextlist The approved contexts and user information to delete information for.
     */
    public static function delete_data_for_user(approved_contextlist $contextlist) {
        global $DB;

        if (empty($contextlist->count())) {
            return;
        }

        $userid = $contextlist->get_user()->id;

        foreach ($contextlist->get_contexts() as $context) {
            if ($context->contextlevel != CONTEXT_MODULE) {
                continue;
            }

            $cm = get_coursemodule_from_id('gear', $context->instanceid);
            if (!$cm) {
                continue;
            }

            $DB->delete_records('gear_tracking', ['gearid' => $cm->instance, 'userid' => $userid]);
            $DB->delete_records('gear_sessions', ['gearid' => $cm->instance, 'userid' => $userid]);
            $DB->delete_records('gear_peerreviews', ['gearid' => $cm->instance, 'reviewerid' => $userid]);
            self::delete_submission($context, (int) $cm->instance, [$userid]);
        }
    }

    /**
     * Get the list of users who have data within a context.
     *
     * @param   \core_privacy\local\request\userlist $userlist The userlist to add the users to.
     */
    public static function get_users_in_context(\core_privacy\local\request\userlist $userlist) {
        $context = $userlist->get_context();

        if ($context->contextlevel != CONTEXT_MODULE) {
            return;
        }

        $params = [
            'instanceid' => $context->instanceid,
            'modname' => 'gear',
        ];

        $sql = "SELECT userid
                  FROM {gear_tracking} gt
                  JOIN {gear} g ON g.id = gt.gearid
                  JOIN {course_modules} cm ON cm.instance = g.id
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                 WHERE cm.id = :instanceid";

        $userlist->add_from_sql('userid', $sql, $params);

        $sql = "SELECT userid
                  FROM {gear_sessions} gs
                  JOIN {gear} g ON g.id = gs.gearid
                  JOIN {course_modules} cm ON cm.instance = g.id
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                 WHERE cm.id = :instanceid";

        $userlist->add_from_sql('userid', $sql, $params);

        $sql = "SELECT userid
                  FROM {gear_submissions} gsub
                  JOIN {gear} g ON g.id = gsub.gearid
                  JOIN {course_modules} cm ON cm.instance = g.id
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                 WHERE cm.id = :instanceid";

        $userlist->add_from_sql('userid', $sql, $params);

        $sql = "SELECT reviewerid AS userid
                  FROM {gear_peerreviews} gpr
                  JOIN {gear} g ON g.id = gpr.gearid
                  JOIN {course_modules} cm ON cm.instance = g.id
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                 WHERE cm.id = :instanceid";

        $userlist->add_from_sql('userid', $sql, $params);
    }

    /**
     * Delete the submissions of users in an activity, with their model files.
     *
     * @param \context $context Module context
     * @param int $gearid GEAR activity
     * @param int[] $userids Users
     */
    protected static function delete_submission(\context $context, int $gearid, array $userids): void {
        global $DB;

        [$insql, $inparams] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED);
        $inparams['gearid'] = $gearid;
        $fs = get_file_storage();
        foreach ($DB->get_records_select('gear_submissions', "gearid = :gearid AND userid $insql", $inparams, '', 'id') as $s) {
            $DB->delete_records('gear_peerreviews', ['submissionid' => $s->id]);
            $fs->delete_area_files($context->id, 'mod_gear', 'submission', $s->id);
        }
        $DB->delete_records_select('gear_submissions', "gearid = :gearid AND userid $insql", $inparams);
    }

    /**
     * Delete multiple users within a single context.
     *
     * @param   \core_privacy\local\request\approved_userlist $userlist The approved context and user information to
     * delete information for.
     */
    public static function delete_data_for_users(\core_privacy\local\request\approved_userlist $userlist) {
        global $DB;

        $context = $userlist->get_context();

        if ($context->contextlevel != CONTEXT_MODULE) {
            return;
        }

        $cm = get_coursemodule_from_id('gear', $context->instanceid);
        if (!$cm) {
            return;
        }

        $userids = $userlist->get_userids();
        if (empty($userids)) {
            return;
        }

        [$insql, $inparams] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED);
        $inparams['gearid'] = $cm->instance;

        $DB->delete_records_select('gear_tracking', "gearid = :gearid AND userid $insql", $inparams);
        $DB->delete_records_select('gear_sessions', "gearid = :gearid AND userid $insql", $inparams);
        $DB->delete_records_select('gear_peerreviews', "gearid = :gearid AND reviewerid $insql", $inparams);
        self::delete_submission($context, (int) $cm->instance, $userids);
    }
}

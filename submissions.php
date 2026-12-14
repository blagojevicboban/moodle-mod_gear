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

/**
 * List of the 3D models that students submitted, for the teacher.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

use mod_gear\local\submission;

$id = required_param('id', PARAM_INT);
$cm = get_coursemodule_from_id('gear', $id, 0, false, MUST_EXIST);
$course = $DB->get_record('course', ['id' => $cm->course], '*', MUST_EXIST);
$gear = $DB->get_record('gear', ['id' => $cm->instance], '*', MUST_EXIST);
$context = context_module::instance($cm->id);

require_login($course, true, $cm);
require_capability('mod/gear:manage', $context);

$PAGE->set_url('/mod/gear/submissions.php', ['id' => $cm->id]);
$PAGE->set_context($context);
$PAGE->set_title(format_string($gear->name));
$PAGE->set_heading(format_string($course->fullname));

$userfields = \core_user\fields::for_name()->get_sql('u', false, '', '', false)->selects;
$records = $DB->get_records_sql(
    "SELECT s.id, s.userid, s.title, s.filename, s.status, s.grade, s.timemodified, $userfields,
            (SELECT COUNT(1) FROM {gear_peerreviews} pr WHERE pr.submissionid = s.id AND pr.status = 1) AS received,
            (SELECT COUNT(1) FROM {gear_peerreviews} pw WHERE pw.gearid = s.gearid AND pw.reviewerid = s.userid
                AND pw.status = 1) AS written
       FROM {gear_submissions} s
       JOIN {user} u ON u.id = s.userid
      WHERE s.gearid = :gearid
   ORDER BY u.lastname, u.firstname",
    ['gearid' => $gear->id]
);

echo $OUTPUT->header();
echo $OUTPUT->heading(format_string($gear->name) . ': ' . get_string('submissions', 'mod_gear'), 2);
echo html_writer::link(
    new moodle_url('/mod/gear/view.php', ['id' => $cm->id]),
    get_string('submissionback', 'mod_gear'),
    ['class' => 'btn btn-link pl-0']
);

if (!$records) {
    echo $OUTPUT->notification(get_string('submissionsnone', 'mod_gear'), \core\output\notification::NOTIFY_INFO);
} else {
    $table = new html_table();
    $table->head = [
        get_string('user'), get_string('submissiontitle', 'mod_gear'), get_string('submissionstatus', 'mod_gear'),
        get_string('grade'), get_string('lastmodified'),
    ];
    $peer = \mod_gear\local\peer_review::enabled($gear);
    if ($peer) {
        $table->head[] = get_string('peerwrittenreceived', 'mod_gear');
    }
    $table->head[] = '';
    $table->attributes['class'] = 'table table-striped';
    foreach ($records as $r) {
        $handedin = (int) $r->status === submission::STATUS_SUBMITTED;
        $row = [
            fullname($r),
            s($r->title),
            get_string($handedin ? 'submissionstatus_submitted' : 'submissionstatus_draft', 'mod_gear'),
            $r->grade === null ? '-' : format_float((float) $r->grade, 2),
            userdate($r->timemodified),
            $r->written . ' / ' . $r->received,
            $r->filename ? html_writer::link(
                new moodle_url('/mod/gear/submission.php', ['id' => $cm->id, 'userid' => $r->userid]),
                get_string($r->grade === null ? 'submissiongrade_action' : 'submissionview', 'mod_gear')
            ) : '',
        ];
        if (!$peer) {
            unset($row[5]);
        }
        $table->data[] = array_values($row);
    }
    echo html_writer::table($table);
}
echo $OUTPUT->footer();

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
 * A student's own 3D model: the student describes and uploads it, marks points on it and hands it in; a teacher looks at
 * it and grades it.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

use mod_gear\local\submission;

$id = required_param('id', PARAM_INT); // Course module ID.
$userid = optional_param('userid', 0, PARAM_INT); // Student, for teachers.
$action = optional_param('action', '', PARAM_ALPHA);

$cm = get_coursemodule_from_id('gear', $id, 0, false, MUST_EXIST);
$course = $DB->get_record('course', ['id' => $cm->course], '*', MUST_EXIST);
$gear = $DB->get_record('gear', ['id' => $cm->instance], '*', MUST_EXIST);
$context = context_module::instance($cm->id);

require_login($course, true, $cm);
require_capability('mod/gear:view', $context);
if (empty($gear->submissionmode)) {
    throw new moodle_exception('submissionsoff', 'mod_gear', new moodle_url('/mod/gear/view.php', ['id' => $cm->id]));
}

$canmanage = has_capability('mod/gear:manage', $context);
$grading = $canmanage && $userid && $userid != $USER->id;
if (!$grading) {
    require_capability('mod/gear:submit', $context);
    $userid = $USER->id;
}

$url = new moodle_url('/mod/gear/submission.php', ['id' => $cm->id] + ($grading ? ['userid' => $userid] : []));
$PAGE->set_url($url);
$PAGE->set_context($context);
$PAGE->set_title(format_string($gear->name));
$PAGE->set_heading(format_string($course->fullname));
$viewurl = new moodle_url('/mod/gear/view.php', ['id' => $cm->id]);
$backurl = $grading ? new moodle_url('/mod/gear/submissions.php', ['id' => $cm->id]) : $viewurl;

$record = $grading ? submission::get((int) $gear->id, (int) $userid) : submission::get_or_create((int) $gear->id, (int) $userid);
if ($grading && !$record) {
    redirect($backurl);
}
$locked = (int) $record->status === submission::STATUS_SUBMITTED;

// Hand in or take back (the student), with the session key.
if (!$grading && in_array($action, ['submit', 'draft'], true)) {
    require_sesskey();
    if ($action === 'submit') {
        if (!submission::get_file($record, $context)) {
            redirect($url, get_string('submissionnofile', 'mod_gear'), null, \core\output\notification::NOTIFY_ERROR);
        }
        $DB->update_record('gear_submissions', (object) [
            'id' => $record->id, 'status' => submission::STATUS_SUBMITTED, 'timemodified' => time(),
        ]);
        redirect($url, get_string('submissionhandedin', 'mod_gear'), null, \core\output\notification::NOTIFY_SUCCESS);
    }
    if ($record->grade !== null) {
        redirect($url, get_string('submissiongradedlocked', 'mod_gear'), null, \core\output\notification::NOTIFY_ERROR);
    }
    $DB->update_record('gear_submissions', (object) [
        'id' => $record->id, 'status' => submission::STATUS_DRAFT, 'timemodified' => time(),
    ]);
    redirect($url);
}

// The student's form.
$form = null;
if (!$grading && !$locked) {
    $maxbytes = get_max_upload_file_size($CFG->maxbytes, $course->maxbytes);
    $form = new \mod_gear\form\submission_form($url, ['maxbytes' => $maxbytes]);
    if ($data = $form->get_data()) {
        $DB->update_record('gear_submissions', (object) [
            'id' => $record->id,
            'title' => $data->title,
            'description' => $data->description,
            'timemodified' => time(),
        ]);
        submission::save_file($record, $context, (int) $data->model);
        redirect($url, get_string('submissionsaved', 'mod_gear'), null, \core\output\notification::NOTIFY_SUCCESS);
    }
    $draft = file_get_submitted_draft_itemid('model');
    file_prepare_draft_area(
        $draft,
        $context->id,
        'mod_gear',
        'submission',
        $record->id,
        ['subdirs' => 0, 'maxfiles' => 1, 'accepted_types' => ['.glb']]
    );
    $form->set_data(['id' => $cm->id, 'title' => $record->title, 'description' => $record->description, 'model' => $draft]);
}

// The teacher's grading form.
$gradeform = null;
if ($grading) {
    $gradeform = new \mod_gear\form\grade_form($url, ['grademax' => (float) $gear->grade]);
    if ($gradeform->is_cancelled()) {
        redirect($backurl);
    }
    if ($data = $gradeform->get_data()) {
        $grade = null;
        if ($gear->grade > 0 && isset($data->grade) && trim($data->grade) !== '') {
            $grade = unformat_float($data->grade, true);
        }
        $DB->update_record('gear_submissions', (object) [
            'id' => $record->id,
            'grade' => $grade,
            'feedback' => $data->feedback,
            'grader' => $USER->id,
            'timegraded' => time(),
        ]);
        gear_update_grades($gear, (int) $userid);
        redirect($backurl, get_string('submissiongradesaved', 'mod_gear'), null, \core\output\notification::NOTIFY_SUCCESS);
    }
    $gradeform->set_data([
        'id' => $cm->id, 'userid' => $userid,
        'grade' => $record->grade === null ? '' : format_float((float) $record->grade, 2),
        'feedback' => $record->feedback,
    ]);
}

$modelurl = submission::file_url($record, $context);
if ($modelurl) {
    $PAGE->requires->js_call_amd('mod_gear/submission', 'init', [[
        'gearid' => (int) $gear->id,
        'url' => $modelurl,
        'points' => submission::points($record),
        'editable' => !$grading && !$locked,
        'label' => $record->title,
    ]]);
}

echo $OUTPUT->header();
echo $OUTPUT->heading(format_string($gear->name) . ': ' . get_string('submissiontitleheading', 'mod_gear'), 2);
$backlabel = get_string($grading ? 'submissionsback' : 'submissionback', 'mod_gear');
echo html_writer::link($backurl, $backlabel, ['class' => 'btn btn-link pl-0']);

if ($grading) {
    $student = core_user::get_user($userid, '*', MUST_EXIST);
    echo $OUTPUT->heading(get_string('submissionof', 'mod_gear', fullname($student)), 3);
}
if ($form) {
    $form->display();
} else {
    echo html_writer::tag('h3', s($record->title), ['class' => 'h4']);
    echo html_writer::div(format_text($record->description, FORMAT_PLAIN), 'mb-3');
}

if ($record->grade !== null && !$grading) {
    echo $OUTPUT->notification(get_string('submissiongraded', 'mod_gear', format_float((float) $record->grade, 2)) .
        ($record->feedback ? ' ' . s($record->feedback) : ''), \core\output\notification::NOTIFY_SUCCESS);
}

if (\mod_gear\local\peer_review::enabled($gear) && ($locked || $grading)) {
    $received = \mod_gear\local\peer_review::get_received((int) $record->id, $grading);
    echo html_writer::tag('h3', get_string('peerreceived', 'mod_gear'), ['class' => 'h5 mt-3']);
    if (!$received) {
        echo html_writer::tag('p', get_string('peernonereceived', 'mod_gear'), ['class' => 'text-muted']);
    }
    $n = 0;
    foreach ($received as $r) {
        $n++;
        $who = $grading ? fullname($r) : get_string('peerreviewernumber', 'mod_gear', $n);
        echo html_writer::div(
            html_writer::tag('strong', s($who)) . ' ' . get_string('peerratingshort', 'mod_gear', (int) $r->rating) .
            html_writer::div(s((string) $r->comment), 'mt-1'),
            'border rounded p-2 mb-2'
        );
    }
}

echo $OUTPUT->render_from_template('mod_gear/submission_viewer', [
    'gearid' => (int) $gear->id,
    'editable' => !$grading && !$locked,
    'hasmodel' => $modelurl !== '',
    'label' => s($record->title),
]);

if (!$grading) {
    $status = $locked ? get_string('submissionstatus_submitted', 'mod_gear') : get_string('submissionstatus_draft', 'mod_gear');
    echo html_writer::tag('p', html_writer::tag('strong', get_string('submissionstatus', 'mod_gear') . ': ') . $status);
    if (!$locked && $modelurl) {
        echo $OUTPUT->single_button(
            new moodle_url($url, ['action' => 'submit', 'sesskey' => sesskey()]),
            get_string('submissionhandin', 'mod_gear'),
            'post',
            ['class' => 'mb-3']
        );
    }
    if ($locked && $record->grade === null) {
        echo $OUTPUT->single_button(
            new moodle_url($url, ['action' => 'draft', 'sesskey' => sesskey()]),
            get_string('submissiontakeback', 'mod_gear'),
            'post'
        );
    }
} else {
    $gradeform->display();
}
echo $OUTPUT->footer();

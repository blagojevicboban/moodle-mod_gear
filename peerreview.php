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
 * Peer review: the classmates' models a student reviews, and the page where one review is written.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

use mod_gear\local\peer_review;
use mod_gear\local\submission;

$id = required_param('id', PARAM_INT); // Course module ID.
$reviewid = optional_param('review', 0, PARAM_INT);

$cm = get_coursemodule_from_id('gear', $id, 0, false, MUST_EXIST);
$course = $DB->get_record('course', ['id' => $cm->course], '*', MUST_EXIST);
$gear = $DB->get_record('gear', ['id' => $cm->instance], '*', MUST_EXIST);
$context = context_module::instance($cm->id);

require_login($course, true, $cm);
require_capability('mod/gear:submit', $context);

$viewurl = new moodle_url('/mod/gear/view.php', ['id' => $cm->id]);
if (!peer_review::enabled($gear)) {
    throw new moodle_exception('peerreviewoff', 'mod_gear', $viewurl);
}

$url = new moodle_url('/mod/gear/peerreview.php', ['id' => $cm->id] + ($reviewid ? ['review' => $reviewid] : []));
$listurl = new moodle_url('/mod/gear/peerreview.php', ['id' => $cm->id]);
$PAGE->set_url($url);
$PAGE->set_context($context);
$PAGE->set_title(format_string($gear->name));
$PAGE->set_heading(format_string($course->fullname));

echo $OUTPUT->header();
echo $OUTPUT->heading(format_string($gear->name) . ': ' . get_string('peerreviewheading', 'mod_gear'), 2);

if (!$reviewid) {
    echo html_writer::link($viewurl, get_string('submissionback', 'mod_gear'), ['class' => 'btn btn-link pl-0']);
    $own = submission::get((int) $gear->id, (int) $USER->id);
    if (!$own || (int) $own->status !== submission::STATUS_SUBMITTED) {
        echo $OUTPUT->notification(get_string('peerhandinfirst', 'mod_gear'), \core\output\notification::NOTIFY_INFO);
        echo $OUTPUT->footer();
        exit;
    }
    $reviews = peer_review::assign($gear, (int) $USER->id);
    [$written, $wanted] = peer_review::progress($gear, (int) $USER->id);
    echo html_writer::tag('p', get_string('peerprogress', 'mod_gear', ['done' => $written, 'wanted' => $wanted]));
    if (!$reviews) {
        echo $OUTPUT->notification(get_string('peernonetoreview', 'mod_gear'), \core\output\notification::NOTIFY_INFO);
    } else {
        $table = new html_table();
        $table->head = [get_string('peermodel', 'mod_gear'), get_string('submissionstatus', 'mod_gear'), ''];
        $table->attributes['class'] = 'table table-striped';
        $n = 0;
        foreach ($reviews as $review) {
            $n++;
            $done = (int) $review->status === peer_review::STATUS_WRITTEN;
            $table->data[] = [
                s($review->title !== '' ? $review->title : get_string('peermodelnumber', 'mod_gear', $n)),
                get_string($done ? 'peerstatus_written' : 'peerstatus_todo', 'mod_gear'),
                html_writer::link(
                    new moodle_url($listurl, ['review' => $review->id]),
                    get_string($done ? 'peeredit' : 'peerwrite', 'mod_gear')
                ),
            ];
        }
        echo html_writer::table($table);
    }
    echo $OUTPUT->footer();
    exit;
}

// One review.
echo html_writer::link($listurl, get_string('peerbacktolist', 'mod_gear'), ['class' => 'btn btn-link pl-0']);
$review = peer_review::get_own($gear, $reviewid, (int) $USER->id);
if (!$review) {
    throw new moodle_exception('peernotyours', 'mod_gear', $listurl);
}
$record = $DB->get_record('gear_submissions', ['id' => $review->submissionid, 'gearid' => $gear->id], '*', MUST_EXIST);
if ((int) $record->status !== submission::STATUS_SUBMITTED) {
    echo $OUTPUT->notification(get_string('peernotavailable', 'mod_gear'), \core\output\notification::NOTIFY_INFO);
    echo $OUTPUT->footer();
    exit;
}

$form = new \mod_gear\form\peerreview_form($url);
if ($form->is_cancelled()) {
    redirect($listurl);
}
if ($data = $form->get_data()) {
    peer_review::save($review, (int) $data->rating, (string) $data->comment);
    redirect($listurl, get_string('peersaved', 'mod_gear'), null, \core\output\notification::NOTIFY_SUCCESS);
}
$form->set_data([
    'id' => $cm->id, 'review' => $review->id,
    'rating' => $review->rating ?: 3, 'comment' => $review->comment,
]);

$modelurl = submission::file_url($record, $context);
echo html_writer::tag('h3', s($record->title), ['class' => 'h4']);
echo html_writer::div(format_text($record->description ?? '', FORMAT_PLAIN), 'mb-3');
if ($modelurl) {
    $PAGE->requires->js_call_amd('mod_gear/submission', 'init', [[
        'gearid' => (int) $gear->id,
        'url' => $modelurl,
        'points' => submission::points($record),
        'editable' => false,
        'label' => $record->title,
    ]]);
}
echo $OUTPUT->render_from_template('mod_gear/submission_viewer', [
    'gearid' => (int) $gear->id,
    'editable' => false,
    'hasmodel' => $modelurl !== '',
    'label' => s($record->title),
]);
$form->display();
echo $OUTPUT->footer();

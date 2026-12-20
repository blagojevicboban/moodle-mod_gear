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
 * View page for mod_gear.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

global $USER;


$id = optional_param('id', 0, PARAM_INT); // Course module ID.
$g = optional_param('g', 0, PARAM_INT);   // GEAR instance ID.

if ($id) {
    $cm = get_coursemodule_from_id('gear', $id, 0, false, MUST_EXIST);
    $course = $DB->get_record('course', ['id' => $cm->course], '*', MUST_EXIST);
    $gear = $DB->get_record('gear', ['id' => $cm->instance], '*', MUST_EXIST);
} else if ($g) {
    $gear = $DB->get_record('gear', ['id' => $g], '*', MUST_EXIST);
    $course = $DB->get_record('course', ['id' => $gear->course], '*', MUST_EXIST);
    $cm = get_coursemodule_from_instance('gear', $gear->id, $course->id, false, MUST_EXIST);
} else {
    throw new moodle_exception('invalidcoursemodule');
}

require_login($course, true, $cm);

$context = context_module::instance($cm->id);
require_capability('mod/gear:view', $context);

// Trigger view event.
$event = \mod_gear\event\course_module_viewed::create([
    'objectid' => $gear->id,
    'context' => $context,
]);
$event->add_record_snapshot('course', $course);
$event->add_record_snapshot('gear', $gear);
$event->trigger();

// Mark as viewed for completion.
$completion = new completion_info($course);
$completion->set_module_viewed($cm);

// Set up the page.
$PAGE->set_url('/mod/gear/view.php', ['id' => $cm->id]);
$PAGE->set_title(format_string($gear->name));
$PAGE->set_heading(format_string($course->fullname));
$PAGE->set_context($context);

// Load Three.js and addons via bundled AMD module (no longer via CDN).
// PeerJS (self-hosted in vendorjs/) is loaded by the viewer only when a second participant joins.

// Check if user can manage hotspots.
$canmanage = has_capability('mod/gear:manage', $context);

$action = optional_param('action', '', PARAM_ALPHA);
if ($action === 'loadsample') {
    require_sesskey();
    require_capability('mod/gear:manage', $context);
    if (gear_load_sample_scene($gear, $context)) {
        redirect(
            new moodle_url('/mod/gear/view.php', ['id' => $cm->id]),
            get_string('samplesceneloaded', 'mod_gear'),
            null,
            \core\output\notification::NOTIFY_SUCCESS
        );
    }
    redirect(new moodle_url('/mod/gear/view.php', ['id' => $cm->id]));
}
if ($action === 'loadlibrary') {
    require_sesskey();
    require_capability('mod/gear:manage', $context);
    $libraryid = optional_param('libraryid', '', PARAM_ALPHANUMEXT);
    if (gear_load_library_model($gear, $context, $libraryid)) {
        redirect(
            new moodle_url('/mod/gear/view.php', ['id' => $cm->id]),
            get_string('library_loaded', 'mod_gear'),
            null,
            \core\output\notification::NOTIFY_SUCCESS
        );
    }
    redirect(new moodle_url('/mod/gear/view.php', ['id' => $cm->id]));
}

// Get models for this activity (with file URLs).
$models = gear_get_models($gear->id, $context->id);
$usdzurls = array_filter(array_column($models, 'usdzurl'));

// Prepare JS configuration.
$touraudiourl = moodle_url::make_pluginfile_url($context->id, 'mod_gear', 'tour_audio', 0, '/', 'x')->out(false);
$touraudiourl = substr($touraudiourl, 0, -1);
$jsconfig = [
    'cmid' => $cm->id,
    'gearid' => $gear->id,
    'name' => format_string($gear->name),
    'config' => json_decode($gear->scene_config ?? '{}', true),
    'ar_enabled' => (bool) $gear->ar_enabled,
    'vr_enabled' => (bool) $gear->vr_enabled,
    'canmanage' => $canmanage,
    'userid' => $USER->id,
    'peerjsurl' => (new moodle_url('/mod/gear/vendorjs/peerjs.min.js'))->out(false),
    'collab' => gear_collaboration_enabled() && !isguestuser(),
    'aiavailable' => $canmanage && gear_ai_available(),
    'peerserver' => gear_get_peer_server(),
    'usdzurl' => $usdzurls ? reset($usdzurls) : '',
    'touraudiourl' => $touraudiourl,
    'dracopath' => (new moodle_url('/mod/gear/vendorjs/draco/'))->out(false),
    'basispath' => (new moodle_url('/mod/gear/vendorjs/basis/'))->out(false),
];
if (!empty($models)) {
    $PAGE->requires->js_call_amd('mod_gear/viewer-lazy', 'init', [$jsconfig]);
}

// Prepare data for template.
$templatedata = [
    'name' => format_string($gear->name),
    'intro' => format_module_intro('gear', $gear, $cm->id),
    'has_models' => !empty($models),
    'ar_enabled' => (bool) $gear->ar_enabled,
    'vr_enabled' => (bool) $gear->vr_enabled,
    'cmid' => $cm->id,
    'can_manage' => $canmanage,
    'collab' => $jsconfig['collab'],
    'ai_available' => $jsconfig['aiavailable'],
    'reporturl' => (new moodle_url('/mod/gear/report.php', ['id' => $cm->id]))->out(),
    'viewurl' => (new moodle_url('/mod/gear/view.php', ['id' => $cm->id]))->out(false),
    'sesskey' => sesskey(),
    'library_models' => (empty($models) && $canmanage) ? array_values(array_map(function (array $item): array {
        return [
            'id' => $item['id'],
            'icon' => $item['icon'],
            'category' => $item['category'],
            'title' => $item['title'],
            'description' => $item['description'],
        ];
    }, gear_get_model_library())) : [],
];

// Output.
echo $OUTPUT->header();
if (!empty($gear->submissionmode)) {
    echo $OUTPUT->render_from_template('mod_gear/submission_panel', [
        'cansubmit' => has_capability('mod/gear:submit', $context),
        'canmanage' => $canmanage,
        'submissionurl' => (new moodle_url('/mod/gear/submission.php', ['id' => $cm->id]))->out(false),
        'submissionsurl' => (new moodle_url('/mod/gear/submissions.php', ['id' => $cm->id]))->out(false),
        'count' => $canmanage ? $DB->count_records('gear_submissions', ['gearid' => $gear->id]) : 0,
        'haspeer' => \mod_gear\local\peer_review::enabled($gear) && has_capability('mod/gear:submit', $context),
        'peerurl' => (new moodle_url('/mod/gear/peerreview.php', ['id' => $cm->id]))->out(false),
    ]);
}
echo $OUTPUT->render_from_template('mod_gear/view', $templatedata);
echo $OUTPUT->footer();

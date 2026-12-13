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
 * Stores the recorded or uploaded narration of a guided tour step.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('AJAX_SCRIPT', true);

require_once(__DIR__ . '/../../config.php');

$cmid = required_param('cmid', PARAM_INT);

$cm = get_coursemodule_from_id('gear', $cmid, 0, false, MUST_EXIST);
$course = $DB->get_record('course', ['id' => $cm->course], '*', MUST_EXIST);
$context = context_module::instance($cm->id);

require_login($course, false, $cm);
require_sesskey();
require_capability('mod/gear:manage', $context);

header('Content-Type: application/json; charset=utf-8');

/**
 * Print a failure and stop.
 *
 * @param string $message Text for the user
 */
function mod_gear_tour_audio_fail(string $message): void {
    echo json_encode(['success' => false, 'message' => $message]);
    exit;
}

if (empty($_FILES['file']) || !is_uploaded_file($_FILES['file']['tmp_name'])) {
    mod_gear_tour_audio_fail(get_string('error:nomediauploaded', 'gear'));
}
$fileinfo = $_FILES['file'];
if ($fileinfo['error'] !== UPLOAD_ERR_OK) {
    mod_gear_tour_audio_fail(get_string('error:mediauploadfailed', 'gear', $fileinfo['error']));
}
$maxbytes = get_max_upload_file_size($CFG->maxbytes, $course->maxbytes);
if ($maxbytes > 0 && $fileinfo['size'] > $maxbytes) {
    mod_gear_tour_audio_fail(get_string('error:mediafiletoolarge', 'gear', display_size($maxbytes)));
}

// The browser recorder gives audio/webm or audio/ogg (the content sniffer may call a webm "video/webm").
$mimetypes = [
    'audio/webm' => 'webm', 'video/webm' => 'webm', 'audio/ogg' => 'ogg', 'application/ogg' => 'ogg',
    'audio/mpeg' => 'mp3', 'audio/mp4' => 'm4a', 'audio/x-m4a' => 'm4a', 'video/mp4' => 'm4a',
    'audio/wav' => 'wav', 'audio/x-wav' => 'wav', 'audio/wave' => 'wav',
];
$finfo = finfo_open(FILEINFO_MIME_TYPE);
$mimetype = $finfo ? finfo_file($finfo, $fileinfo['tmp_name']) : false;
if ($finfo) {
    finfo_close($finfo);
}
if (!$mimetype || !isset($mimetypes[$mimetype])) {
    mod_gear_tour_audio_fail(get_string('error:unsupportedmediatype', 'gear'));
}

$filename = 'step-' . bin2hex(random_bytes(6)) . '.' . $mimetypes[$mimetype];
try {
    get_file_storage()->create_file_from_pathname([
        'contextid' => $context->id,
        'component' => 'mod_gear',
        'filearea' => 'tour_audio',
        'itemid' => 0,
        'filepath' => '/',
        'filename' => $filename,
        'userid' => $USER->id,
    ], $fileinfo['tmp_name']);
} catch (Exception $e) {
    mod_gear_tour_audio_fail(get_string('error:mediauploadfailed', 'gear', $e->getMessage()));
}
echo json_encode(['success' => true, 'filename' => $filename]);

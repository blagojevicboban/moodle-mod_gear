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
 * Connection test for the PeerJS server set in the plugin settings (administrators only).
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

require_once(__DIR__ . '/../../config.php');
require_once(__DIR__ . '/lib.php');

require_login();
require_capability('moodle/site:config', context_system::instance());

$url = optional_param('url', null, PARAM_RAW_TRIMMED);
$url = $url === null ? (string) get_config('mod_gear', 'peerjs_server') : clean_param($url, PARAM_URL);

$PAGE->set_context(context_system::instance());
$PAGE->set_url(new moodle_url('/mod/gear/peer_test.php'));
$PAGE->set_title(get_string('peertest', 'mod_gear'));
$PAGE->set_heading(get_string('peertest', 'mod_gear'));

[$ok, $key, $param] = gear_check_peer_server($url);

echo $OUTPUT->header();
echo $OUTPUT->notification(
    get_string($key, 'mod_gear', $param),
    $ok ? \core\output\notification::NOTIFY_SUCCESS : \core\output\notification::NOTIFY_ERROR
);
echo $OUTPUT->single_button(
    new moodle_url('/admin/settings.php', ['section' => 'modsettinggear']),
    get_string('back'),
    'get'
);
echo $OUTPUT->footer();

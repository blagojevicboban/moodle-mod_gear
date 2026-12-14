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

namespace mod_gear\form;

defined('MOODLE_INTERNAL') || die();

require_once($CFG->libdir . '/formslib.php');

/**
 * Form where a student writes the review of a classmate's 3D model.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class peerreview_form extends \moodleform {
    /**
     * Form fields.
     */
    protected function definition(): void {
        $mform = $this->_form;

        $ratings = [];
        for ($i = 5; $i >= 1; $i--) {
            $ratings[$i] = get_string('peerrating_' . $i, 'mod_gear');
        }
        $mform->addElement('select', 'rating', get_string('peerrating', 'mod_gear'), $ratings);
        $mform->setType('rating', PARAM_INT);

        $mform->addElement('textarea', 'comment', get_string('peercomment', 'mod_gear'), ['rows' => 6, 'cols' => 60]);
        $mform->setType('comment', PARAM_TEXT);
        $mform->addRule('comment', null, 'required', null, 'client');
        $mform->addHelpButton('comment', 'peercomment', 'mod_gear');

        $mform->addElement('hidden', 'id');
        $mform->setType('id', PARAM_INT);
        $mform->addElement('hidden', 'review');
        $mform->setType('review', PARAM_INT);

        $this->add_action_buttons(false, get_string('peersave', 'mod_gear'));
    }
}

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
 * Form where a teacher grades a student submission.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class grade_form extends \moodleform {
    /**
     * Form fields.
     */
    protected function definition(): void {
        $mform = $this->_form;
        $max = (float) ($this->_customdata['grademax'] ?? 0);

        if ($max > 0) {
            $mform->addElement('text', 'grade', get_string('submissiongrade', 'mod_gear', format_float($max, 0)), ['size' => 6]);
            $mform->setType('grade', PARAM_RAW);
        }
        $mform->addElement('textarea', 'feedback', get_string('submissionfeedback', 'mod_gear'), ['rows' => 4, 'cols' => 60]);
        $mform->setType('feedback', PARAM_TEXT);

        $mform->addElement('hidden', 'id');
        $mform->setType('id', PARAM_INT);
        $mform->addElement('hidden', 'userid');
        $mform->setType('userid', PARAM_INT);

        $this->add_action_buttons(false, get_string('submissionsavegrade', 'mod_gear'));
    }

    /**
     * The grade must be a number between 0 and the maximum.
     *
     * @param array $data Submitted data
     * @param array $files Submitted files
     * @return array Errors by field
     */
    public function validation($data, $files): array {
        $errors = parent::validation($data, $files);
        $max = (float) ($this->_customdata['grademax'] ?? 0);
        if ($max > 0 && trim((string) ($data['grade'] ?? '')) !== '') {
            $value = unformat_float($data['grade'], true);
            if ($value === null || $value === false || $value < 0 || $value > $max) {
                $errors['grade'] = get_string('submissiongradeinvalid', 'mod_gear', format_float($max, 0));
            }
        }
        return $errors;
    }
}

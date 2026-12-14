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
 * Activity module form for mod_gear.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

require_once($CFG->dirroot . '/course/moodleform_mod.php');

/**
 * GEAR activity module form.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class mod_gear_mod_form extends moodleform_mod {
    /**
     * Define the form elements.
     *
     * @return void
     */
    public function definition(): void {
        global $CFG;

        $mform = $this->_form;

        // General section.
        $mform->addElement('header', 'general', get_string('general', 'form'));

        // Activity name.
        $mform->addElement('text', 'name', get_string('gearname', 'gear'), ['size' => '64']);
        $mform->setType('name', PARAM_TEXT);
        $mform->addRule('name', null, 'required', null, 'client');
        $mform->addRule('name', get_string('maximumchars', '', 255), 'maxlength', 255, 'client');
        $mform->addHelpButton('name', 'gearname', 'gear');

        // Description.
        $this->standard_intro_elements();

        // 3D Models section.
        $mform->addElement('header', 'modelsection', get_string('modelsection', 'gear'));

        // File picker for 3D models.
        $maxbytes = get_max_upload_file_size($CFG->maxbytes);
        $mform->addElement(
            'filemanager',
            'modelfiles',
            get_string('modelfiles', 'gear'),
            null,
            [
                'subdirs' => 1,
                'maxbytes' => $maxbytes,
                'maxfiles' => 20,
                'accepted_types' => '*',
            ]
        );
        $mform->addHelpButton('modelfiles', 'modelfiles', 'gear');

        // Link to the free model catalog.
        $mform->addElement('static', 'modelcatalog', '', get_string('modelcataloglink', 'gear', html_writer::link(
            'https://codelabedu.com/gear-models',
            get_string('modelcatalogname', 'gear'),
            ['target' => '_blank', 'rel' => 'noopener']
        )));

        // Scene settings section.
        $mform->addElement('header', 'scenesettings', get_string('scenesettings', 'gear'));

        // AR enabled.
        $mform->addElement('advcheckbox', 'ar_enabled', get_string('ar_enabled', 'gear'));
        $mform->setDefault('ar_enabled', 1);
        $mform->addHelpButton('ar_enabled', 'ar_enabled', 'gear');

        // VR enabled.
        $mform->addElement('advcheckbox', 'vr_enabled', get_string('vr_enabled', 'gear'));
        $mform->setDefault('vr_enabled', 1);
        $mform->addHelpButton('vr_enabled', 'vr_enabled', 'gear');

        // Background color.
        $mform->addElement('text', 'background_color', get_string('background_color', 'gear'), ['size' => '10']);
        $mform->setType('background_color', PARAM_TEXT);
        $mform->setDefault('background_color', '#1a1a2e');

        // Lighting preset.
        $lightingoptions = [
            'studio' => get_string('lighting_studio', 'gear'),
            'outdoor' => get_string('lighting_outdoor', 'gear'),
            'dark' => get_string('lighting_dark', 'gear'),
        ];
        $mform->addElement('select', 'lighting', get_string('lighting', 'gear'), $lightingoptions);
        $mform->setDefault('lighting', 'studio');

        // Text alternative of the 3D scene for screen readers.
        $attributes = ['rows' => 3, 'cols' => 60, 'maxlength' => 500];
        $mform->addElement('textarea', 'scene_alt', get_string('scenealt', 'gear'), $attributes);
        $mform->setType('scene_alt', PARAM_TEXT);
        $mform->addHelpButton('scene_alt', 'scenealt', 'gear');

        // Optional mode: students submit their own 3D model.
        $mform->addElement('advcheckbox', 'submissionmode', get_string('submissionmode', 'gear'));
        $mform->setDefault('submissionmode', 0);
        $mform->addHelpButton('submissionmode', 'submissionmode', 'gear');

        // Peer review of the submitted models.
        $peeroptions = [0 => get_string('peerreviews_off', 'gear')];
        for ($i = 1; $i <= \mod_gear\local\peer_review::MAX_REVIEWS; $i++) {
            $peeroptions[$i] = get_string('peerreviews_n', 'gear', $i);
        }
        $mform->addElement('select', 'peerreviews', get_string('peerreviews', 'gear'), $peeroptions);
        $mform->setDefault('peerreviews', 0);
        $mform->addHelpButton('peerreviews', 'peerreviews', 'gear');
        $mform->hideIf('peerreviews', 'submissionmode', 'notchecked');

        // Hotspots settings.
        $mform->addElement('header', 'hotspotsettings', get_string('hotspots', 'gear'));
        $mform->addElement('advcheckbox', 'enablehotspots', get_string('enablehotspots', 'gear'));
        $mform->setDefault('enablehotspots', 1);
        $mform->addHelpButton('enablehotspots', 'enablehotspots', 'gear');

        $mform->addElement('advcheckbox', 'edithotspots', get_string('edithotspots', 'gear'));
        $mform->setDefault('edithotspots', 1);
        $mform->addHelpButton('edithotspots', 'edithotspots', 'gear');

        // Hotspot scale slider.
        $mform->addElement(
            'text',
            'hotspot_scale',
            get_string('hotspotscale', 'gear'),
            ['size' => '5', 'step' => '0.1', 'min' => '0.1', 'max' => '3']
        );
        $mform->setType('hotspot_scale', PARAM_FLOAT);
        $mform->setDefault('hotspot_scale', 1.5);
        $mform->addHelpButton('hotspot_scale', 'hotspotscale', 'gear');

        // Standard course module elements.
        $this->standard_grading_coursemodule_elements();
        $this->standard_coursemodule_elements();

        // Action buttons.
        $this->add_action_buttons();
    }

    /**
     * Add the custom completion rules to the form.
     *
     * @return string[] Names of the added elements
     */
    public function add_completion_rules(): array {
        $mform = $this->_form;

        $mform->addElement('advcheckbox', 'completionhotspots', '', get_string('completionhotspots', 'gear'));
        $mform->setDefault('completionhotspots', 0);

        $group = [];
        $group[] = $mform->createElement('checkbox', 'completionpointsenabled', '', get_string('completionpoints', 'gear'));
        $group[] = $mform->createElement('text', 'completionpoints', '', ['size' => 4]);
        $mform->addGroup($group, 'completionpointsgroup', get_string('completionpoints', 'gear'), [' '], false);
        $mform->setType('completionpoints', PARAM_INT);
        $mform->setDefault('completionpoints', 10);
        $mform->disabledIf('completionpoints', 'completionpointsenabled', 'notchecked');
        $mform->hideIf('completionpointsgroup', 'completion', 'neq', COMPLETION_TRACKING_AUTOMATIC);

        return ['completionhotspots', 'completionpointsgroup'];
    }

    /**
     * Whether a custom completion rule is enabled in the submitted data.
     *
     * @param array $data Form data
     * @return bool
     */
    public function completion_rule_enabled($data): bool {
        $points = !empty($data['completionpointsenabled']) && !empty($data['completionpoints']);
        return !empty($data['completionhotspots']) || $points;
    }

    /**
     * Form data after submit: an unchecked points rule means 0.
     *
     * @return stdClass|false
     */
    public function get_data() {
        $data = parent::get_data();
        if (!$data) {
            return false;
        }
        if (!empty($data->completionunlocked)) {
            // Turn the rules off when their checkboxes are not ticked or completion is not automatic.
            $automatic = !empty($data->completion) && $data->completion == COMPLETION_TRACKING_AUTOMATIC;
            if (empty($data->completionpointsenabled) || !$automatic) {
                $data->completionpoints = 0;
            }
            if (!$automatic) {
                $data->completionhotspots = 0;
            }
        }
        return $data;
    }

    /**
     * Perform data validation.
     *
     * @param array $data The form data
     * @param array $files The uploaded files
     * @return array Validation errors
     */
    public function validation($data, $files): array {
        global $USER;

        $errors = parent::validation($data, $files);

        // Validate background color format.
        if (!empty($data['background_color'])) {
            if (!preg_match('/^#[0-9A-Fa-f]{6}$/', $data['background_color'])) {
                $errors['background_color'] = get_string('invalidcolor', 'gear');
            }
        }

        // Validate uploaded 3D model and texture extensions (Moodle core does not register glb/gltf/usdz by default).
        if (!empty($data['modelfiles'])) {
            $fs = get_file_storage();
            $usercontext = context_user::instance($USER->id);
            $draftfiles = $fs->get_area_files($usercontext->id, 'user', 'draft', (int) $data['modelfiles'], 'id', false);
            $allowedexts = ['glb', 'gltf', 'bin', 'usdz', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ktx2'];
            $invalidfiles = [];
            foreach ($draftfiles as $file) {
                $ext = strtolower(pathinfo($file->get_filename(), PATHINFO_EXTENSION));
                if (!in_array($ext, $allowedexts, true)) {
                    $invalidfiles[] = $file->get_filename();
                }
            }
            if (!empty($invalidfiles)) {
                $errors['modelfiles'] = get_string('invalidmodelfiletype', 'gear', implode(', ', $invalidfiles));
            }
        }

        return $errors;
    }

    /**
     * Preprocess form data before display.
     *
     * @param array $defaultvalues The default values
     * @return void
     */
    public function data_preprocessing(&$defaultvalues): void {
        parent::data_preprocessing($defaultvalues);

        // The points rule is a checkbox plus a number.
        $defaultvalues['completionpointsenabled'] = !empty($defaultvalues['completionpoints']) ? 1 : 0;

        // Decode scene config if present.
        if (!empty($defaultvalues['scene_config'])) {
            $config = json_decode($defaultvalues['scene_config'], true);
            if ($config) {
                $defaultvalues['background_color'] = $config['background'] ?? '#1a1a2e';
                $defaultvalues['lighting'] = $config['lighting'] ?? 'studio';
                $defaultvalues['scene_alt'] = $config['alt'] ?? '';
                if (isset($config['camera']['hotspotScale'])) {
                    $defaultvalues['hotspot_scale'] = $config['camera']['hotspotScale'];
                }
                if (isset($config['hotspots']['enabled'])) {
                    $defaultvalues['enablehotspots'] = (int) $config['hotspots']['enabled'];
                }
                if (isset($config['hotspots']['edit'])) {
                    $defaultvalues['edithotspots'] = (int) $config['hotspots']['edit'];
                }
            }
        }

        // Prepare file manager for existing files.
        if ($this->current->instance) {
            $context = context_module::instance($this->current->coursemodule);
            $draftitemid = file_get_submitted_draft_itemid('modelfiles');
            file_prepare_draft_area(
                $draftitemid,
                $context->id,
                'mod_gear',
                'model',
                0,
                ['subdirs' => 1, 'maxfiles' => 20]
            );
            $defaultvalues['modelfiles'] = $draftitemid;
        }
    }
}

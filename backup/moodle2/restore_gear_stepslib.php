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
 * Restore steps library for mod_gear.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */



/**
 * Restore step for mod_gear.
 */
class restore_gear_activity_structure_step extends restore_activity_structure_step {
    /**
     * Define the structure of the restore step.
     *
     * @return restore_path_element[]
     */
    protected function define_structure() {
        $paths = [];

        $paths[] = new restore_path_element('gear', '/activity/gear');
        $paths[] = new restore_path_element('gear_model', '/activity/gear/gear_models/gear_model');
        $paths[] = new restore_path_element('gear_hotspot', '/activity/gear/gear_hotspots/gear_hotspot');
        if ($this->get_setting_value('userinfo')) {
            $paths[] = new restore_path_element('gear_tracking', '/activity/gear/gear_trackings/gear_tracking');
            $paths[] = new restore_path_element('gear_submission', '/activity/gear/gear_submissions/gear_submission');
            $paths[] = new restore_path_element('gear_peerreview', '/activity/gear/gear_peerreviews/gear_peerreview');
        }

        return $this->prepare_activity_structure($paths);
    }

    /**
     * Process the restoration of the gear main record.
     *
     * @param array $data The data from the XML
     */
    protected function process_gear($data) {
        global $DB;

        $data = (object)$data;
        $oldid = $data->id;
        $data->course = $this->get_courseid();
        $data->timemodified = $this->apply_date_offset($data->timemodified);
        $data->timecreated = $this->apply_date_offset($data->timecreated);

        // Insert the gear record.
        $newitemid = $DB->insert_record('gear', $data);
        $this->apply_activity_instance($newitemid);
    }

    /**
     * Process the restoration of gear models.
     *
     * @param array $data The data from the XML
     */
    protected function process_gear_model($data) {
        global $DB;

        $data = (object)$data;
        $oldid = $data->id;
        $data->gearid = $this->get_new_parentid('gear');
        $data->timecreated = $this->apply_date_offset($data->timecreated);

        $newitemid = $DB->insert_record('gear_models', $data);
        $this->set_mapping('gear_model', $oldid, $newitemid);
    }

    /**
     * Process the restoration of gear hotspots.
     *
     * @param array $data The data from the XML
     */
    protected function process_gear_hotspot($data) {
        global $DB;

        $data = (object)$data;
        $oldid = $data->id;
        $data->gearid = $this->get_new_parentid('gear');

        // Map modelid if it exists.
        if (!empty($data->modelid)) {
             $data->modelid = $this->get_mappingid('gear_model', $data->modelid);
        }
        $data->timecreated = isset($data->timecreated) ? $this->apply_date_offset($data->timecreated) : time();

        $newitemid = $DB->insert_record('gear_hotspots', $data);
        $this->set_mapping('gear_hotspot', $oldid, $newitemid, true);
    }

    /**
     * Process the restoration of gear tracking data.
     *
     * @param array $data The data from the XML
     */
    protected function process_gear_tracking($data) {
        global $DB;

        $data = (object)$data;
        $data->gearid = $this->get_new_parentid('gear');
        $data->userid = $this->get_mappingid('user', $data->userid);
        if (!$data->userid) {
            return;
        }
        $data->timecreated = $this->apply_date_offset($data->timecreated);

        $DB->insert_record('gear_tracking', $data);
    }

    /**
     * Process the restoration of a student submission.
     *
     * @param array $data The data from the XML
     */
    protected function process_gear_submission($data) {
        global $DB;

        $data = (object)$data;
        $oldid = $data->id;
        $data->gearid = $this->get_new_parentid('gear');
        $data->userid = $this->get_mappingid('user', $data->userid);
        if (!$data->userid) {
            return;
        }
        $data->grader = empty($data->grader) ? null : ($this->get_mappingid('user', $data->grader) ?: null);
        $data->timecreated = $this->apply_date_offset($data->timecreated);
        $data->timemodified = $this->apply_date_offset($data->timemodified);

        $newid = $DB->insert_record('gear_submissions', $data);
        $this->set_mapping('gear_submission', $oldid, $newid, true);
    }

    /**
     * Process the restoration of a peer review.
     *
     * @param array $data The data from the XML
     */
    protected function process_gear_peerreview($data) {
        global $DB;

        $data = (object)$data;
        $data->gearid = $this->get_new_parentid('gear');
        $data->submissionid = $this->get_mappingid('gear_submission', $data->submissionid);
        $data->reviewerid = $this->get_mappingid('user', $data->reviewerid);
        if (!$data->submissionid || !$data->reviewerid) {
            return;
        }
        $data->timecreated = $this->apply_date_offset($data->timecreated);
        $data->timemodified = $this->apply_date_offset($data->timemodified);

        $DB->insert_record('gear_peerreviews', $data);
    }

    /**
     * After execution actions.
     */
    protected function after_execute() {
        global $DB;

        // Hotspots can be unlocked by other hotspots (requires_id in the config): point them at the restored ids.
        $gearid = $this->get_new_parentid('gear');
        foreach ($DB->get_records('gear_hotspots', ['gearid' => $gearid], '', 'id, config') as $hotspot) {
            $config = json_decode($hotspot->config ?? '', true);
            if (is_array($config) && !empty($config['requires_id'])) {
                $newid = $this->get_mappingid('gear_hotspot', $config['requires_id']);
                $config['requires_id'] = $newid ?: '';
                $DB->set_field('gear_hotspots', 'config', json_encode($config), ['id' => $hotspot->id]);
            }
        }

        // A step of the guided tour can open a hotspot (scene_config tour, key hotspot): point it at the restored hotspot.
        $sceneconfig = json_decode((string) $DB->get_field('gear', 'scene_config', ['id' => $gearid]), true);
        if (is_array($sceneconfig) && !empty($sceneconfig['tour']) && is_array($sceneconfig['tour'])) {
            foreach ($sceneconfig['tour'] as $i => $step) {
                if (is_array($step) && !empty($step['hotspot'])) {
                    $sceneconfig['tour'][$i]['hotspot'] = (int) $this->get_mappingid('gear_hotspot', $step['hotspot']);
                }
            }
            $DB->set_field('gear', 'scene_config', json_encode($sceneconfig), ['id' => $gearid]);
        }

        // Add related files.
        $this->add_related_files('mod_gear', 'intro', null);
        $this->add_related_files('mod_gear', 'model', null);
        $this->add_related_files('mod_gear', 'tour_audio', null);
        $this->add_related_files('mod_gear', 'submission', 'gear_submission');
        $this->add_related_files('mod_gear', 'hotspot_media', 'gear_hotspot');

        // Update media URLs if hotspot_media files exist for restored hotspots.
        $context = \context_module::instance($this->task->get_moduleid());
        $fs = get_file_storage();
        foreach ($DB->get_records('gear_hotspots', ['gearid' => $gearid], '', 'id, type, config') as $hotspot) {
            $files = $fs->get_area_files($context->id, 'mod_gear', 'hotspot_media', $hotspot->id, 'id DESC', false);
            if (!empty($files)) {
                $file = reset($files);
                $url = \moodle_url::make_pluginfile_url(
                    $context->id,
                    'mod_gear',
                    'hotspot_media',
                    $hotspot->id,
                    $file->get_filepath(),
                    $file->get_filename()
                )->out(false);

                $config = json_decode($hotspot->config ?? '', true);
                if (!is_array($config)) {
                    $config = [];
                }
                if ($hotspot->type === 'audio') {
                    $config['audioUrl'] = $url;
                } else if ($hotspot->type === 'video') {
                    $config['videoUrl'] = $url;
                }
                $DB->set_field('gear_hotspots', 'config', json_encode($config), ['id' => $hotspot->id]);
            }
        }
    }
}

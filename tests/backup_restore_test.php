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

namespace mod_gear;

/**
 * Backup and restore tests for mod_gear.
 *
 * @package    mod_gear
 * @category   test
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \backup_gear_activity_structure_step
 * @covers     \restore_gear_activity_structure_step
 */
final class backup_restore_test extends \advanced_testcase {
    /**
     * Duplicate an activity with the API of the running Moodle: duplicate_module() is deprecated since Moodle 5.2.
     *
     * @param \stdClass $course Course record
     * @param \stdClass $cm Course module record
     * @return \cm_info|\stdClass|null The new course module
     */
    private function duplicate_cm(\stdClass $course, \stdClass $cm) {
        $hasactions = class_exists(\core_courseformat\formatactions::class)
            && method_exists(\core_courseformat\local\cmactions::class, 'duplicate');
        if ($hasactions) {
            return \core_courseformat\formatactions::cm($course->id)->duplicate((int) $cm->id);
        }
        return duplicate_module($course, $cm);
    }

    /**
     * Test duplicating a GEAR activity preserves models, hotspots, and remaps requires_id.
     */
    public function test_duplicate_activity_remaps_hotspot_dependencies(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();

        $course = $this->getDataGenerator()->create_course();
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');

        $gear = $generator->create_instance(['course' => $course->id, 'name' => 'Original GEAR']);
        $model = $generator->create_model(['gearid' => $gear->id, 'name' => 'cube.glb']);
        $qspot = $generator->create_hotspot([
            'gearid' => $gear->id,
            'modelid' => $model->id,
            'type' => 'quiz',
            'title' => 'Gate Quiz',
            'config' => json_encode(['options' => ['1', '2'], 'correctAnswer' => 1, 'points' => 10]),
        ]);
        $generator->create_hotspot([
            'gearid' => $gear->id,
            'modelid' => $model->id,
            'type' => 'info',
            'title' => 'Unlocked Info',
            'config' => json_encode(['requires_id' => $qspot->id]),
        ]);

        $cm = get_coursemodule_from_id('gear', $gear->cmid, 0, false, MUST_EXIST);
        $newcm = $this->duplicate_cm($course, $cm);
        $this->assertNotEmpty($newcm);

        $newmodels = array_values($DB->get_records('gear_models', ['gearid' => $newcm->instance]));
        $this->assertCount(1, $newmodels);
        $this->assertNotEquals($model->id, $newmodels[0]->id);

        $newhotspots = array_values($DB->get_records('gear_hotspots', ['gearid' => $newcm->instance], 'sortorder ASC'));
        $this->assertCount(2, $newhotspots);
        $this->assertEquals($newmodels[0]->id, $newhotspots[0]->modelid);

        $unlockedcfg = json_decode($newhotspots[1]->config, true);
        $this->assertEquals($newhotspots[0]->id, $unlockedcfg['requires_id']);
    }

    /**
     * Test duplicating a GEAR activity restores hotspot_media files.
     */
    public function test_duplicate_activity_preserves_hotspot_media(): void {
        global $DB, $USER;
        $this->resetAfterTest();
        $this->setAdminUser();

        $course = $this->getDataGenerator()->create_course();
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');

        $gear = $generator->create_instance(['course' => $course->id, 'name' => 'Audio GEAR']);
        $cm = get_coursemodule_from_id('gear', $gear->cmid, 0, false, MUST_EXIST);
        $context = \context_module::instance($cm->id);

        $hotspot = $generator->create_hotspot([
            'gearid' => $gear->id,
            'type' => 'audio',
            'title' => 'Audio Point',
            'config' => json_encode(['audioUrl' => '']),
        ]);

        // Attach audio file to hotspot_media.
        $fs = get_file_storage();
        $filerecord = [
            'contextid' => $context->id,
            'component' => 'mod_gear',
            'filearea' => 'hotspot_media',
            'itemid' => $hotspot->id,
            'filepath' => '/',
            'filename' => 'narration.mp3',
            'userid' => $USER->id,
        ];
        $fs->create_file_from_string($filerecord, 'audio data content');

        // Duplicate the activity.
        $newcm = $this->duplicate_cm($course, $cm);
        $this->assertNotEmpty($newcm);
        $newcontext = \context_module::instance($newcm->id);

        $newhotspots = array_values($DB->get_records('gear_hotspots', ['gearid' => $newcm->instance]));
        $this->assertCount(1, $newhotspots);
        $newhotspot = $newhotspots[0];

        $restoredfiles = $fs->get_area_files($newcontext->id, 'mod_gear', 'hotspot_media', $newhotspot->id, 'id', false);
        $this->assertCount(1, $restoredfiles);
        $restoredfile = reset($restoredfiles);
        $this->assertSame('narration.mp3', $restoredfile->get_filename());

        $cfg = json_decode($newhotspot->config, true);
        $this->assertNotEmpty($cfg['audioUrl']);
        $this->assertStringContainsString('hotspot_media', $cfg['audioUrl']);
    }

    /**
     * Test duplicating a GEAR activity keeps the quiz attempt limit, the animation sync fields and the scene config.
     */
    public function test_duplicate_activity_keeps_attempt_limit_animation_sync_and_scene_config(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();

        $course = $this->getDataGenerator()->create_course();
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');

        $sceneconfig = ['explode' => ['factor' => 1.5], 'tour' => [['title' => 'Step one', 'hotspot' => 0]], 'lights' => 'studio'];
        $gear = $generator->create_instance([
            'course' => $course->id,
            'name' => 'Config GEAR',
        ]);
        // The scene config is built from the form fields on create, so store the one under test directly.
        $DB->set_field('gear', 'scene_config', json_encode($sceneconfig), ['id' => $gear->id]);
        $model = $generator->create_model(['gearid' => $gear->id, 'name' => 'gearbox.glb']);
        $quiz = $generator->create_hotspot([
            'gearid' => $gear->id,
            'modelid' => $model->id,
            'type' => 'quiz',
            'title' => 'Limited Quiz',
            'config' => json_encode([
                'options' => ['A', 'B'],
                'correctAnswer' => 0,
                'points' => 5,
                'maxAttempts' => 3,
                'animClip' => 'Spin',
                'animTime' => 1.25,
            ]),
        ]);

        $sceneconfig['tour'][0]['hotspot'] = (int) $quiz->id;
        $DB->set_field('gear', 'scene_config', json_encode($sceneconfig), ['id' => $gear->id]);

        $cm = get_coursemodule_from_id('gear', $gear->cmid, 0, false, MUST_EXIST);
        $newcm = $this->duplicate_cm($course, $cm);
        $this->assertNotEmpty($newcm);

        $newgear = $DB->get_record('gear', ['id' => $newcm->instance], '*', MUST_EXIST);
        $newhotspots = array_values($DB->get_records('gear_hotspots', ['gearid' => $newcm->instance]));
        $this->assertCount(1, $newhotspots);
        // The tour step opens the restored hotspot, not the one of the original activity.
        $sceneconfig['tour'][0]['hotspot'] = (int) $newhotspots[0]->id;
        $this->assertEquals($sceneconfig, json_decode($newgear->scene_config, true));
        $cfg = json_decode($newhotspots[0]->config, true);
        $this->assertSame(3, $cfg['maxAttempts']);
        $this->assertSame('Spin', $cfg['animClip']);
        $this->assertEquals(1.25, $cfg['animTime']);
    }

    /**
     * A course backup with user data carries the student submissions, their grade and the model file.
     */
    public function test_course_restore_with_users_keeps_submissions(): void {
        global $CFG, $DB, $USER;
        require_once($CFG->dirroot . '/backup/util/includes/backup_includes.php');
        require_once($CFG->dirroot . '/backup/util/includes/restore_includes.php');
        $this->resetAfterTest();
        $this->setAdminUser();
        $CFG->backup_file_logger_level = \backup::LOG_NONE;

        $course = $this->getDataGenerator()->create_course();
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $gear = $generator->create_instance(['course' => $course->id, 'submissionmode' => 1, 'peerreviews' => 2]);
        $context = \context_module::instance($gear->cmid);
        $submission = \mod_gear\local\submission::get_or_create((int) $gear->id, (int) $student->id);
        $reviewer = $this->getDataGenerator()->create_and_enrol($course, 'student');
        get_file_storage()->create_file_from_string([
            'contextid' => $context->id, 'component' => 'mod_gear', 'filearea' => 'submission',
            'itemid' => $submission->id, 'filepath' => '/', 'filename' => 'model.glb',
        ], 'glTF');
        $DB->update_record('gear_submissions', (object) [
            'id' => $submission->id, 'filename' => 'model.glb', 'title' => 'Ana', 'grade' => 70, 'status' => 1,
            'points' => json_encode([['title' => 'P', 'text' => 't', 'position' => [1, 2, 3]]]),
        ]);
        $DB->insert_record('gear_peerreviews', (object) [
            'gearid' => $gear->id, 'submissionid' => $submission->id, 'reviewerid' => $reviewer->id,
            'rating' => 4, 'comment' => 'Good', 'status' => 1, 'timecreated' => time(), 'timemodified' => time(),
        ]);

        $bc = new \backup_controller(
            \backup::TYPE_1COURSE,
            $course->id,
            \backup::FORMAT_MOODLE,
            \backup::INTERACTIVE_NO,
            \backup::MODE_GENERAL,
            $USER->id
        );
        $bc->get_plan()->get_setting('users')->set_value(true);
        $backupid = $bc->get_backupid();
        $bc->execute_plan();
        $results = $bc->get_results();
        $file = $results['backup_destination'];
        $bc->destroy();
        $packer = get_file_packer('application/vnd.moodle.backup');
        $file->extract_to_pathname($packer, $CFG->tempdir . '/backup/' . $backupid . '/');

        $newcourse = $this->getDataGenerator()->create_course();
        $rc = new \restore_controller(
            $backupid,
            $newcourse->id,
            \backup::INTERACTIVE_NO,
            \backup::MODE_GENERAL,
            $USER->id,
            \backup::TARGET_NEW_COURSE
        );
        $rc->get_plan()->get_setting('users')->set_value(true);
        $rc->execute_precheck();
        $rc->execute_plan();
        $rc->destroy();

        $newgear = $DB->get_record('gear', ['course' => $newcourse->id], '*', MUST_EXIST);
        $this->assertEquals(1, $newgear->submissionmode);
        $restored = $DB->get_record('gear_submissions', ['gearid' => $newgear->id], '*', MUST_EXIST);
        $this->assertEquals($student->id, $restored->userid);
        $this->assertEquals(70, $restored->grade);
        $this->assertEquals(2, $newgear->peerreviews);
        $review = $DB->get_record('gear_peerreviews', ['gearid' => $newgear->id], '*', MUST_EXIST);
        $this->assertEquals($restored->id, $review->submissionid);
        $this->assertEquals($reviewer->id, $review->reviewerid);
        $this->assertSame('Good', $review->comment);
        $newcontext = \context_module::instance(get_coursemodule_from_instance('gear', $newgear->id)->id);
        $fs = get_file_storage();
        $this->assertTrue($fs->file_exists($newcontext->id, 'mod_gear', 'submission', $restored->id, '/', 'model.glb'));
    }

    /**
     * Test that a guided tour step still opens its own hotspot after the activity is duplicated.
     */
    public function test_duplicate_activity_remaps_tour_hotspots(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();

        $course = $this->getDataGenerator()->create_course();
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $gear = $generator->create_instance(['course' => $course->id, 'name' => 'Tour GEAR']);
        $model = $generator->create_model(['gearid' => $gear->id, 'name' => 'gearbox.glb']);
        // A spare hotspot first, so that the old and the new ids of the tour hotspot differ.
        $generator->create_hotspot(['gearid' => $gear->id, 'modelid' => $model->id, 'type' => 'info', 'title' => 'First']);
        $second = $generator->create_hotspot([
            'gearid' => $gear->id,
            'modelid' => $model->id,
            'type' => 'info',
            'title' => 'Second',
        ]);
        $sceneconfig = ['tour' => [
            ['title' => 'Overview', 'hotspot' => 0],
            ['title' => 'Second part', 'hotspot' => (int) $second->id],
        ]];
        $DB->set_field('gear', 'scene_config', json_encode($sceneconfig), ['id' => $gear->id]);

        $cm = get_coursemodule_from_id('gear', $gear->cmid, 0, false, MUST_EXIST);
        $newcm = $this->duplicate_cm($course, $cm);
        $this->assertNotEmpty($newcm);

        $newsecond = $DB->get_record('gear_hotspots', ['gearid' => $newcm->instance, 'title' => 'Second'], '*', MUST_EXIST);
        $this->assertNotEquals($second->id, $newsecond->id);
        $newconfig = json_decode($DB->get_field('gear', 'scene_config', ['id' => $newcm->instance]), true);
        $this->assertSame(0, $newconfig['tour'][0]['hotspot']);
        $this->assertSame((int) $newsecond->id, $newconfig['tour'][1]['hotspot']);
    }
}

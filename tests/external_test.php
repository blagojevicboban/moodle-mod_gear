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

use mod_gear\external\delete_hotspot;
use mod_gear\external\export_scene;
use mod_gear\external\get_bank_categories;
use mod_gear\external\get_bank_questions;
use mod_gear\external\get_hotspots;
use mod_gear\external\get_leaderboard;
use mod_gear\external\get_heatmap_data;
use mod_gear\external\get_scene_data;
use mod_gear\external\import_scene;
use mod_gear\external\save_hotspot;
use mod_gear\external\save_model_transform;
use mod_gear\external\save_scene_config;
use mod_gear\external\submit_quiz;
use mod_gear\external\sync_session;
use mod_gear\external\track_event;

/**
 * Unit tests for mod_gear external web services.
 *
 * @package    mod_gear
 * @category   test
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \mod_gear\external\save_hotspot
 * @covers     \mod_gear\external\delete_hotspot
 * @covers     \mod_gear\external\export_scene
 * @covers     \mod_gear\external\import_scene
 * @covers     \mod_gear\external\get_hotspots
 * @covers     \mod_gear\external\get_bank_categories
 * @covers     \mod_gear\external\get_bank_questions
 * @covers     \mod_gear\external\get_heatmap_data
 * @covers     \mod_gear\external\get_scene_data
 * @covers     \mod_gear\external\track_event
 * @covers     \mod_gear\external\submit_quiz
 * @covers     \mod_gear\external\get_leaderboard
 * @covers     \mod_gear\external\sync_session
 */
final class external_test extends \advanced_testcase {
    /**
     * Test hotspot CRUD, XSS sanitization, answer filtering, and IDOR protection.
     */
    public function test_hotspot_crud_and_idor(): void {
        global $DB;
        $this->resetAfterTest();

        $c1 = $this->getDataGenerator()->create_course();
        $c2 = $this->getDataGenerator()->create_course();
        $teacher1 = $this->getDataGenerator()->create_and_enrol($c1, 'editingteacher');
        $teacher2 = $this->getDataGenerator()->create_and_enrol($c2, 'editingteacher');
        $student = $this->getDataGenerator()->create_and_enrol($c1, 'student');

        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $g1 = $generator->create_instance(['course' => $c1->id]);
        $g2 = $generator->create_instance(['course' => $c2->id]);

        // Teacher 1 creates a quiz hotspot with script/onerror payload.
        $this->setUser($teacher1);
        $res = save_hotspot::execute(
            0,
            $g1->id,
            0,
            'quiz',
            'Quiz 1',
            '<p>ok</p><img src=x onerror=alert(1)><script>alert(2)</script>',
            '{"x":0,"y":0,"z":0}',
            'info',
            '{"options":["a","b"],"correctAnswer":1,"points":10}'
        );
        $hid = $res['id'];
        $stored = $DB->get_field('gear_hotspots', 'content', ['id' => $hid]);
        $this->assertStringNotContainsStringIgnoringCase('script', $stored);
        $this->assertStringNotContainsStringIgnoringCase('onerror', $stored);

        // Teacher sees correctAnswer.
        $teacherspots = get_hotspots::execute($g1->id)['hotspots'];
        $this->assertStringContainsString('correctAnswer', $teacherspots[0]['config']);

        // Student does not receive correctAnswer in get_hotspots or get_scene_data.
        $this->setUser($student);
        $studentspots = get_hotspots::execute($g1->id)['hotspots'];
        $this->assertStringNotContainsString('correctAnswer', $studentspots[0]['config']);
        $scenedata = get_scene_data::execute($g1->id);
        $this->assertStringNotContainsString('correctAnswer', $scenedata['hotspots'][0]['config']);

        // Student cannot save or delete hotspots.
        try {
            save_hotspot::execute(0, $g1->id, 0, 'info', 'x', '', '{"x":0,"y":0,"z":0}', 'info');
            $this->fail('Expected capability exception for student');
        } catch (\required_capability_exception $e) {
            $this->assertNotEmpty($e->getMessage());
        }

        // Teacher 2 creates a hotspot in course 2, then Teacher 1 tries IDOR update via course 1 gearid.
        $this->setUser($teacher2);
        $res2 = save_hotspot::execute(0, $g2->id, 0, 'info', 'Foreign', '', '{"x":0,"y":0,"z":0}', 'info');

        $this->setUser($teacher1);
        try {
            save_hotspot::execute($res2['id'], $g1->id, 0, 'info', 'Hacked', '', '{"x":0,"y":0,"z":0}', 'info');
            $this->fail('Expected dml_missing_record_exception for cross-activity hotspot IDOR');
        } catch (\dml_missing_record_exception $e) {
            $this->assertNotEmpty($e->getMessage());
        }

        // Invalid type and invalid JSON are rejected.
        try {
            save_hotspot::execute(0, $g1->id, 0, 'invalid_type', 'x', '', '{"x":0,"y":0,"z":0}', 'info');
            $this->fail('Expected invalid_parameter_exception for invalid type');
        } catch (\invalid_parameter_exception $e) {
            $this->assertNotEmpty($e->getMessage());
        }

        // Delete hotspot works for owner teacher.
        $del = delete_hotspot::execute($hid);
        $this->assertTrue($del['success']);
        $this->assertFalse($DB->record_exists('gear_hotspots', ['id' => $hid]));
    }

    /**
     * Test track_event action whitelist, submit_quiz scoring, leaderboard, and session sync.
     */
    public function test_tracking_quiz_leaderboard_and_sync(): void {
        global $DB;
        $this->resetAfterTest();

        $course = $this->getDataGenerator()->create_course();
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        $student1 = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $student2 = $this->getDataGenerator()->create_and_enrol($course, 'student');

        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $gear = $generator->create_instance(['course' => $course->id, 'grade' => 100]);
        $model = $generator->create_model(['gearid' => $gear->id]);
        $quiz = $generator->create_hotspot([
            'gearid' => $gear->id,
            'type' => 'quiz',
            'config' => json_encode(['options' => ['wrong', 'right'], 'correctAnswer' => 1, 'points' => 20]),
        ]);

        // Teacher updates scene config and model transform.
        $this->setUser($teacher);
        $this->assertTrue(save_scene_config::execute($gear->id, '{"position":[1,2,3]}')['success']);

        // Animation defaults, variant and guided tour are stored next to the camera and cleaned.
        $tour = json_encode([
            ['title' => 'One', 'text' => 'Text', 'position' => [1, 2, 3], 'target' => [0, 0, 0],
                'hotspot' => $quiz->id, 'clip' => 'Spin', 'variant' => 'Copper'],
            ['title' => 'Bad view', 'text' => 'x', 'position' => [1, 2], 'target' => [0, 0, 0]],
            ['title' => str_repeat('a', 300), 'text' => '<b>x</b>', 'position' => [0, 0, 1], 'target' => [0, 0, 0], 'evil' => 1,
                'hotspot' => 999999],
        ]);
        $animation = '{"clip":"Spin","autoplay":true,"speed":99}';
        $this->assertTrue(save_scene_config::execute($gear->id, '', $animation, 'Copper', $tour)['success']);
        $config = json_decode($DB->get_field('gear', 'scene_config', ['id' => $gear->id]), true);
        $this->assertSame([1, 2, 3], $config['camera']['position']);
        $this->assertEquals(['clip' => 'Spin', 'autoplay' => true, 'speed' => 3], $config['animation']);
        $this->assertSame('Copper', $config['variant']);
        $this->assertCount(2, $config['tour']);
        $this->assertSame(120, \core_text::strlen($config['tour'][1]['title']));
        $this->assertSame('x', $config['tour'][1]['text']);
        $this->assertArrayNotHasKey('evil', $config['tour'][1]);
        $this->assertSame([(int) $quiz->id, 'Spin', 'Copper'], [
            $config['tour'][0]['hotspot'], $config['tour'][0]['clip'], $config['tour'][0]['variant'],
        ]);
        $this->assertSame(0, $config['tour'][1]['hotspot']);

        // A student cannot change them.
        $this->setUser($student1);
        try {
            save_scene_config::execute($gear->id, '', '', null, '[]');
            $this->fail('Expected required_capability_exception');
        } catch (\required_capability_exception $e) {
            $this->assertNotEmpty($e->getMessage());
        }
        $this->setUser($teacher);
        $this->assertTrue(save_model_transform::execute($model->id, '{"x":1,"y":2,"z":3}', null, 2.0)['success']);

        // Student 1 cannot forge quiz_submit via track_event.
        $this->setUser($student1);
        try {
            track_event::execute($gear->id, 'quiz_submit', '{"score":9999,"hotspotid":' . $quiz->id . '}');
            $this->fail('Expected invalid_parameter_exception for forged quiz_submit');
        } catch (\invalid_parameter_exception $e) {
            $this->assertNotEmpty($e->getMessage());
        }

        // Allowed tracking action succeeds.
        $this->assertTrue(track_event::execute($gear->id, 'hotspot_click', '{"hotspotId":' . $quiz->id . '}')['success']);

        // Submit wrong then right quiz answer.
        $wrong = submit_quiz::execute($gear->id, $quiz->id, '0');
        $this->assertFalse($wrong['correct']);
        $this->assertSame(0, $wrong['score']);

        $right = submit_quiz::execute($gear->id, $quiz->id, '1');
        $this->assertTrue($right['correct']);
        $this->assertSame(20, $right['score']);

        // Leaderboard returns student 1 with 20 points.
        $board = get_leaderboard::execute($gear->id, 10);
        $this->assertCount(1, $board);
        $this->assertSame((int) $student1->id, $board[0]['userid']);
        $this->assertSame(20, $board[0]['score']);

        // Collaborative mode is off by default.
        try {
            sync_session::execute($gear->id, '{"x":1,"y":0,"z":0}', '{"x":0,"y":0,"z":0}', 'peera');
            $this->fail('sync_session must be refused while collaborative mode is disabled');
        } catch (\moodle_exception $e) {
            $this->assertSame('collabdisabled', $e->errorcode);
        }

        // Collaborative sync between student 1 and student 2.
        set_config('collab_enabled', 1, 'mod_gear');
        sync_session::execute($gear->id, '{"x":1,"y":0,"z":0}', '{"x":0,"y":0,"z":0}', 'peera');
        $this->setUser($student2);
        $others = sync_session::execute($gear->id, '{"x":2,"y":0,"z":0}', '{"x":0,"y":0,"z":0}', 'peerb');
        $this->assertCount(1, $others);
        $this->assertSame((int) $student1->id, $others[0]['userid']);
        $this->assertSame('peera', $others[0]['peerid']);
    }

    /**
     * A hotspot that requires a quiz is not sent to students (and cannot be answered) until the quiz has been solved.
     */
    public function test_locked_hotspot_is_hidden_until_quiz_is_solved(): void {
        $this->resetAfterTest();

        $course = $this->getDataGenerator()->create_course();
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $gear = $this->getDataGenerator()->create_module('gear', ['course' => $course->id]);

        $this->setUser($teacher);
        $origin = '{"x":0,"y":0,"z":0}';
        $quizconfig = '{"options":["a","b"],"correctAnswer":1,"points":10}';
        $quiz = save_hotspot::execute(0, $gear->id, 0, 'quiz', 'Quiz', '', $origin, 'info', $quizconfig);
        $lockedconfig = '{"requires_id":"' . $quiz['id'] . '"}';
        save_hotspot::execute(0, $gear->id, 0, 'info', 'Secret', '<p>secret</p>', $origin, 'info', $lockedconfig);
        $this->assertCount(2, get_hotspots::execute($gear->id)['hotspots']);

        $this->setUser($student);
        $titles = array_column(get_hotspots::execute($gear->id)['hotspots'], 'title');
        $this->assertSame(['Quiz'], $titles);
        $this->assertCount(1, get_scene_data::execute($gear->id)['hotspots']);

        submit_quiz::execute($gear->id, $quiz['id'], '0');
        $this->assertCount(1, get_hotspots::execute($gear->id)['hotspots']);

        submit_quiz::execute($gear->id, $quiz['id'], '1');
        $this->assertSame(['Quiz', 'Secret'], array_column(get_hotspots::execute($gear->id)['hotspots'], 'title'));
        $this->assertCount(2, get_scene_data::execute($gear->id)['hotspots']);
    }

    /**
     * Test that only single answer questions with one correct answer are offered from the question bank.
     */
    public function test_get_bank_questions(): void {
        $this->resetAfterTest();

        $course = $this->getDataGenerator()->create_course();
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $gear = $generator->create_instance(['course' => $course->id]);

        /** @var \core_question_generator $questiongenerator */
        $questiongenerator = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $questiongenerator->create_question_category(['contextid' => \context_course::instance($course->id)->id]);
        $catid = $category->id;
        $single = $questiongenerator->create_question('multichoice', 'one_of_four', ['category' => $catid, 'name' => 'Single']);
        $questiongenerator->create_question('multichoice', 'two_of_four', ['category' => $catid, 'name' => 'Multi']);
        $questiongenerator->create_question('shortanswer', null, ['category' => $catid, 'name' => 'Short']);

        $this->setUser($teacher);
        $questions = get_bank_questions::execute($gear->id);
        // Sorted by name: Multi, Short, Single.
        $this->assertSame(['Multi', 'Short', 'Single'], array_column($questions, 'name'));
        [$multi, $short, $one] = $questions;
        $this->assertSame((int) $single->id, $one['id']);
        $this->assertSame(['single', 0, [0]], [$one['quiztype'], $one['correct'], $one['corrects']]);
        $this->assertCount(4, $one['options']);
        // Multiple answers: the options with a positive grade (One and Three) are the correct ones.
        $this->assertSame(['multi', [0, 2]], [$multi['quiztype'], $multi['corrects']]);
        // Short answer: only the fully correct answer is accepted.
        $this->assertSame(['text', ['frog'], false], [$short['quiztype'], $short['accepted'], $short['casesensitive']]);

        $this->setUser($student);
        $this->expectException(\required_capability_exception::class);
        get_bank_questions::execute($gear->id);
    }

    /**
     * Test export_scene and import_scene external functions.
     */
    public function test_export_and_import_scene(): void {
        global $DB;
        $this->resetAfterTest();

        $course = $this->getDataGenerator()->create_course();
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $gear1 = $generator->create_instance(['course' => $course->id, 'name' => 'Source Scene']);
        $gear2 = $generator->create_instance(['course' => $course->id, 'name' => 'Target Scene']);

        // Add 2 hotspots to gear1.
        $this->setUser($teacher);
        $h1 = save_hotspot::execute(
            0,
            $gear1->id,
            0,
            'quiz',
            'Quiz Hotspot',
            '<p>Quiz question</p>',
            '{"x":1,"y":2,"z":3}',
            'question',
            '{"quizType":"single","options":["A","B"],"correctAnswer":0}'
        );
        $h2 = save_hotspot::execute(
            0,
            $gear1->id,
            0,
            'info',
            'Dependent Info',
            '<p>Info content</p>',
            '{"x":4,"y":5,"z":6}',
            'info',
            '{"requires_id":"' . $h1['id'] . '"}'
        );

        // Student cannot export.
        $this->setUser($student);
        try {
            export_scene::execute($gear1->id);
            $this->fail('Student should not be able to export scene');
        } catch (\required_capability_exception $e) {
            $this->assertInstanceOf(\required_capability_exception::class, $e);
        }

        // Teacher exports scene.
        $this->setUser($teacher);
        $exported = export_scene::execute($gear1->id);
        $this->assertTrue($exported['success']);
        $this->assertNotEmpty($exported['json']);
        $this->assertStringContainsString('Source Scene', $exported['filename']);

        $decoded = json_decode($exported['json'], true);
        $this->assertSame('1.0', $decoded['gear_export_version']);
        $this->assertCount(2, $decoded['hotspots']);

        // Student cannot import.
        $this->setUser($student);
        try {
            import_scene::execute($gear2->id, $exported['json'], 'replace');
            $this->fail('Student should not be able to import scene');
        } catch (\required_capability_exception $e) {
            $this->assertInstanceOf(\required_capability_exception::class, $e);
        }

        // Teacher imports scene into gear2.
        $this->setUser($teacher);
        $imported = import_scene::execute($gear2->id, $exported['json'], 'replace');
        $this->assertTrue($imported['success']);
        $this->assertSame(2, $imported['count']);

        // Check gear2 hotspots and resolve of requires_id.
        $gear2hotspots = $DB->get_records('gear_hotspots', ['gearid' => $gear2->id], 'sortorder ASC, id ASC');
        $this->assertCount(2, $gear2hotspots);

        $hotspotslist = array_values($gear2hotspots);
        $this->assertSame('Quiz Hotspot', $hotspotslist[0]->title);
        $this->assertSame('Dependent Info', $hotspotslist[1]->title);

        $h2cfg = json_decode($hotspotslist[1]->config, true);
        $this->assertSame((string) $hotspotslist[0]->id, $h2cfg['requires_id']);
    }

    /**
     * Test saving hotspot with media file from draft area and deleting hotspot.
     */
    public function test_save_hotspot_with_media_draft(): void {
        global $USER;
        $this->resetAfterTest();

        $course = $this->getDataGenerator()->create_course();
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $gear = $generator->create_instance(['course' => $course->id]);
        $cm = get_coursemodule_from_instance('gear', $gear->id);
        $context = \context_module::instance($cm->id);

        $this->setUser($teacher);

        // Put a fake audio file into draft area.
        $fs = get_file_storage();
        $usercontext = \context_user::instance($USER->id);
        $draftitemid = file_get_unused_draft_itemid();
        $filerecord = [
            'contextid' => $usercontext->id,
            'component' => 'user',
            'filearea' => 'draft',
            'itemid' => $draftitemid,
            'filepath' => '/',
            'filename' => 'narration.mp3',
            'userid' => $USER->id,
        ];
        $fs->create_file_from_string($filerecord, 'fake audio content');

        // Save hotspot with draftitemid.
        $res = save_hotspot::execute(
            0,
            $gear->id,
            0,
            'audio',
            'Audio Point',
            '<p>Listen here</p>',
            '{"x":0,"y":0,"z":0}',
            'info',
            '',
            $draftitemid
        );
        $this->assertTrue($res['success']);
        $hotspotid = $res['id'];

        // Verify file was moved to hotspot_media area.
        $files = $fs->get_area_files($context->id, 'mod_gear', 'hotspot_media', $hotspotid, 'id', false);
        $this->assertCount(1, $files);
        $file = reset($files);
        $this->assertSame('narration.mp3', $file->get_filename());

        // Delete hotspot and verify file is cleaned up.
        delete_hotspot::execute($hotspotid);
        $filesafter = $fs->get_area_files($context->id, 'mod_gear', 'hotspot_media', $hotspotid, 'id', false);
        $this->assertCount(0, $filesafter);
    }

    /**
     * Test per-hotspot question bank category rotation and server-side grading.
     */
    public function test_bank_category_rotation(): void {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/mod/gear/lib.php');

        $this->resetAfterTest();

        $course = $this->getDataGenerator()->create_course();
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $gear = $generator->create_instance(['course' => $course->id]);

        /** @var \core_question_generator $questiongenerator */
        $questiongenerator = $this->getDataGenerator()->get_plugin_generator('core_question');
        $category = $questiongenerator->create_question_category([
            'contextid' => \context_course::instance($course->id)->id,
            'name' => 'Rotating Pool',
        ]);
        $catid = (int) $category->id;
        $questiongenerator->create_question('multichoice', 'one_of_four', ['category' => $catid, 'name' => 'Q1']);
        $questiongenerator->create_question('shortanswer', null, ['category' => $catid, 'name' => 'Q2']);
        $questiongenerator->create_question('truefalse', null, ['category' => $catid, 'name' => 'Q3']);

        $this->setUser($teacher);
        $categories = get_bank_categories::execute($gear->id);
        $this->assertCount(1, $categories);
        $this->assertSame($catid, $categories[0]['id']);
        $this->assertSame(3, $categories[0]['questioncount']);

        $saved = save_hotspot::execute(
            0,
            $gear->id,
            0,
            'quiz',
            'Rotating Hotspot',
            '<p>Placeholder</p>',
            '{"x":1,"y":2,"z":3}',
            'quiz',
            json_encode(['bankCategoryId' => $catid, 'points' => 15])
        );
        $hotspotid = $saved['id'];

        $this->setUser($student);
        $first = get_hotspots::execute($gear->id)['hotspots'];
        $second = get_hotspots::execute($gear->id)['hotspots'];
        $this->assertCount(1, $first);
        $this->assertSame($first[0]['content'], $second[0]['content']);
        $this->assertSame($first[0]['config'], $second[0]['config']);

        $studentcfg = json_decode($first[0]['config'], true);
        $this->assertArrayNotHasKey('correctAnswer', $studentcfg);
        $this->assertArrayNotHasKey('correctAnswers', $studentcfg);
        $this->assertArrayNotHasKey('acceptedAnswers', $studentcfg);

        // Determine the expected answer server-side and verify submit_quiz grades against it.
        $hotspotrecord = $DB->get_record('gear_hotspots', ['id' => $hotspotid], '*', MUST_EXIST);
        $resolved = gear_resolve_hotspot_quiz($hotspotrecord, (int) $student->id, false, (int) $course->id);
        $resolvedcfg = json_decode($resolved['config'], true);
        if (($resolvedcfg['quizType'] ?? 'single') === 'text') {
            $rightanswer = $resolvedcfg['acceptedAnswers'][0];
        } else if (($resolvedcfg['quizType'] ?? 'single') === 'multi') {
            $rightanswer = implode(',', $resolvedcfg['correctAnswers']);
        } else {
            $rightanswer = (string) $resolvedcfg['correctAnswer'];
        }

        $submission = submit_quiz::execute($gear->id, $hotspotid, $rightanswer);
        $this->assertTrue($submission['correct']);
        $this->assertSame(15, $submission['score']);

        $this->expectException(\required_capability_exception::class);
        get_bank_categories::execute($gear->id);
    }

    /**
     * Test 3D Pin-Drop quiz evaluation, answer stripping, and heatmap analytics.
     */
    public function test_pin_quiz_and_heatmap_data(): void {
        $this->resetAfterTest();

        $course = $this->getDataGenerator()->create_course();
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $gear = $this->getDataGenerator()->create_module('gear', ['course' => $course->id]);

        $this->setUser($teacher);
        $pos = '{"x":1,"y":2,"z":3}';
        $pincfg = json_encode([
            'quizType' => 'pin',
            'targetPoint' => ['x' => 1.0, 'y' => 2.0, 'z' => 3.0],
            'pinRadius' => 0.5,
            'points' => 25,
        ]);
        $pin = save_hotspot::execute(0, $gear->id, 0, 'quiz', 'Find Valve', 'Click the valve', $pos, 'quiz', $pincfg);

        // Student does not receive targetPoint or pinRadius.
        $this->setUser($student);
        $list = get_hotspots::execute($gear->id)['hotspots'];
        $this->assertCount(1, $list);
        $decoded = json_decode($list[0]['config'], true);
        $this->assertArrayNotHasKey('targetPoint', $decoded);
        $this->assertArrayNotHasKey('pinRadius', $decoded);

        // Track a view, submit an out-of-radius miss, then an in-radius hit.
        track_event::execute($gear->id, 'hotspot_click', json_encode(['hotspotId' => $pin['id']]));
        $miss = submit_quiz::execute($gear->id, $pin['id'], '{"x":5,"y":2,"z":3}');
        $this->assertFalse($miss['correct']);
        $this->assertSame(0, $miss['score']);

        $hit = submit_quiz::execute($gear->id, $pin['id'], '{"x":1.2,"y":2.1,"z":3.0}');
        $this->assertTrue($hit['correct']);
        $this->assertSame(25, $hit['score']);

        // Teacher queries heatmap data: 1 view, 2 attempts, 1 correct, 50% error rate.
        $this->setUser($teacher);
        $heatmap = get_heatmap_data::execute($gear->id);
        $this->assertCount(1, $heatmap['hotspots']);
        $row = $heatmap['hotspots'][0];
        $this->assertSame(1, $row['views']);
        $this->assertSame(2, $row['attempts']);
        $this->assertSame(1, $row['correct']);
        $this->assertSame(50, $row['errorrate']);

        // Student cannot access heatmap data.
        $this->setUser($student);
        $this->expectException(\required_capability_exception::class);
        get_heatmap_data::execute($gear->id);
    }

    /**
     * Test the built-in 3D Model Library catalog and loading into an empty activity.
     */
    public function test_model_library_catalog_and_load(): void {
        global $CFG, $DB;
        $this->resetAfterTest();

        $catalog = gear_get_model_library();
        $this->assertCount(8, $catalog);
        foreach ($catalog as $entry) {
            $path = $CFG->dirroot . '/mod/gear/assets/library/' . $entry['filename'];
            $this->assertFileExists($path);
            $this->assertSame('glTF', substr(file_get_contents($path, false, null, 0, 4), 0, 4));
        }

        $course = $this->getDataGenerator()->create_course();
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        $gear = $this->getDataGenerator()->create_module('gear', ['course' => $course->id]);
        $cm = get_coursemodule_from_instance('gear', $gear->id, $course->id, false, MUST_EXIST);
        $context = \context_module::instance($cm->id);

        $this->setUser($teacher);
        $this->assertFalse(gear_load_library_model($gear, $context, 'nonexistent'));
        $this->assertTrue(gear_load_library_model($gear, $context, 'gearbox'));

        $this->assertCount(1, gear_get_models($gear->id, $context->id));
        $this->assertCount(3, $DB->get_records('gear_hotspots', ['gearid' => $gear->id]));

        // Loading a second time into a non-empty activity is a no-op.
        $this->assertFalse(gear_load_library_model($gear, $context, 'plantcell'));
    }

    /**
     * Test Sequence Mesh and 3D Assembly quiz evaluation and answer stripping.
     */
    public function test_sequence_and_assembly_quiz(): void {
        $this->resetAfterTest();

        $course = $this->getDataGenerator()->create_course();
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $gear = $this->getDataGenerator()->create_module('gear', ['course' => $course->id]);

        $this->setUser($teacher);
        $pos = '{"x":0,"y":0,"z":0}';
        $seqcfg = json_encode([
            'quizType' => 'assembly',
            'targetSequence' => ['Housing_Base', 'Input_Shaft', 'Drive_Gear'],
            'points' => 30,
        ]);
        $hs = save_hotspot::execute(0, $gear->id, 0, 'quiz', 'Assemble Gearbox', 'Snap parts in order', $pos, 'quiz', $seqcfg);

        // Student does not receive targetSequence.
        $this->setUser($student);
        $list = get_hotspots::execute($gear->id)['hotspots'];
        $this->assertCount(1, $list);
        $decoded = json_decode($list[0]['config'], true);
        $this->assertArrayNotHasKey('targetSequence', $decoded);

        // Wrong order fails.
        $wrong = submit_quiz::execute($gear->id, $hs['id'], 'Drive_Gear, Input_Shaft, Housing_Base');
        $this->assertFalse($wrong['correct']);
        $this->assertSame(0, $wrong['score']);

        // Exact order (case-insensitive) passes.
        $right = submit_quiz::execute($gear->id, $hs['id'], 'housing_base, Input_Shaft, Drive_Gear');
        $this->assertTrue($right['correct']);
        $this->assertSame(30, $right['score']);
    }

    /**
     * Test Click-the-Part mesh quiz evaluation, answer stripping, and v3/v4 scene_config persistence.
     */
    public function test_mesh_quiz_and_v3_scene_config(): void {
        global $DB;
        $this->resetAfterTest();

        $course = $this->getDataGenerator()->create_course();
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $gear = $this->getDataGenerator()->create_module('gear', ['course' => $course->id]);

        $this->setUser($teacher);
        $pos = '{"x":0,"y":0,"z":0}';
        $meshcfg = json_encode([
            'quizType' => 'mesh',
            'targetMesh' => 'Drive_Gear',
            'points' => 20,
        ]);
        $hs = save_hotspot::execute(0, $gear->id, 0, 'quiz', 'Find Drive Gear', 'Click the gear', $pos, 'quiz', $meshcfg);

        $scenecfg = json_encode([
            'position' => [0, 1, 3],
            'target' => [0, 0, 0],
            'explodeFactor' => 45,
            'envPreset' => 'studio',
        ]);
        $saved = save_scene_config::execute($gear->id, $scenecfg);
        $this->assertTrue($saved['success']);

        $this->setUser($student);
        $rawscene = $DB->get_field('gear', 'scene_config', ['id' => $gear->id], MUST_EXIST);
        $decodedscene = json_decode($rawscene, true);
        $this->assertSame(45, $decodedscene['camera']['explodeFactor']);
        $this->assertSame('studio', $decodedscene['camera']['envPreset']);

        $list = get_hotspots::execute($gear->id)['hotspots'];
        $decoded = json_decode($list[0]['config'], true);
        $this->assertArrayNotHasKey('targetMesh', $decoded);

        $wrong = submit_quiz::execute($gear->id, $hs['id'], 'Driven_Gear');
        $this->assertFalse($wrong['correct']);

        $right = submit_quiz::execute($gear->id, $hs['id'], 'drive_gear');
        $this->assertTrue($right['correct']);
        $this->assertSame(20, $right['score']);
    }

    /**
     * Test per-hotspot quiz maxAttempts limit enforcement.
     */
    public function test_quiz_maxattempts_limit(): void {
        global $DB;

        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course();
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $gear = $this->getDataGenerator()->create_module('gear', ['course' => $course->id]);

        $this->setUser($teacher);
        $limited = save_hotspot::execute(
            0,
            $gear->id,
            0,
            'quiz',
            'Limited quiz',
            '<p>Pick B</p>',
            '{"x":0,"y":0,"z":0}',
            'question',
            json_encode([
                'quizType' => 'single',
                'options' => ['A', 'B'],
                'correctAnswer' => 1,
                'points' => 15,
                'maxAttempts' => 2,
            ])
        );
        $unlimited = save_hotspot::execute(
            0,
            $gear->id,
            0,
            'quiz',
            'Unlimited quiz',
            '<p>Pick B</p>',
            '{"x":1,"y":0,"z":0}',
            'question',
            json_encode([
                'quizType' => 'single',
                'options' => ['A', 'B'],
                'correctAnswer' => 1,
                'points' => 10,
            ])
        );

        $this->setUser($student);
        $first = submit_quiz::execute($gear->id, $limited['id'], '0');
        $this->assertFalse($first['correct']);
        $this->assertSame(1, $first['attemptsremaining']);

        $second = submit_quiz::execute($gear->id, $limited['id'], '0');
        $this->assertFalse($second['correct']);
        $this->assertSame(0, $second['attemptsremaining']);

        // Third attempt must be blocked even with the right answer and must not add another tracking record.
        $blocked = submit_quiz::execute($gear->id, $limited['id'], '1');
        $this->assertFalse($blocked['correct']);
        $this->assertSame(0, $blocked['score']);
        $this->assertSame(0, $blocked['attemptsremaining']);
        $this->assertSame(get_string('quiz_maxattempts_reached', 'mod_gear', 2), $blocked['feedback']);
        $this->assertSame(2, gear_count_quiz_attempts((int) $gear->id, (int) $student->id, (int) $limited['id']));

        // Unlimited quiz returns -1 remaining attempts.
        $open = submit_quiz::execute($gear->id, $unlimited['id'], '1');
        $this->assertTrue($open['correct']);
        $this->assertSame(-1, $open['attemptsremaining']);
        $this->assertSame(1, $DB->count_records('gear_tracking', [
            'gearid' => $gear->id,
            'userid' => $student->id,
            'action' => 'quiz_submit',
        ]) - 2);
    }
    /**
     * Tour narration, cross-section and explode state are kept, and narration files that no step uses are removed.
     */
    public function test_tour_narration_and_clipping(): void {
        global $DB;
        $this->resetAfterTest();
        $course = $this->getDataGenerator()->create_course();
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $gear = $generator->create_instance(['course' => $course->id]);
        $context = \context_module::instance(get_coursemodule_from_instance('gear', $gear->id)->id);
        $fs = get_file_storage();
        $names = ['step-0123456789ab.webm', 'step-ba9876543210.webm'];
        foreach ($names as $name) {
            $fs->create_file_from_string([
                'contextid' => $context->id, 'component' => 'mod_gear', 'filearea' => 'tour_audio', 'itemid' => 0,
                'filepath' => '/', 'filename' => $name,
            ], 'x');
        }

        $this->setUser($teacher);
        $step = ['title' => 'A', 'text' => 't', 'position' => [1, 2, 3], 'target' => [0, 0, 0]];
        $tour = json_encode([
            $step + ['audio' => $names[0], 'clipping' => ['enabled' => true, 'axis' => 'q', 'offset' => '0.5', 'inverted' => 1],
                'explodeFactor' => 500],
            $step + ['audio' => 'step-ffffffffffff.webm'],
            $step + ['audio' => '../../evil.php'],
        ]);
        $this->assertTrue(save_scene_config::execute($gear->id, '', '', null, $tour)['success']);
        $config = json_decode($DB->get_field('gear', 'scene_config', ['id' => $gear->id]), true);
        $this->assertSame($names[0], $config['tour'][0]['audio']);
        $this->assertSame(['enabled' => true, 'axis' => 'y', 'offset' => 0.5, 'inverted' => true], $config['tour'][0]['clipping']);
        $this->assertEquals(100, $config['tour'][0]['explodeFactor']);
        $this->assertSame('', $config['tour'][1]['audio']);
        $this->assertSame('', $config['tour'][2]['audio']);
        $this->assertArrayNotHasKey('clipping', $config['tour'][1]);

        // The narration of the second file was never used, so it is gone; the first one stays.
        $this->assertTrue($fs->file_exists($context->id, 'mod_gear', 'tour_audio', 0, '/', $names[0]));
        $this->assertFalse($fs->file_exists($context->id, 'mod_gear', 'tour_audio', 0, '/', $names[1]));

        // Removing the step removes its file.
        $this->assertTrue(save_scene_config::execute($gear->id, '', '', null, json_encode([$step]))['success']);
        $this->assertFalse($fs->file_exists($context->id, 'mod_gear', 'tour_audio', 0, '/', $names[0]));
    }
}

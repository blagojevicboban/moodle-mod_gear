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

namespace mod_gear\local;

use core_privacy\local\request\approved_contextlist;
use mod_gear\external\save_submission_points;
use mod_gear\privacy\provider;

/**
 * Tests for the 3D models that students submit.
 *
 * @package    mod_gear
 * @category   test
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \mod_gear\local\submission
 * @covers     \mod_gear\external\save_submission_points
 */
final class submission_test extends \advanced_testcase {
    /**
     * Create a course with a submission activity and a student whose model file is stored.
     *
     * @return array [gear, student, teacher, context, submission]
     */
    private function setup_activity(): array {
        $course = $this->getDataGenerator()->create_course();
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $teacher = $this->getDataGenerator()->create_and_enrol($course, 'editingteacher');
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $gear = $generator->create_instance(['course' => $course->id, 'grade' => 100, 'submissionmode' => 1]);
        $context = \context_module::instance($gear->cmid);
        $submission = submission::get_or_create((int) $gear->id, (int) $student->id);
        get_file_storage()->create_file_from_string([
            'contextid' => $context->id, 'component' => 'mod_gear', 'filearea' => 'submission',
            'itemid' => $submission->id, 'filepath' => '/', 'filename' => 'model.glb',
        ], 'glTF');
        global $DB;
        $DB->set_field('gear_submissions', 'filename', 'model.glb', ['id' => $submission->id]);
        return [$gear, $student, $teacher, $context, $DB->get_record('gear_submissions', ['id' => $submission->id])];
    }

    /**
     * Points need a position of three numbers and are cut to size.
     */
    public function test_clean_points(): void {
        $this->resetAfterTest();
        $points = submission::clean_points([
            ['title' => str_repeat('a', 300), 'text' => '<b>x</b>', 'position' => [1, '2.123456', 3], 'evil' => 1],
            ['title' => 'No position'],
            ['title' => 'Bad number', 'position' => [1, 'x', 3]],
            ['title' => 'Far', 'position' => [1, 2, 1e9]],
        ]);
        $this->assertCount(1, $points);
        $this->assertSame(100, \core_text::strlen($points[0]['title']));
        $this->assertSame('x', $points[0]['text']);
        $this->assertSame([1.0, 2.1235, 3.0], $points[0]['position']);
        $this->assertArrayNotHasKey('evil', $points[0]);
        $this->assertCount(submission::MAX_POINTS, submission::clean_points(array_fill(0, 50, [
            'title' => 't', 'position' => [0, 0, 0],
        ])));
    }

    /**
     * A student saves the points of the own model; a teacher, a handed in model and a stranger cannot.
     */
    public function test_save_points_rules(): void {
        global $DB;
        $this->resetAfterTest();
        [$gear, $student, $teacher, , $submission] = $this->setup_activity();
        $json = json_encode([['title' => 'Gear', 'text' => 'Turns', 'position' => [0, 1, 2]]]);

        $this->setUser($student);
        $result = save_submission_points::execute($gear->id, $json);
        $this->assertSame(1, $result['count']);
        $this->assertSame('Gear', submission::points($DB->get_record('gear_submissions', ['id' => $submission->id]))[0]['title']);

        // Handed in: locked.
        $DB->set_field('gear_submissions', 'status', submission::STATUS_SUBMITTED, ['id' => $submission->id]);
        try {
            save_submission_points::execute($gear->id, '[]');
            $this->fail('Expected moodle_exception');
        } catch (\moodle_exception $e) {
            $this->assertSame('submissionlocked', $e->errorcode);
        }

        // A teacher has no submit capability.
        $this->setUser($teacher);
        $this->expectException(\required_capability_exception::class);
        save_submission_points::execute($gear->id, $json);
    }

    /**
     * Graded submissions go to the gradebook, ungraded ones do not.
     */
    public function test_grades(): void {
        global $DB;
        $this->resetAfterTest();
        [$gear, $student, , , $submission] = $this->setup_activity();
        $gearrecord = $DB->get_record('gear', ['id' => $gear->id]);
        $this->assertSame([], gear_get_user_grades($gearrecord));

        $DB->update_record('gear_submissions', (object) ['id' => $submission->id, 'grade' => 87.5, 'timegraded' => time()]);
        $grades = gear_get_user_grades($gearrecord);
        $this->assertEquals(87.5, $grades[$student->id]['rawgrade']);
        $this->assertSame([], gear_get_user_grades($gearrecord, $student->id + 1));
    }

    /**
     * The privacy provider finds, exports and deletes the submission with its file.
     */
    public function test_privacy(): void {
        global $DB;
        $this->resetAfterTest();
        [$gear, $student, , $context, $submission] = $this->setup_activity();

        $contextlist = provider::get_contexts_for_userid($student->id);
        $this->assertCount(1, $contextlist);
        $approved = new approved_contextlist($student, 'mod_gear', [$context->id]);
        provider::export_user_data($approved);
        $subcontext = [get_string('pluginname', 'mod_gear'), get_string('submission', 'mod_gear')];
        $this->assertTrue(\core_privacy\local\request\writer::with_context($context)->has_any_data());
        $this->assertNotEmpty(\core_privacy\local\request\writer::with_context($context)->get_data($subcontext));

        provider::delete_data_for_user($approved);
        $this->assertFalse($DB->record_exists('gear_submissions', ['id' => $submission->id]));
        $fs = get_file_storage();
        $this->assertFalse($fs->file_exists($context->id, 'mod_gear', 'submission', $submission->id, '/', 'model.glb'));
    }
    /**
     * The model from the form is stored under the submission; a different model clears the points.
     */
    public function test_save_file_from_draft(): void {
        global $DB, $USER;
        $this->resetAfterTest();
        [$gear, $student, , $context, $submission] = $this->setup_activity();
        $DB->set_field(
            'gear_submissions',
            'points',
            json_encode([['title' => 'Old', 'text' => '', 'position' => [0, 0, 0]]]),
            ['id' => $submission->id]
        );
        $this->setUser($student);

        $draft = file_get_unused_draft_itemid();
        get_file_storage()->create_file_from_string([
            'contextid' => \context_user::instance($USER->id)->id, 'component' => 'user', 'filearea' => 'draft',
            'itemid' => $draft, 'filepath' => '/', 'filename' => 'other.glb',
        ], 'glTF2');
        $submission = $DB->get_record('gear_submissions', ['id' => $submission->id]);
        $this->assertSame('other.glb', submission::save_file($submission, $context, $draft));
        $stored = $DB->get_record('gear_submissions', ['id' => $submission->id]);
        $this->assertSame('other.glb', $stored->filename);
        $this->assertSame([], submission::points($stored));
        $this->assertNotNull(submission::get_file($stored, $context));
        $this->assertStringContainsString(
            '/mod_gear/submission/' . $submission->id . '/other.glb',
            submission::file_url($stored, $context)
        );
    }
}

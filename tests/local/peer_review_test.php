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

/**
 * Tests for the peer review of student 3D submissions.
 *
 * @package    mod_gear
 * @category   test
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \mod_gear\local\peer_review
 */
final class peer_review_test extends \advanced_testcase {
    /**
     * Create an activity with peer review and some students, each with a handed in model.
     *
     * @param int $students How many students
     * @param int $reviews Reviews each student writes
     * @return array [gear, students]
     */
    private function setup_class(int $students, int $reviews): array {
        global $DB;
        $course = $this->getDataGenerator()->create_course();
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $gear = $generator->create_instance(['course' => $course->id, 'submissionmode' => 1, 'peerreviews' => $reviews]);
        $list = [];
        for ($i = 0; $i < $students; $i++) {
            $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
            $submission = submission::get_or_create((int) $gear->id, (int) $student->id);
            $DB->update_record('gear_submissions', (object) [
                'id' => $submission->id, 'title' => 'Model ' . $i, 'filename' => 'm.glb',
                'status' => submission::STATUS_SUBMITTED,
            ]);
            $list[] = $student;
        }
        return [$DB->get_record('gear', ['id' => $gear->id]), $list];
    }

    /**
     * Reviews are handed out evenly, never for the own model, and only to students who handed in.
     */
    public function test_assign_spreads_reviews(): void {
        global $DB;
        $this->resetAfterTest();
        [$gear, $students] = $this->setup_class(4, 2);
        $this->assertTrue(peer_review::enabled($gear));

        foreach ($students as $student) {
            $assigned = peer_review::assign($gear, (int) $student->id);
            $this->assertCount(2, $assigned);
            foreach ($assigned as $review) {
                $owner = $DB->get_field('gear_submissions', 'userid', ['id' => $review->submissionid]);
                $this->assertNotEquals($student->id, $owner);
            }
            // Asking again hands out nothing new.
            $this->assertCount(2, peer_review::assign($gear, (int) $student->id));
        }
        // Four students, two reviews each: eight reviews, and every model is reviewed at least once.
        $counts = $DB->get_fieldset_sql('SELECT COUNT(1) FROM {gear_peerreviews} GROUP BY submissionid');
        $this->assertCount(4, $counts);
        $this->assertEquals(8, array_sum($counts));

        // A student who has not handed in gets nothing.
        $course = $DB->get_field('gear', 'course', ['id' => $gear->id]);
        $late = $this->getDataGenerator()->create_and_enrol(get_course($course), 'student');
        $this->assertSame([], peer_review::assign($gear, (int) $late->id));
    }

    /**
     * A review can be written by its reviewer, is seen by the author once written, and is checked for the file access.
     */
    public function test_write_and_receive(): void {
        global $DB;
        $this->resetAfterTest();
        [$gear, $students] = $this->setup_class(2, 1);
        $reviews = peer_review::assign($gear, (int) $students[0]->id);
        $review = reset($reviews);
        $submission = $DB->get_record('gear_submissions', ['id' => $review->submissionid]);
        $this->assertEquals($students[1]->id, $submission->userid);

        $this->assertSame([], peer_review::get_received((int) $submission->id));
        $this->assertTrue(peer_review::is_reviewer((int) $submission->id, (int) $students[0]->id));
        $this->assertFalse(peer_review::is_reviewer((int) $submission->id, (int) $students[1]->id));
        $this->assertNull(peer_review::get_own($gear, (int) $review->id, (int) $students[1]->id));

        peer_review::save($review, 9, 'Nice model');
        $received = peer_review::get_received((int) $submission->id);
        $this->assertCount(1, $received);
        $this->assertEquals(5, reset($received)->rating, 'The rating is kept between 1 and 5');
        $this->assertSame([1, 1], peer_review::progress($gear, (int) $students[0]->id));
        $this->assertCount(1, peer_review::get_received((int) $submission->id, true));
    }

    /**
     * Peer review is off when the setting is zero or submissions are off.
     */
    public function test_disabled(): void {
        $this->resetAfterTest();
        $this->assertFalse(peer_review::enabled((object) ['submissionmode' => 1, 'peerreviews' => 0]));
        $this->assertFalse(peer_review::enabled((object) ['submissionmode' => 0, 'peerreviews' => 2]));
        $this->assertTrue(peer_review::enabled((object) ['submissionmode' => 1, 'peerreviews' => 2]));
    }

    /**
     * The privacy provider deletes the reviews a user wrote and the reviews about their model.
     */
    public function test_privacy_delete(): void {
        global $DB;
        $this->resetAfterTest();
        [$gear, $students] = $this->setup_class(3, 2);
        foreach ($students as $student) {
            foreach (peer_review::assign($gear, (int) $student->id) as $review) {
                peer_review::save($review, 4, 'ok');
            }
        }
        $this->assertEquals(6, $DB->count_records('gear_peerreviews'));
        $context = \context_module::instance(get_coursemodule_from_instance('gear', $gear->id)->id);
        $list = new \core_privacy\local\request\approved_contextlist(
            \core_user::get_user($students[0]->id),
            'mod_gear',
            [$context->id]
        );
        \mod_gear\privacy\provider::delete_data_for_user($list);
        // Two written by the first student, two about the first student's model.
        $this->assertEquals(2, $DB->count_records('gear_peerreviews'));
        \mod_gear\privacy\provider::delete_data_for_all_users_in_context($context);
        $this->assertEquals(0, $DB->count_records('gear_peerreviews'));
    }
}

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
 * Tests for the quiz item analysis and the time on model.
 *
 * @package    mod_gear
 * @category   test
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \mod_gear\local\question_stats
 * @covers     \mod_gear\local\student_report
 */
final class question_stats_test extends \advanced_testcase {
    /**
     * Attempts, error rate, first try pass rate and attempts per student are computed for each quiz hotspot.
     */
    public function test_for_activity(): void {
        global $DB;
        $this->resetAfterTest();

        $course = $this->getDataGenerator()->create_course();
        $first = $this->getDataGenerator()->create_and_enrol($course, 'student');
        $second = $this->getDataGenerator()->create_and_enrol($course, 'student');
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $gear = $generator->create_instance(['course' => $course->id]);
        $quiz = $generator->create_hotspot(['gearid' => $gear->id, 'type' => 'quiz', 'title' => 'Quiz',
            'config' => json_encode(['options' => ['a', 'b'], 'correctAnswer' => 1])]);
        $untried = $generator->create_hotspot(['gearid' => $gear->id, 'type' => 'quiz', 'title' => 'Untried']);

        $track = function (int $userid, array $data) use ($DB, $gear): void {
            $DB->insert_record('gear_tracking', (object) ['gearid' => $gear->id, 'userid' => $userid,
                'action' => 'quiz_submit', 'data' => json_encode($data), 'timecreated' => time()]);
        };
        // First student solves it at once, the second needs three attempts.
        $track($first->id, ['hotspotid' => $quiz->id, 'correct' => true]);
        $track($second->id, ['hotspotid' => $quiz->id, 'correct' => false]);
        $track($second->id, ['hotspotid' => $quiz->id, 'correct' => false]);
        $track($second->id, ['hotspotid' => $quiz->id, 'correct' => true]);

        $stats = [];
        foreach (question_stats::for_activity((int) $gear->id) as $row) {
            $stats[$row['hotspotid']] = $row;
        }
        $this->assertSame(2, $stats[$quiz->id]['students']);
        $this->assertSame(4, $stats[$quiz->id]['attempts']);
        $this->assertSame(2, $stats[$quiz->id]['correct']);
        $this->assertSame(50, $stats[$quiz->id]['errorrate']);
        $this->assertSame(50, $stats[$quiz->id]['firstpass']);
        $this->assertEquals(2.0, $stats[$quiz->id]['avgattempts']);
        $this->assertSame(-1, $stats[$untried->id]['firstpass']);
        $this->assertSame(0, $stats[$untried->id]['students']);
    }

    /**
     * The seconds of the view_time reports are added up per student.
     */
    public function test_time_on_model(): void {
        global $DB;
        $this->resetAfterTest();

        $course = $this->getDataGenerator()->create_course();
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $gear = $generator->create_instance(['course' => $course->id]);
        foreach ([30, 45] as $seconds) {
            $DB->insert_record('gear_tracking', (object) ['gearid' => $gear->id, 'userid' => $student->id,
                'action' => 'view_time', 'data' => json_encode(['seconds' => $seconds]), 'duration' => $seconds,
                'timecreated' => time()]);
        }

        $report = new student_report($DB->get_record('gear', ['id' => $gear->id]));
        $rows = $report->rows([$student]);
        $this->assertSame(75, $rows[0]['timeonmodel']);
    }

    /**
     * The track_event service stores the seconds of a view_time report as the duration and rejects an empty report.
     *
     * @covers \mod_gear\external\track_event
     */
    public function test_view_time_event(): void {
        global $DB;
        $this->resetAfterTest();

        $course = $this->getDataGenerator()->create_course();
        $student = $this->getDataGenerator()->create_and_enrol($course, 'student');
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $gear = $generator->create_instance(['course' => $course->id]);
        $this->setUser($student);

        \mod_gear\external\track_event::execute((int) $gear->id, 'view_time', json_encode(['seconds' => 9999]));
        $this->assertSame(300, (int) $DB->get_field('gear_tracking', 'duration', ['action' => 'view_time']));

        $this->expectException(\invalid_parameter_exception::class);
        \mod_gear\external\track_event::execute((int) $gear->id, 'view_time', json_encode(['seconds' => 0]));
    }
}

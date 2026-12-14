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
 * Tests for the scene package (zip with scene JSON, models and hotspot media).
 *
 * @package    mod_gear
 * @category   test
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \mod_gear\local\scene_package
 */
final class scene_package_test extends \advanced_testcase {
    /**
     * A package carries models, hotspots, the quiz config and the audio file from one activity to another.
     */
    public function test_export_and_import_round_trip(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();

        $course = $this->getDataGenerator()->create_course();
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $source = $generator->create_instance(['course' => $course->id, 'name' => 'Source']);
        $target = $generator->create_instance(['course' => $course->id, 'name' => 'Target']);
        $sourcecontext = \context_module::instance($source->cmid);
        $targetcontext = \context_module::instance($target->cmid);

        $fs = get_file_storage();
        $fs->create_file_from_string([
            'contextid' => $sourcecontext->id, 'component' => 'mod_gear', 'filearea' => 'model', 'itemid' => 0,
            'filepath' => '/', 'filename' => 'cube.glb',
        ], 'glb bytes');
        gear_sync_model_records((int) $source->id, (int) $sourcecontext->id);
        $DB->set_field('gear_models', 'scale', 2.5, ['gearid' => $source->id]);

        $quiz = $generator->create_hotspot(['gearid' => $source->id, 'type' => 'quiz', 'title' => 'Quiz',
            'config' => json_encode(['options' => ['a', 'b'], 'correctAnswer' => 1, 'maxAttempts' => 2, 'layer' => 'Quizzes'])]);
        $audio = $generator->create_hotspot(['gearid' => $source->id, 'type' => 'audio', 'title' => 'Audio']);
        $fs->create_file_from_string([
            'contextid' => $sourcecontext->id, 'component' => 'mod_gear', 'filearea' => 'hotspot_media',
            'itemid' => $audio->id, 'filepath' => '/', 'filename' => 'voice.mp3',
        ], 'audio bytes');

        $zip = scene_package::export($source, $sourcecontext);
        $this->assertNull(scene_package::validate($zip, 10 * 1024 * 1024));
        $count = scene_package::import($target, $targetcontext, $zip);
        $this->assertSame(2, $count);

        $models = array_values($DB->get_records('gear_models', ['gearid' => $target->id]));
        $this->assertCount(1, $models);
        $this->assertSame('cube.glb', $models[0]->name);
        $this->assertEquals(2.5, (float) $models[0]->scale);
        $this->assertTrue($fs->file_exists($targetcontext->id, 'mod_gear', 'model', 0, '/', 'cube.glb'));

        $hotspots = array_values($DB->get_records('gear_hotspots', ['gearid' => $target->id], 'sortorder ASC'));
        $this->assertCount(2, $hotspots);
        $cfg = json_decode($hotspots[0]->config, true);
        $this->assertSame(2, $cfg['maxAttempts']);
        $this->assertSame('Quizzes', $cfg['layer']);
        $audiocfg = json_decode($hotspots[1]->config, true);
        $this->assertStringContainsString('hotspot_media/' . $hotspots[1]->id . '/voice.mp3', $audiocfg['audioUrl']);
        $this->assertTrue($fs->file_exists($targetcontext->id, 'mod_gear', 'hotspot_media', $hotspots[1]->id, '/', 'voice.mp3'));
    }

    /**
     * Packages with path tricks, foreign file types or no scene file are refused.
     */
    public function test_validate_refuses_bad_packages(): void {
        $this->resetAfterTest();
        $packer = get_file_packer('application/zip');
        $make = function (array $files) use ($packer): string {
            $path = make_request_directory() . '/p.zip';
            $packer->archive_to_pathname($files, $path);
            return $path;
        };
        $scene = [json_encode(['hotspots' => []])];

        $this->assertNull(scene_package::validate($make([scene_package::SCENE_FILE => $scene]), 0));
        $this->assertSame('error:packagefile', scene_package::validate($make([
            scene_package::SCENE_FILE => $scene, 'models/evil.php' => ['<?php'],
        ]), 0));
        $this->assertSame('error:packageinvalid', scene_package::validate($make(['models/cube.glb' => ['x']]), 0));
        $this->assertSame('error:packagetoolarge', scene_package::validate($make([
            scene_package::SCENE_FILE => $scene, 'models/cube.glb' => [str_repeat('x', 2000)],
        ]), 1000));
    }

    /**
     * The narration of the guided tour steps travels with the package and replaces the old one.
     */
    public function test_tour_narration_round_trip(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        /** @var \mod_gear_generator $generator */
        $generator = $this->getDataGenerator()->get_plugin_generator('mod_gear');
        $source = $generator->create_instance(['course' => $course->id]);
        $target = $generator->create_instance(['course' => $course->id]);
        $sourcecontext = \context_module::instance($source->cmid);
        $targetcontext = \context_module::instance($target->cmid);
        $fs = get_file_storage();
        $make = function (\context $context, string $name, string $bytes) use ($fs): void {
            $fs->create_file_from_string([
                'contextid' => $context->id, 'component' => 'mod_gear', 'filearea' => 'tour_audio', 'itemid' => 0,
                'filepath' => '/', 'filename' => $name,
            ], $bytes);
        };
        $make($sourcecontext, 'step-aaa.webm', 'narration');
        $make($targetcontext, 'step-old.mp3', 'old');
        global $DB;
        $DB->set_field('gear', 'scene_config', json_encode(['tour' => [['title' => 'One', 'audio' => 'step-aaa.webm']]]), [
            'id' => $source->id,
        ]);

        $zip = scene_package::export($DB->get_record('gear', ['id' => $source->id]), $sourcecontext);
        $this->assertNull(scene_package::validate($zip, 10 * 1024 * 1024));
        scene_package::import($DB->get_record('gear', ['id' => $target->id]), $targetcontext, $zip);

        $this->assertTrue($fs->file_exists($targetcontext->id, 'mod_gear', 'tour_audio', 0, '/', 'step-aaa.webm'));
        $this->assertFalse($fs->file_exists($targetcontext->id, 'mod_gear', 'tour_audio', 0, '/', 'step-old.mp3'));
        $config = json_decode($DB->get_field('gear', 'scene_config', ['id' => $target->id]), true);
        $this->assertSame('step-aaa.webm', $config['tour'][0]['audio']);

        // Foreign file types in the narration folder are refused.
        $bad = make_request_directory() . '/b.zip';
        get_file_packer('application/zip')->archive_to_pathname([
            scene_package::SCENE_FILE => [json_encode(['hotspots' => []])], 'tour_audio/x.php' => ['<?php'],
        ], $bad);
        $this->assertSame('error:packagefile', scene_package::validate($bad, 0));
    }
}

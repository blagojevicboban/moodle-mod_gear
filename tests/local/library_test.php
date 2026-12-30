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
 * Tests for the built-in GEAR 3D model library registry.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojević
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace mod_gear\local;

/**
 * Unit tests for \mod_gear\local\library.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojević
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @covers     \mod_gear\local\library
 */
final class library_test extends \advanced_testcase {
    /**
     * Every registered library model has a matching GLB asset on disk and a localized name.
     */
    public function test_get_models_and_assets(): void {
        global $CFG;
        $models = library::get_models();
        $this->assertCount(8, $models);
        foreach ($models as $model) {
            $this->assertNotEmpty($model['id']);
            $this->assertNotEmpty($model['name']);
            $this->assertSame('library:' . $model['file'], $model['source']);
            $this->assertTrue(library::is_library_file($model['file']));
            $this->assertFileExists($CFG->dirroot . '/mod/gear/assets/library/' . $model['file']);
        }
        $this->assertFalse(library::is_library_file('../evil.glb'));
        $this->assertFalse(library::is_library_file('unknown.glb'));
    }
}

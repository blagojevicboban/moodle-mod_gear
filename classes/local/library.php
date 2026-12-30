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
 * Registry of built-in 3D models shipped with mod_gear.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojević
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace mod_gear\local;

/**
 * Single source of truth for the built-in 3D model library used by mod_gear, tiny_gear, filter_gear and qtype_gear.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojević
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class library {
    /** @var array<int, array{id: string, file: string, clip: string, stringkey: string}> Built-in models. */
    private const MODELS = [
        [
            'id' => 'mechanical_gearbox',
            'file' => 'mechanical_gearbox.glb',
            'clip' => 'Run',
            'stringkey' => 'library_gearbox_title',
        ],
        [
            'id' => 'solar_system',
            'file' => 'solar_system.glb',
            'clip' => 'Orbit',
            'stringkey' => 'library_solar_title',
        ],
        [
            'id' => 'human_heart',
            'file' => 'human_heart.glb',
            'clip' => 'Beat',
            'stringkey' => 'library_heart_title',
        ],
        [
            'id' => 'engine_4stroke',
            'file' => 'engine_4stroke.glb',
            'clip' => 'Cycle',
            'stringkey' => 'library_engine_title',
        ],
        [
            'id' => 'nacl_crystal',
            'file' => 'nacl_crystal.glb',
            'clip' => 'Rotate',
            'stringkey' => 'library_nacl_title',
        ],
        [
            'id' => 'dc_motor',
            'file' => 'dc_motor.glb',
            'clip' => '',
            'stringkey' => 'library_dcmotor_title',
        ],
        [
            'id' => 'plant_cell',
            'file' => 'plant_cell.glb',
            'clip' => '',
            'stringkey' => 'library_plantcell_title',
        ],
        [
            'id' => 'water_molecule',
            'file' => 'water_molecule.glb',
            'clip' => '',
            'stringkey' => 'library_water_title',
        ],
    ];

    /**
     * Return all built-in library models with localized names.
     *
     * @return array<int, array{id: string, file: string, source: string, clip: string, name: string}>
     */
    public static function get_models(): array {
        $result = [];
        foreach (self::MODELS as $entry) {
            $result[] = [
                'id' => $entry['id'],
                'file' => $entry['file'],
                'source' => 'library:' . $entry['file'],
                'clip' => $entry['clip'],
                'name' => get_string($entry['stringkey'], 'mod_gear'),
            ];
        }
        return $result;
    }

    /**
     * Check whether a filename is one of the built-in library models.
     *
     * @param string $file File name (e.g. human_heart.glb)
     * @return bool
     */
    public static function is_library_file(string $file): bool {
        foreach (self::MODELS as $entry) {
            if ($entry['file'] === $file) {
                return true;
            }
        }
        return false;
    }
}

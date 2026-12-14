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

use context_module;
use stdClass;

/**
 * Portable scene package: a ZIP file with the scene JSON, the model files, the hotspot media and the tour narration,
 * so that a whole activity can be moved between courses and sites.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class scene_package {
    /** @var string Name of the scene description inside the package. */
    public const SCENE_FILE = 'scene.gear.json';

    /** @var string[] Extensions accepted for model files (the model itself plus its textures and buffers). */
    public const MODEL_EXTENSIONS = ['glb', 'gltf', 'bin', 'obj', 'mtl', 'fbx', 'usdz', 'png', 'jpg', 'jpeg', 'webp', 'ktx2'];

    /** @var string[] Extensions accepted for hotspot audio and video. */
    public const MEDIA_EXTENSIONS = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'mp4', 'webm', 'ogv'];

    /** @var int Largest number of files a package may hold. */
    public const MAX_FILES = 500;

    /**
     * Build a package for an activity.
     *
     * @param stdClass $gear GEAR instance record
     * @param context_module $context Module context
     * @return string Path of the temporary ZIP file (the caller deletes it)
     */
    public static function export(stdClass $gear, context_module $context): string {
        global $DB;

        $data = \mod_gear\external\export_scene::get_scene_export_data((int) $gear->id);
        $fs = get_file_storage();
        $archive = [];

        $models = [];
        foreach ($fs->get_area_files($context->id, 'mod_gear', 'model', 0, 'filepath, filename', false) as $file) {
            $path = ltrim($file->get_filepath() . $file->get_filename(), '/');
            $archive['models/' . $path] = $file;
        }
        foreach ($DB->get_records('gear_models', ['gearid' => $gear->id], 'id ASC') as $model) {
            $models[] = [
                'filepath' => (string) $model->filepath,
                'scale' => (float) $model->scale,
                'position' => $model->position,
                'rotation' => $model->rotation,
            ];
        }
        $data['models'] = $models;

        // Hotspot media, keyed by the export index of the hotspot.
        $hotspots = $DB->get_records('gear_hotspots', ['gearid' => $gear->id], 'sortorder ASC, id ASC', 'id');
        $index = 0;
        foreach ($hotspots as $hotspot) {
            $files = $fs->get_area_files($context->id, 'mod_gear', 'hotspot_media', $hotspot->id, 'id DESC', false);
            if ($files) {
                $file = reset($files);
                $archive['media/' . $index . '/' . $file->get_filename()] = $file;
                $data['hotspots'][$index]['media'] = $file->get_filename();
                // The URL belongs to this site and this activity; the import writes a new one.
                $cfg = json_decode($data['hotspots'][$index]['config'], true);
                if (is_array($cfg)) {
                    unset($cfg['audioUrl'], $cfg['videoUrl']);
                    $data['hotspots'][$index]['config'] = json_encode($cfg);
                }
            }
            $index++;
        }

        // Narration of the guided tour steps: the step names its file in scene_config, the file name is random and stays valid.
        foreach ($fs->get_area_files($context->id, 'mod_gear', 'tour_audio', 0, 'filename', false) as $file) {
            $archive['tour_audio/' . $file->get_filename()] = $file;
        }

        $data['gear_export_version'] = '2.1';
        $archive[self::SCENE_FILE] = [json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)];

        $path = make_request_directory() . '/scene.zip';
        $packer = get_file_packer('application/zip');
        if (!$packer->archive_to_pathname($archive, $path)) {
            throw new \moodle_exception('error:packagefailed', 'mod_gear');
        }
        return $path;
    }

    /**
     * Check the entries of a package before anything is extracted.
     *
     * @param string $zippath Path of the uploaded ZIP file
     * @param int $maxbytes Largest total size of the unpacked files
     * @return string|null Name of the language string that describes the problem, null when the package is fine
     */
    public static function validate(string $zippath, int $maxbytes): ?string {
        $entries = get_file_packer('application/zip')->list_files($zippath);
        if (!is_array($entries) || !$entries) {
            return 'error:packageinvalid';
        }
        $total = 0;
        $hasscene = false;
        foreach ($entries as $entry) {
            if (!empty($entry->is_directory)) {
                continue;
            }
            $name = $entry->pathname;
            if (str_contains($name, '..') || str_starts_with($name, '/') || str_contains($name, '\\')) {
                return 'error:packageinvalid';
            }
            $total += (int) $entry->size;
            if ($name === self::SCENE_FILE) {
                $hasscene = true;
                continue;
            }
            $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
            $ismodel = str_starts_with($name, 'models/') && in_array($ext, self::MODEL_EXTENSIONS, true);
            $ismedia = preg_match('#^media/\d+/[^/]+$#', $name) && in_array($ext, self::MEDIA_EXTENSIONS, true);
            $istour = preg_match('#^tour_audio/[^/]+$#', $name) && in_array($ext, self::MEDIA_EXTENSIONS, true);
            if (!$ismodel && !$ismedia && !$istour) {
                return 'error:packagefile';
            }
        }
        if (!$hasscene) {
            return 'error:packageinvalid';
        }
        if (count($entries) > self::MAX_FILES || ($maxbytes > 0 && $total > $maxbytes)) {
            return 'error:packagetoolarge';
        }
        return null;
    }

    /**
     * Import a validated package into an activity, replacing its models and hotspots.
     *
     * @param stdClass $gear GEAR instance record
     * @param context_module $context Module context
     * @param string $zippath Path of the ZIP file
     * @return int Number of imported hotspots
     */
    public static function import(stdClass $gear, context_module $context, string $zippath): int {
        global $DB;

        $dir = make_request_directory();
        if (!get_file_packer('application/zip')->extract_to_pathname($zippath, $dir)) {
            throw new \moodle_exception('error:packageinvalid', 'mod_gear');
        }
        $data = json_decode((string) file_get_contents($dir . '/' . self::SCENE_FILE), true);
        if (!is_array($data)) {
            throw new \moodle_exception('error:packageinvalid', 'mod_gear');
        }

        // Models: replace the files, then let the model records follow them.
        $fs = get_file_storage();
        $fs->delete_area_files($context->id, 'mod_gear', 'model');
        if (is_dir($dir . '/models')) {
            $base = $dir . '/models/';
            $iterator = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($base, \FilesystemIterator::SKIP_DOTS));
            foreach ($iterator as $item) {
                if (!$item->isFile()) {
                    continue;
                }
                $relative = substr($item->getPathname(), strlen($base));
                $relative = str_replace('\\', '/', $relative);
                $filepath = '/' . (dirname($relative) === '.' ? '' : dirname($relative) . '/');
                $fs->create_file_from_pathname([
                    'contextid' => $context->id,
                    'component' => 'mod_gear',
                    'filearea' => 'model',
                    'itemid' => 0,
                    'filepath' => $filepath,
                    'filename' => basename($relative),
                ], $item->getPathname());
            }
        }
        require_once(__DIR__ . '/../../lib.php');
        gear_sync_model_records((int) $gear->id, (int) $context->id);
        foreach (($data['models'] ?? []) as $model) {
            if (!is_array($model) || empty($model['filepath'])) {
                continue;
            }
            $record = $DB->get_record('gear_models', ['gearid' => $gear->id, 'filepath' => $model['filepath']]);
            if ($record) {
                $record->scale = max(0.0001, (float) ($model['scale'] ?? 1));
                $record->position = is_string($model['position'] ?? null) ? $model['position'] : $record->position;
                $record->rotation = is_string($model['rotation'] ?? null) ? $model['rotation'] : $record->rotation;
                $DB->update_record('gear_models', $record);
            }
        }

        // Tour narration: replace the files; the steps in the imported scene_config name them.
        $fs->delete_area_files($context->id, 'mod_gear', 'tour_audio');
        foreach (glob($dir . '/tour_audio/*') ?: [] as $path) {
            if (is_file($path)) {
                $fs->create_file_from_pathname([
                    'contextid' => $context->id,
                    'component' => 'mod_gear',
                    'filearea' => 'tour_audio',
                    'itemid' => 0,
                    'filepath' => '/',
                    'filename' => clean_param(basename($path), PARAM_FILE),
                ], $path);
            }
        }

        // Scene configuration and hotspots (media files are attached to the new hotspots).
        $result = \mod_gear\external\import_scene::import_data($gear, $context, $data, 'replace');
        foreach (($data['hotspots'] ?? []) as $item) {
            $index = $item['export_idx'] ?? null;
            $newid = $result['idxmap'][$index] ?? null;
            if ($newid && !empty($item['media'])) {
                $mediapath = $dir . '/media/' . (int) $index . '/' . clean_param($item['media'], PARAM_FILE);
                self::attach_media((int) $newid, $context, $mediapath);
            }
        }
        return $result['count'];
    }

    /**
     * Store a media file for a hotspot and point the hotspot at it.
     *
     * @param int $hotspotid New hotspot id
     * @param context_module $context Module context
     * @param string $path Extracted file
     */
    protected static function attach_media(int $hotspotid, context_module $context, string $path): void {
        global $DB;

        if (!is_file($path)) {
            return;
        }
        $file = get_file_storage()->create_file_from_pathname([
            'contextid' => $context->id,
            'component' => 'mod_gear',
            'filearea' => 'hotspot_media',
            'itemid' => $hotspotid,
            'filepath' => '/',
            'filename' => basename($path),
        ], $path);
        $hotspot = $DB->get_record('gear_hotspots', ['id' => $hotspotid], 'id, type, config', MUST_EXIST);
        $cfg = json_decode($hotspot->config ?: '{}', true);
        $cfg = is_array($cfg) ? $cfg : [];
        $url = \moodle_url::make_pluginfile_url(
            $context->id,
            'mod_gear',
            'hotspot_media',
            $hotspotid,
            $file->get_filepath(),
            $file->get_filename()
        )->out(false);
        if ($hotspot->type === 'audio') {
            $cfg['audioUrl'] = $url;
        } else if ($hotspot->type === 'video') {
            $cfg['videoUrl'] = $url;
        }
        $DB->set_field('gear_hotspots', 'config', json_encode($cfg), ['id' => $hotspotid]);
    }
}

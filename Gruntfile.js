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
 * Grunt configuration for mod_gear.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

"use strict";

module.exports = function(grunt) {
    // Load standard plugins.
    grunt.loadNpmTasks('grunt-contrib-uglify');
    grunt.loadNpmTasks('grunt-contrib-watch');
    grunt.loadNpmTasks('grunt-eslint');
    grunt.loadNpmTasks('grunt-stylelint');
    grunt.loadNpmTasks('grunt-rollup');

    // The core viewer plus on-demand chunks. Every bundle shares one Three.js build (mod_gear/three-lazy) and the chunks are
    // loaded with import('mod_gear/<name>') only when a feature needs them.
    const chunks = ['usdz_export', 'sync', 'measure', 'analytics_ui', 'ai_annotate'];
    // Entry points for other plugins (filter_gear, tiny_gear, qtype_gear); the viewer never imports them.
    const standalone = ['embed', 'submission'];
    const moodleModules = [
        'core/ajax',
        'core/custom_interaction_events',
        'core/modal_save_cancel',
        'core/modal_events',
        'core_ai/policy',
        'core_ai/policymodal',
        'core/notification',
        'core/str',
        'core/templates',
        'mod_gear/embed'
    ];
    // Moodle leaves a module with -lazy in its name out of first.js (loaded on every page), so the two big bundles carry it.
    const rollupTarget = (name, external) => ({
        files: {['amd/build/' + name + '.min.js']: ['amd/src/' + name + '.js']},
        options: {
            format: 'amd',
            amd: {id: 'mod_gear/' + name},
            paths: {three: 'mod_gear/three-lazy'},
            sourcemap: true,
            plugins: [
                require('@rollup/plugin-node-resolve')({browser: true, preferBuiltins: false}),
                require('@rollup/plugin-commonjs')()
            ],
            external: external
        }
    });
    const rollupConfig = {
        'three-lazy': rollupTarget('three-lazy', []),
        'viewer-lazy': rollupTarget('viewer-lazy', moodleModules.concat(['three'], chunks.map((c) => 'mod_gear/' + c)))
    };
    const uglifyConfig = {};
    ['three-lazy', 'viewer-lazy'].concat(chunks, standalone).forEach((name) => {
        if (name !== 'three-lazy' && name !== 'viewer-lazy') {
            rollupConfig[name] = rollupTarget(name, moodleModules.concat(['three']));
        }
        uglifyConfig[name] = {
            files: {['amd/build/' + name + '.min.js']: ['amd/build/' + name + '.min.js']},
            options: {sourceMap: true, compress: {drop_console: false}}
        };
    });

    // Configure tasks.
    grunt.initConfig({
        rollup: rollupConfig,
        uglify: uglifyConfig,
        stylelint: {
            css: {
                src: []
            }
        },
        eslint: {
            options: {
                quiet: !grunt.option('show-lint-warnings')
            },
            amd: {
                src: ['amd/src/**/*.js']
            }
        },
        watch: {
            js: {
                files: ['amd/src/*.js'],
                tasks: ['rollup', 'uglify']
            }
        }
    });

    // Register tasks.
    grunt.registerTask('amd', ['rollup', 'uglify']);
    grunt.registerTask('default', ['amd']);
};

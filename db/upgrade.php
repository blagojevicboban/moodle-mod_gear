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
 * GEAR plugin upgrade script.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Upgrade the mod_gear plugin.
 *
 * @param int $oldversion The version we are upgrading from
 * @return bool True on success
 */
function xmldb_gear_upgrade(int $oldversion): bool {
    global $DB;

    $dbman = $DB->get_manager();

    if ($oldversion < 2026020502) {
        // Define field grade to be added to gear.
        $table = new xmldb_table('gear');
        $field = new xmldb_field('grade', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0', 'introformat');

        // Conditionally launch add field grade.
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }

        // Gear savepoint reached.
        upgrade_mod_savepoint(true, 2026020502, 'gear');
    }

    if ($oldversion < 2026020504) {
        $table = new xmldb_table('gear_sessions');
        $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE, null);
        $table->add_field('userid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, null);
        $table->add_field('gearid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, null);
        $table->add_field('position', XMLDB_TYPE_TEXT, null, null, null, null, null);
        $table->add_field('rotation', XMLDB_TYPE_TEXT, null, null, null, null, null);
        $table->add_field('timemodified', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');

        $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $table->add_key('gearid', XMLDB_KEY_FOREIGN, ['gearid'], 'gear', ['id']);
        $table->add_key('userid', XMLDB_KEY_FOREIGN, ['userid'], 'user', ['id']);

        $table->add_index('gearid_timemodified', XMLDB_INDEX_NOTUNIQUE, ['gearid', 'timemodified']);

        if (!$dbman->table_exists($table)) {
            $dbman->create_table($table);
        }

        upgrade_mod_savepoint(true, 2026020504, 'gear');
    }

    if ($oldversion < 2026041400) {
        upgrade_mod_savepoint(true, 2026041400, 'gear');
    }

    if ($oldversion < 2026101600) {
        // Nothing to change in the database: version bump for the 1.7.1 fixes.
        upgrade_mod_savepoint(true, 2026101600, 'gear');
    }

    if ($oldversion < 2026101601) {
        // Drop unused completion_type column from gear.
        $table = new xmldb_table('gear');
        $field = new xmldb_field('completion_type');
        if ($dbman->field_exists($table, $field)) {
            $dbman->drop_field($table, $field);
        }

        // Add timecreated to gear_hotspots.
        $hstable = new xmldb_table('gear_hotspots');
        $tcfield = new xmldb_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0', 'sortorder');
        if (!$dbman->field_exists($hstable, $tcfield)) {
            $dbman->add_field($hstable, $tcfield);
        }

        // Replace standalone userid indexes with foreign keys on gear_tracking and gear_sessions.
        foreach (['gear_tracking', 'gear_sessions'] as $tablename) {
            $t = new xmldb_table($tablename);
            $idx = new xmldb_index('userid', XMLDB_INDEX_NOTUNIQUE, ['userid']);
            if ($dbman->index_exists($t, $idx)) {
                $dbman->drop_index($t, $idx);
            }
            $key = new xmldb_key('userid', XMLDB_KEY_FOREIGN, ['userid'], 'user', ['id']);
            $dbman->add_key($t, $key);
        }

        upgrade_mod_savepoint(true, 2026101601, 'gear');
    }

    if ($oldversion < 2026101700) {
        // Random peer id per browser session (the predictable user based id is no longer used).
        $table = new xmldb_table('gear_sessions');
        $field = new xmldb_field('peerid', XMLDB_TYPE_CHAR, '64', null, null, null, null, 'rotation');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }

        // Collaborative mode is now an admin setting that is off for new installs; keep it on where it already worked.
        if (get_config('mod_gear', 'collab_enabled') === false) {
            set_config('collab_enabled', 1, 'mod_gear');
        }

        upgrade_mod_savepoint(true, 2026101700, 'gear');
    }

    if ($oldversion < 2026101800) {
        // The AI assistant now uses the AI providers of Moodle (Site administration, General, AI): drop own key and model.
        unset_config('ai_apikey', 'mod_gear');
        unset_config('ai_model', 'mod_gear');

        upgrade_mod_savepoint(true, 2026101800, 'gear');
    }

    if ($oldversion < 2026101900) {
        $table = new xmldb_table('gear');
        $field = new xmldb_field('completionhotspots', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0', 'vr_enabled');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }
        $type = XMLDB_TYPE_INTEGER;
        $field = new xmldb_field('completionpoints', $type, '10', null, XMLDB_NOTNULL, null, '0', 'completionhotspots');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }

        upgrade_mod_savepoint(true, 2026101900, 'gear');
    }

    if ($oldversion < 2026102000) {
        // Nothing to change in the database: version bump for release 1.8.0.
        upgrade_mod_savepoint(true, 2026102000, 'gear');
    }

    if ($oldversion < 2026121401) {
        $table = new xmldb_table('gear');
        $field = new xmldb_field('submissionmode', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0', 'completionpoints');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }

        $table = new xmldb_table('gear_submissions');
        if (!$dbman->table_exists($table)) {
            $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE, null);
            $table->add_field('gearid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, null);
            $table->add_field('userid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, null);
            $table->add_field('title', XMLDB_TYPE_CHAR, '255', null, XMLDB_NOTNULL, null, null);
            $table->add_field('description', XMLDB_TYPE_TEXT, null, null, null, null, null);
            $table->add_field('filename', XMLDB_TYPE_CHAR, '255', null, null, null, null);
            $table->add_field('points', XMLDB_TYPE_TEXT, null, null, null, null, null);
            $table->add_field('status', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0');
            $table->add_field('grade', XMLDB_TYPE_NUMBER, '10, 5', null, null, null, null);
            $table->add_field('feedback', XMLDB_TYPE_TEXT, null, null, null, null, null);
            $table->add_field('grader', XMLDB_TYPE_INTEGER, '10', null, null, null, null);
            $table->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
            $table->add_field('timemodified', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
            $table->add_field('timegraded', XMLDB_TYPE_INTEGER, '10', null, null, null, null);
            $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
            $table->add_key('gearid', XMLDB_KEY_FOREIGN, ['gearid'], 'gear', ['id']);
            $table->add_key('userid', XMLDB_KEY_FOREIGN, ['userid'], 'user', ['id']);
            $table->add_index('gearid_userid', XMLDB_INDEX_UNIQUE, ['gearid', 'userid']);
            $dbman->create_table($table);
        }

        upgrade_mod_savepoint(true, 2026121401, 'gear');
    }

    if ($oldversion < 2026121404) {
        $table = new xmldb_table('gear');
        $field = new xmldb_field('peerreviews', XMLDB_TYPE_INTEGER, '2', null, XMLDB_NOTNULL, null, '0', 'submissionmode');
        if (!$dbman->field_exists($table, $field)) {
            $dbman->add_field($table, $field);
        }

        $table = new xmldb_table('gear_peerreviews');
        if (!$dbman->table_exists($table)) {
            $table->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE, null);
            $table->add_field('gearid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, null);
            $table->add_field('submissionid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, null);
            $table->add_field('reviewerid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, null);
            $table->add_field('rating', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0');
            $table->add_field('comment', XMLDB_TYPE_TEXT, null, null, null, null, null);
            $table->add_field('status', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '0');
            $table->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
            $table->add_field('timemodified', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
            $table->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
            $table->add_key('gearid', XMLDB_KEY_FOREIGN, ['gearid'], 'gear', ['id']);
            $table->add_key('submissionid', XMLDB_KEY_FOREIGN, ['submissionid'], 'gear_submissions', ['id']);
            $table->add_key('reviewerid', XMLDB_KEY_FOREIGN, ['reviewerid'], 'user', ['id']);
            $table->add_index('submissionid_reviewerid', XMLDB_INDEX_UNIQUE, ['submissionid', 'reviewerid']);
            $table->add_index('gearid_reviewerid', XMLDB_INDEX_NOTUNIQUE, ['gearid', 'reviewerid']);
            $dbman->create_table($table);
        }

        upgrade_mod_savepoint(true, 2026121404, 'gear');
    }

    return true;
}

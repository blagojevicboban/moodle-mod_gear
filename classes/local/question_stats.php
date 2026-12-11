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
 * Item analysis of the quiz hotspots: attempts, error rate and the share of students who solved a quiz on the first try.
 *
 * @package    mod_gear
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class question_stats {
    /**
     * Statistics of every hotspot of an activity, from the quiz results and hotspot views in gear_tracking.
     *
     * Rows have hotspotid, title, type, views, students (users with at least one attempt), attempts, correct,
     * errorrate (percent of wrong attempts), firstpass (percent of those students whose first attempt was correct,
     * -1 when nobody tried) and avgattempts (attempts per student, one decimal).
     *
     * @param int $gearid GEAR instance id
     * @return array[] One row per hotspot, in hotspot order
     */
    public static function for_activity(int $gearid): array {
        global $DB;

        $stats = [];
        $hotspots = $DB->get_records('gear_hotspots', ['gearid' => $gearid], 'id ASC', 'id, title, type');
        foreach ($hotspots as $hs) {
            $stats[(int) $hs->id] = [
                'hotspotid' => (int) $hs->id,
                'title' => (string) $hs->title,
                'type' => (string) $hs->type,
                'views' => 0,
                'students' => 0,
                'attempts' => 0,
                'correct' => 0,
                'errorrate' => 0,
                'firstpass' => -1,
                'avgattempts' => 0.0,
            ];
        }

        $select = "gearid = :gearid AND action IN ('hotspot_click', 'hotspot_view', 'quiz_submit')";
        $records = $DB->get_recordset_select('gear_tracking', $select, ['gearid' => $gearid], 'id ASC', 'id, userid, action, data');
        $first = [];
        foreach ($records as $rec) {
            $data = json_decode((string) $rec->data, true);
            $hid = is_array($data) ? (int) ($data['hotspotid'] ?? $data['hotspotId'] ?? 0) : 0;
            if ($hid <= 0 || !isset($stats[$hid])) {
                continue;
            }
            if ($rec->action !== 'quiz_submit') {
                $stats[$hid]['views']++;
                continue;
            }
            $stats[$hid]['attempts']++;
            $correct = !empty($data['correct']);
            if ($correct) {
                $stats[$hid]['correct']++;
            }
            $key = $hid . ':' . $rec->userid;
            if (!isset($first[$key])) {
                $first[$key] = [$hid, $correct];
            }
        }
        $records->close();

        $firstcorrect = [];
        foreach ($first as [$hid, $correct]) {
            $stats[$hid]['students']++;
            $firstcorrect[$hid] = ($firstcorrect[$hid] ?? 0) + ($correct ? 1 : 0);
        }
        foreach ($stats as $hid => &$row) {
            if ($row['attempts'] > 0) {
                $row['errorrate'] = (int) round((($row['attempts'] - $row['correct']) / $row['attempts']) * 100);
                $row['firstpass'] = (int) round((($firstcorrect[$hid] ?? 0) / $row['students']) * 100);
                $row['avgattempts'] = round($row['attempts'] / $row['students'], 1);
            }
        }
        unset($row);

        return array_values($stats);
    }
}

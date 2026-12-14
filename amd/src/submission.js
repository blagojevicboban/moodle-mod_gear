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
 * Viewer of a student's submitted 3D model: the student clicks the surface to mark points and describes them, a teacher
 * looks at the same points. The points are saved with the mod_gear_save_submission_points web service.
 *
 * @module     mod_gear/submission
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Ajax from 'core/ajax';
import Notification from 'core/notification';
import Str from 'core/str';
import Templates from 'core/templates';
import {mount} from 'mod_gear/embed';

const MAX_POINTS = 30;

/**
 * Show the model and the list of points.
 *
 * @param {Object} options gearid, url, points, editable, label
 */
export const init = async(options) => {
    const id = options.gearid;
    const canvasBox = document.getElementById('gear-sub-canvas-' + id);
    const list = document.getElementById('gear-sub-points-' + id);
    const empty = document.getElementById('gear-sub-nopoints-' + id);
    const status = document.getElementById('gear-sub-status-' + id);
    const saveBtn = document.getElementById('gear-sub-save-' + id);
    if (!canvasBox || !options.url) {
        return;
    }
    const points = Array.isArray(options.points) ? options.points.map((p) => ({...p})) : [];
    let selected = -1;
    let dirty = false;
    let viewer = null;

    const say = (text) => {
        status.textContent = text;
    };

    const render = async() => {
        const items = await Promise.all(points.map((point, index) => Templates.renderForPromise('mod_gear/submission_point', {
            index, number: index + 1, title: point.title, text: point.text, editable: options.editable,
            uid: 'gear-sub-' + id + '-' + index,
        })));
        list.replaceChildren();
        items.forEach(({html}) => list.insertAdjacentHTML('beforeend', html));
        empty.hidden = points.length > 0;
        if (viewer) {
            viewer.setMarkers(points, selected);
        }
    };

    try {
        viewer = await mount(canvasBox, {
            url: options.url,
            label: options.label,
            onpick: async(name, mesh, hit) => {
                if (!options.editable || !hit || points.length >= MAX_POINTS) {
                    return;
                }
                const title = await Str.get_string('submissionpointdefault', 'mod_gear', points.length + 1);
                points.push({title, text: '', position: [hit.point.x, hit.point.y, hit.point.z]});
                selected = points.length - 1;
                dirty = true;
                await render();
                document.getElementById('gear-sub-' + id + '-' + selected + '-title').focus();
            },
        });
    } catch (e) {
        say(await Str.get_string('submissionrenderfail', 'mod_gear'));
        return;
    }
    await render();

    list.addEventListener('input', (event) => {
        const item = event.target.closest('.gear-submission-point');
        if (!item || !options.editable) {
            return;
        }
        const point = points[Number(item.dataset.index)];
        point[event.target.id.endsWith('-title') ? 'title' : 'text'] = event.target.value;
        dirty = true;
    });
    list.addEventListener('click', async(event) => {
        const button = event.target.closest('button');
        const item = event.target.closest('.gear-submission-point');
        if (!button || !item) {
            return;
        }
        const index = Number(item.dataset.index);
        if (button.dataset.action === 'delete') {
            points.splice(index, 1);
            selected = -1;
            dirty = true;
            await render();
        } else {
            selected = index;
            viewer.focus(points[index].position);
            viewer.setMarkers(points, selected);
        }
    });

    if (saveBtn) {
        saveBtn.addEventListener('click', async() => {
            saveBtn.disabled = true;
            try {
                await Ajax.call([{
                    methodname: 'mod_gear_save_submission_points',
                    args: {gearid: id, points: JSON.stringify(points)},
                }])[0];
                dirty = false;
                say(await Str.get_string('submissionpointssaved', 'mod_gear'));
            } catch (e) {
                Notification.exception(e);
            }
            saveBtn.disabled = false;
        });
        window.addEventListener('beforeunload', (event) => {
            if (dirty) {
                event.preventDefault();
            }
        });
    }
};

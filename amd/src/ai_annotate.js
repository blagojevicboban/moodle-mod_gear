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
 * AI content generation and 3D model auto-annotation helpers for mod_gear.
 *
 * @module     mod_gear/ai_annotate
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'three';
import Ajax from 'core/ajax';
import Notification from 'core/notification';
import Str from 'core/str';
import ModalSaveCancel from 'core/modal_save_cancel';
import ModalEvents from 'core/modal_events';
import {escapeHtml} from './dom';

/**
 * Collect up to 15 uniquely named meshes and their world-space bounding-box centers.
 *
 * @param {Object} viewer GearViewer instance
 * @returns {Map<string, {x: number, y: number, z: number}>}
 */
export const collectNamedPartCenters = (viewer) => {
    const partMap = new Map();
    const box = new THREE.Box3();
    const center = new THREE.Vector3();
    viewer.modelContainer.updateMatrixWorld(true);
    viewer.modelContainer.traverse((obj) => {
        if (!obj.isMesh || !obj.name || partMap.size >= 15) {
            return;
        }
        if (/^(mesh|node|object|primitive)_?\d*$/i.test(obj.name.trim()) || partMap.has(obj.name)) {
            return;
        }
        box.setFromObject(obj);
        box.getCenter(center);
        partMap.set(obj.name, {x: center.x, y: center.y, z: center.z});
    });
    return partMap;
};

/**
 * Persist a single AI-generated hotspot item.
 *
 * @param {Object} viewer GearViewer instance
 * @param {Object} item AI annotation item
 * @param {Object} pos 3D position {x, y, z}
 * @returns {Promise<boolean>}
 */
export const saveAutoHotspotItem = async(viewer, item, pos) => {
    const isQuiz = item.type === 'quiz' && Array.isArray(item.options) && item.options.length >= 2;
    const config = isQuiz ? {
        quizType: 'single',
        question: item.question || item.title,
        options: item.options,
        correct: typeof item.correct === 'number' ? item.correct : 0,
        points: typeof item.points === 'number' ? item.points : 10,
        explanation: item.explanation || '',
    } : {};
    await Ajax.call([{
        methodname: 'mod_gear_save_hotspot',
        args: {
            id: 0,
            gearid: viewer.gearid,
            modelid: 0,
            type: isQuiz ? 'quiz' : 'info',
            title: item.title || item.partName,
            content: item.content || item.question || '',
            position: JSON.stringify(pos),
            icon: isQuiz ? 'question' : 'info',
            config: JSON.stringify(config),
            draftitemid: 0,
        },
    }])[0];
    return true;
};

/**
 * Extract named meshes from loaded 3D models and auto-create AI hotspots.
 *
 * @param {Object} viewer GearViewer instance
 * @param {HTMLElement} btn Trigger button
 */
export const autoAnnotateModel = async(viewer, btn) => {
    if (!viewer.modelContainer) {
        return;
    }
    const partMap = collectNamedPartCenters(viewer);

    if (partMap.size === 0) {
        Notification.addNotification({
            message: await Str.get_string('ai_auto_annotate_noparts', 'mod_gear'),
            type: 'warning',
        });
        return;
    }

    try {
        await Notification.saveCancelPromise(
            await Str.get_string('ai_auto_annotate', 'mod_gear'),
            await Str.get_string('ai_auto_annotate_confirm', 'mod_gear', partMap.size),
            await Str.get_string('confirm', 'core')
        );
    } catch {
        return;
    }

    if (btn) {
        btn.disabled = true;
    }
    try {
        const res = await Ajax.call([{
            methodname: 'mod_gear_auto_annotate',
            args: {
                gearid: viewer.gearid,
                parts: JSON.stringify(Array.from(partMap.keys())),
            },
        }])[0];
        const items = JSON.parse(res.annotations || '[]');
        let created = 0;
        for (const item of items) {
            const pos = partMap.get(item.partName);
            if (pos && await saveAutoHotspotItem(viewer, item, pos)) {
                created++;
            }
        }
        await viewer.loadHotspots();
        Notification.addNotification({
            message: await Str.get_string('ai_auto_annotate_done', 'mod_gear', created),
            type: 'success',
        });
    } catch (err) {
        Notification.exception(err);
    } finally {
        if (btn) {
            btn.disabled = false;
        }
    }
};

/**
 * Prompt the teacher for a topic to send to the Moodle AI provider.
 *
 * @param {number} cmid Course module ID
 * @returns {Promise<string>}
 */
export const askAiTopic = async(cmid) => {
    const inputId = 'gear-ai-topic-' + cmid;
    const label = escapeHtml(await Str.get_string('ai_prompt', 'mod_gear'));
    const modal = await ModalSaveCancel.create({
        title: await Str.get_string('aiassist', 'mod_gear'),
        body: '<div class="mb-3"><label for="' + inputId + '" class="form-label">' + label + '</label>' +
            '<input type="text" class="form-control" id="' + inputId + '" maxlength="200"></div>',
        removeOnClose: true,
    });
    const root = modal.getRoot()[0];
    const input = root.querySelector('#' + inputId);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            root.querySelector('[data-action="save"]').click();
        }
    });
    return new Promise((resolve) => {
        let topic = '';
        modal.getRoot().on(ModalEvents.save, () => {
            topic = input.value.trim();
        });
        modal.getRoot().on(ModalEvents.hidden, () => resolve(topic));
        modal.getRoot().on(ModalEvents.shown, () => input.focus());
        modal.show();
    });
};

/**
 * Generate hotspot content using Moodle AI.
 *
 * @param {number} gearid GEAR activity ID
 * @param {string} prompt User prompt
 * @param {string} type Content type (info/quiz)
 * @returns {Promise<string>}
 */
export const generateContent = async(gearid, prompt, type) => {
    return Ajax.call([{
        methodname: 'mod_gear_generate_content',
        args: {
            gearid,
            prompt,
            type,
        },
    }])[0].then(async(response) => {
        if (!response.success) {
            throw new Error(await Str.get_string('generationfailed', 'mod_gear'));
        }
        return response.content;
    });
};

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
 * Hotspot layers: named visibility groups that students can switch on and off in the viewer.
 *
 * @module     mod_gear/layers
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Str from 'core/str';

// Three.js layer that the camera and raycaster do not use: a hotspot moved here is neither drawn nor clickable.
const HIDDEN_LAYER = 1;

/**
 * Layer name stored in the hotspot config ('' when the hotspot has none).
 *
 * @param {Object} hotspot Hotspot record
 * @returns {string}
 */
export const getHotspotLayer = (hotspot) => {
    let config = hotspot.config;
    if (typeof config === 'string') {
        try {
            config = JSON.parse(config);
        } catch {
            return '';
        }
    }
    return config && typeof config.layer === 'string' ? config.layer.trim() : '';
};

/**
 * Sorted list of the layer names used by the hotspots of an activity.
 *
 * @param {Object[]} hotspots Hotspot records
 * @returns {string[]}
 */
export const getLayerNames = (hotspots) => {
    const names = new Set();
    (hotspots || []).forEach((hotspot) => {
        const name = getHotspotLayer(hotspot);
        if (name) {
            names.add(name);
        }
    });
    return [...names].sort((a, b) => a.localeCompare(b));
};

/**
 * Template context for the layer field of the hotspot form.
 *
 * @param {Object|null} editCfg Config of the hotspot being edited
 * @param {Object[]} hotspots All hotspots of the activity (their layers fill the suggestion list)
 * @returns {{layer: string, layers: Object[]}}
 */
export const layerContext = (editCfg, hotspots) => ({
    layer: editCfg && typeof editCfg.layer === 'string' ? editCfg.layer : '',
    layers: getLayerNames(hotspots).map((name) => ({name})),
});

/**
 * Show or hide the hotspots of the layers the student switched off, in the scene and in the navigation menu.
 *
 * @param {Object} viewer GearViewer instance
 */
const applyVisibility = (viewer) => {
    const off = viewer.hiddenLayers || new Set();
    viewer.hotspotMeshes.forEach((mesh) => {
        const hidden = off.has(getHotspotLayer(mesh.userData));
        mesh.traverse((object) => object.layers.set(hidden ? HIDDEN_LAYER : 0));
        const item = document.getElementById('gear-hotspot-nav-item-' + mesh.userData.id);
        if (item) {
            item.classList.toggle('d-none', hidden);
        }
    });
};

/**
 * Build the layer switches (one checkbox per layer) and apply the current visibility.
 * Nothing is shown when no hotspot has a layer.
 *
 * @param {Object} viewer GearViewer instance
 */
export const refreshLayers = async(viewer) => {
    const box = document.getElementById('gear-layers-' + viewer.cmid);
    const names = getLayerNames(viewer.hotspotsData);
    viewer.hiddenLayers = new Set([...(viewer.hiddenLayers || [])].filter((name) => names.includes(name)));
    if (!box) {
        return;
    }
    box.replaceChildren();
    box.classList.toggle('d-none', names.length === 0);
    if (names.length) {
        const title = document.createElement('span');
        title.className = 'gear-layers-title';
        title.textContent = await Str.get_string('layers_label', 'mod_gear');
        box.appendChild(title);
        names.forEach((name) => {
            const label = document.createElement('label');
            label.className = 'gear-layer-chip';
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = !viewer.hiddenLayers.has(name);
            input.addEventListener('change', () => {
                if (input.checked) {
                    viewer.hiddenLayers.delete(name);
                } else {
                    viewer.hiddenLayers.add(name);
                }
                applyVisibility(viewer);
            });
            const text = document.createElement('span');
            text.textContent = name;
            label.append(input, text);
            box.appendChild(label);
        });
    }
    applyVisibility(viewer);
};

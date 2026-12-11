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
 * 2-point distance and 3-point angle measurement helpers for mod_gear.
 *
 * @module     mod_gear/measure
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'three';

/**
 * Raycast against models in the scene.
 *
 * @param {Object} tools SceneTools instance
 * @param {PointerEvent} event
 * @returns {Object|null}
 */
export const raycastModel = (tools, event) => {
    if (!tools.viewer.camera || !tools.viewer.modelContainer) {
        return null;
    }
    const rect = tools.viewer.canvas.getBoundingClientRect();
    const mouse = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, tools.viewer.camera);
    const hits = raycaster.intersectObjects(tools.viewer.modelContainer.children, true);
    return hits.length ? hits[0] : null;
};

/**
 * Create a sphere marker at a 3D point.
 *
 * @param {Object} tools SceneTools instance
 * @param {THREE.Vector3} pos
 * @param {number} color Hex color
 */
export const createMarker = (tools, pos, color) => {
    const radius = (tools.viewer.hotspotScale || 1.0) * 0.05;
    const geom = new THREE.SphereGeometry(radius, 16, 16);
    const mat = new THREE.MeshBasicMaterial({color, depthTest: false});
    const marker = new THREE.Mesh(geom, mat);
    marker.renderOrder = 999;
    marker.position.copy(pos);
    tools.viewer.scene.add(marker);
    tools.measureMarkers.push(marker);
};

/**
 * Show toast instructions at the top of the viewer.
 *
 * @param {Object} tools SceneTools instance
 * @param {string} msg
 */
export const showMeasureToast = (tools, msg) => {
    let toast = tools.viewer.container.querySelector('.gear-measure-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.className = 'gear-measure-toast alert alert-info py-1 px-3';
        tools.viewer.container.appendChild(toast);
    }
    toast.textContent = msg;
    toast.style.display = 'block';
};

/**
 * Clear active measurement points, lines, and label.
 *
 * @param {Object} tools SceneTools instance
 */
export const clearMeasurement = (tools) => {
    tools.measurePoints = [];
    tools.measureMarkers.forEach((marker) => {
        tools.viewer.scene.remove(marker);
        if (marker.geometry) {
            marker.geometry.dispose();
        }
        if (marker.material) {
            marker.material.dispose();
        }
    });
    tools.measureMarkers = [];

    if (tools.measureLine) {
        tools.viewer.scene.remove(tools.measureLine);
        if (tools.measureLine.geometry) {
            tools.measureLine.geometry.dispose();
        }
        if (tools.measureLine.material) {
            tools.measureLine.material.dispose();
        }
        tools.measureLine = null;
    }

    if (tools.previewLine) {
        tools.viewer.scene.remove(tools.previewLine);
        if (tools.previewLine.geometry) {
            tools.previewLine.geometry.dispose();
        }
        if (tools.previewLine.material) {
            tools.previewLine.material.dispose();
        }
        tools.previewLine = null;
    }

    if (tools.measureLabel) {
        tools.measureLabel.remove();
        tools.measureLabel = null;
    }

    const toast = tools.viewer.container.querySelector('.gear-measure-toast');
    if (toast) {
        toast.style.display = 'none';
    }
};

/**
 * Display a floating badge with the measurement result and clear action.
 *
 * @param {Object} tools SceneTools instance
 * @param {string} text Formatted distance or angle text
 */
export const showMeasureResultBadge = (tools, text) => {
    if (!tools.measureLabel) {
        const badge = document.createElement('div');
        badge.className = 'gear-measure-badge';
        badge.setAttribute('role', 'status');
        tools.viewer.container.appendChild(badge);
        tools.measureLabel = badge;
    }

    tools.measureLabel.textContent = '';
    const span = document.createElement('span');
    const icon = document.createElement('i');
    icon.className = tools.measureMode === 'angle' ? 'fa fa-drafting-compass mr-1' : 'fa fa-ruler mr-1';
    icon.setAttribute('aria-hidden', 'true');
    span.appendChild(icon);
    span.appendChild(document.createTextNode(text));

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'btn btn-sm btn-outline-light ml-2 gear-measure-clear-btn';
    clearBtn.title = tools.strings.measure_clear || '';
    clearBtn.textContent = '\u00d7';
    clearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        clearMeasurement(tools);
    });

    tools.measureLabel.appendChild(span);
    tools.measureLabel.appendChild(clearBtn);
};

/**
 * Connect the two measurement points with a line and display the distance label.
 *
 * @param {Object} tools SceneTools instance
 */
export const finishMeasurement = (tools) => {
    if (tools.previewLine) {
        tools.viewer.scene.remove(tools.previewLine);
        if (tools.previewLine.geometry) {
            tools.previewLine.geometry.dispose();
        }
        if (tools.previewLine.material) {
            tools.previewLine.material.dispose();
        }
        tools.previewLine = null;
    }

    const p1 = tools.measurePoints[0];
    const p2 = tools.measurePoints[1];

    const geom = new THREE.BufferGeometry().setFromPoints([p1, p2]);
    const mat = new THREE.LineBasicMaterial({color: 0x6366f1, linewidth: 2});
    tools.measureLine = new THREE.Line(geom, mat);
    tools.viewer.scene.add(tools.measureLine);

    const dist = p1.distanceTo(p2);
    let distStr = '';
    if (dist < 0.01) {
        distStr = (dist * 1000).toFixed(1) + ' mm';
    } else if (dist < 1.0) {
        distStr = (dist * 100).toFixed(1) + ' cm';
    } else {
        distStr = dist.toFixed(2) + ' m';
    }

    const labelText = (tools.strings.measure_distance || 'Distance: {$a}').replace('{$a}', distStr);
    showMeasureResultBadge(tools, labelText);
};

/**
 * Connect three points (A-B-C) with lines and display the vertex angle at B.
 *
 * @param {Object} tools SceneTools instance
 */
export const finishAngleMeasurement = (tools) => {
    if (tools.previewLine) {
        tools.viewer.scene.remove(tools.previewLine);
        if (tools.previewLine.geometry) {
            tools.previewLine.geometry.dispose();
        }
        if (tools.previewLine.material) {
            tools.previewLine.material.dispose();
        }
        tools.previewLine = null;
    }

    const [p1, p2, p3] = tools.measurePoints;
    const geom = new THREE.BufferGeometry().setFromPoints([p1, p2, p3]);
    const mat = new THREE.LineBasicMaterial({color: 0xf59e0b, linewidth: 2});
    tools.measureLine = new THREE.Line(geom, mat);
    tools.viewer.scene.add(tools.measureLine);

    const v1 = new THREE.Vector3().subVectors(p1, p2);
    const v2 = new THREE.Vector3().subVectors(p3, p2);
    const deg = (v1.lengthSq() > 0 && v2.lengthSq() > 0)
        ? THREE.MathUtils.radToDeg(v1.angleTo(v2)).toFixed(1)
        : '0.0';

    const labelText = (tools.strings.angle_result || 'Angle: {$a}\u00b0').replace('{$a}', deg);
    showMeasureResultBadge(tools, labelText);
};

/**
 * Toggle 2-point distance or 3-point angle measurement mode.
 *
 * @param {Object} tools SceneTools instance
 * @param {string} [mode='distance']
 */
export const toggleMeasureMode = (tools, mode = 'distance') => {
    if (!tools.measuring && tools.partsInspecting) {
        tools.setPartsPicking(false);
    }
    const switching = tools.measuring && tools.measureMode !== mode;
    if (switching) {
        clearMeasurement(tools);
        tools.measureMode = mode;
        if (tools.measureBtn) {
            tools.measureBtn.classList.toggle('active', mode === 'distance');
        }
        if (tools.angleBtn) {
            tools.angleBtn.classList.toggle('active', mode === 'angle');
        }
        showMeasureToast(tools, mode === 'angle' ? tools.strings.angle_hint : tools.strings.measure_hint);
        return;
    }
    tools.measuring = !tools.measuring;
    tools.measureMode = mode;
    if (tools.measuring) {
        if (tools.measureBtn) {
            tools.measureBtn.classList.toggle('active', mode === 'distance');
        }
        if (tools.angleBtn) {
            tools.angleBtn.classList.toggle('active', mode === 'angle');
        }
        tools.viewer.canvas.style.cursor = 'crosshair';
        tools.viewer.canvas.addEventListener('pointerdown', tools.onPointerDown);
        tools.viewer.canvas.addEventListener('pointermove', tools.onPointerMove);
        showMeasureToast(tools, mode === 'angle' ? tools.strings.angle_hint : tools.strings.measure_hint);
    } else {
        if (tools.measureBtn) {
            tools.measureBtn.classList.remove('active');
        }
        if (tools.angleBtn) {
            tools.angleBtn.classList.remove('active');
        }
        tools.viewer.canvas.style.cursor = 'default';
        tools.viewer.canvas.removeEventListener('pointerdown', tools.onPointerDown);
        tools.viewer.canvas.removeEventListener('pointermove', tools.onPointerMove);
        clearMeasurement(tools);
    }
};

/**
 * Handle mouse click in measure mode.
 *
 * @param {Object} tools SceneTools instance
 * @param {PointerEvent} event
 */
export const handlePointerDown = (tools, event) => {
    if (!tools.measuring || event.button !== 0) {
        return;
    }

    const hit = raycastModel(tools, event);
    if (!hit) {
        return;
    }

    event.stopPropagation();

    const maxPoints = tools.measureMode === 'angle' ? 3 : 2;
    if (tools.measurePoints.length >= maxPoints) {
        clearMeasurement(tools);
    }

    tools.measurePoints.push(hit.point.clone());
    const colors = [0x10b981, 0xf59e0b, 0xef4444];
    createMarker(tools, hit.point, colors[tools.measurePoints.length - 1] || 0xef4444);

    if (tools.measureMode === 'angle' && tools.measurePoints.length === 3) {
        finishAngleMeasurement(tools);
    } else if (tools.measureMode === 'distance' && tools.measurePoints.length === 2) {
        finishMeasurement(tools);
    }
};

/**
 * Handle pointer move for real-time measurement preview.
 *
 * @param {Object} tools SceneTools instance
 * @param {PointerEvent} event
 */
export const handlePointerMove = (tools, event) => {
    if (!tools.measuring || tools.measurePoints.length === 0) {
        return;
    }
    const maxPoints = tools.measureMode === 'angle' ? 3 : 2;
    if (tools.measurePoints.length >= maxPoints) {
        return;
    }

    const hit = raycastModel(tools, event);
    if (!hit) {
        return;
    }

    const p1 = tools.measurePoints[tools.measurePoints.length - 1];
    const p2 = hit.point;

    if (!tools.previewLine) {
        const geom = new THREE.BufferGeometry().setFromPoints([p1, p2]);
        const mat = new THREE.LineDashedMaterial({
            color: 0xf59e0b,
            dashSize: 0.05,
            gapSize: 0.03,
        });
        tools.previewLine = new THREE.Line(geom, mat);
        tools.previewLine.computeLineDistances();
        tools.viewer.scene.add(tools.previewLine);
    } else {
        const positions = tools.previewLine.geometry.attributes.position.array;
        positions[3] = p2.x;
        positions[4] = p2.y;
        positions[5] = p2.z;
        tools.previewLine.geometry.attributes.position.needsUpdate = true;
        tools.previewLine.computeLineDistances();
    }
};

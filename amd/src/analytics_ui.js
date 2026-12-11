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
 * 3D Analytics Heatmap, Study/Flashcard mode, Study Sheet export, and model stats helpers for mod_gear.
 *
 * @module     mod_gear/analytics_ui
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'three';
import Ajax from 'core/ajax';
import Notification from 'core/notification';
import Templates from 'core/templates';

/**
 * Remove 3D heatmap halos from the scene.
 *
 * @param {Object} tools SceneTools instance
 */
export const clearHeatmap = (tools) => {
    tools.heatmapHalos.forEach((halo) => {
        tools.viewer.scene.remove(halo);
        if (halo.geometry) {
            halo.geometry.dispose();
        }
        if (halo.material) {
            halo.material.dispose();
        }
    });
    tools.heatmapHalos = [];
};

/**
 * List the quizzes with the share of students who solved them on the first try, below the heatmap summary.
 *
 * @param {Object} tools SceneTools instance
 * @param {HTMLElement} summaryEl Summary element of the heatmap panel
 * @param {Array} stats Per-hotspot statistics
 */
const renderQuizDifficulty = (tools, summaryEl, stats) => {
    summaryEl.querySelector('.gear-heatmap-quizzes')?.remove();
    const quizzes = stats.filter((s) => s.type === 'quiz' && s.firstpass >= 0);
    if (!quizzes.length) {
        return;
    }
    const tpl = tools.strings.heatmap_firsttry || 'first try {$a->pass}% of {$a->students}';
    const list = document.createElement('ul');
    list.className = 'gear-heatmap-quizzes list-unstyled mt-2 mb-0';
    quizzes.forEach((s) => {
        const item = document.createElement('li');
        item.textContent = s.title + ': ' + tpl
            .replace('{$a->pass}', String(s.firstpass))
            .replace('{$a->students}', String(s.students));
        list.appendChild(item);
    });
    summaryEl.appendChild(list);
};

/**
 * Render 3D heatmap halos and summary stats.
 *
 * @param {Object} tools SceneTools instance
 * @param {Array} stats Per-hotspot statistics
 */
export const renderHeatmap = (tools, stats) => {
    clearHeatmap(tools);
    const summaryEl = document.getElementById('gear-heatmap-summary-' + tools.viewer.cmid);
    if (!stats.length) {
        if (summaryEl) {
            summaryEl.textContent = tools.strings.heatmap_empty || '';
        }
        return;
    }
    let totalViews = 0;
    let totalAttempts = 0;
    const byId = new Map();
    stats.forEach((s) => {
        totalViews += s.views;
        totalAttempts += s.attempts;
        byId.set(Number(s.hotspotid), s);
    });
    (tools.viewer.hotspotMeshes || []).forEach((mesh) => {
        const st = byId.get(Number(mesh.userData.id));
        if (!st) {
            return;
        }
        let color = 0x10b981;
        if (st.attempts > 0) {
            if (st.errorrate >= 50) {
                color = 0xef4444;
            } else if (st.errorrate >= 20) {
                color = 0xf59e0b;
            }
        }
        const geom = new THREE.SphereGeometry(0.15, 16, 16);
        const mat = new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.48,
            depthWrite: false,
            depthTest: false,
        });
        const halo = new THREE.Mesh(geom, mat);
        halo.position.copy(mesh.position);
        halo.renderOrder = 999;
        halo.userData.isHeatmapHalo = true;
        tools.viewer.scene.add(halo);
        tools.heatmapHalos.push(halo);
    });
    if (summaryEl) {
        const tpl = tools.strings.heatmap_summary || 'Views: {$a->views} | Attempts: {$a->attempts}';
        summaryEl.textContent = tpl
            .replace('{$a->views}', String(totalViews))
            .replace('{$a->attempts}', String(totalAttempts));
        renderQuizDifficulty(tools, summaryEl, stats);
    }
};

/**
 * Toggle 3D Analytics Heatmap overlay for managers.
 *
 * @param {Object} tools SceneTools instance
 */
export const toggleHeatmap = async(tools) => {
    await tools.ensurePanelsRendered();
    tools.heatmapActive = !tools.heatmapActive;
    if (!tools.heatmapActive) {
        clearHeatmap(tools);
        if (tools.heatmapPanel) {
            tools.heatmapPanel.classList.add('d-none');
        }
        if (tools.heatmapBtn) {
            tools.heatmapBtn.classList.remove('active');
        }
        return;
    }
    tools.closeFloatingPanels('heatmap');
    if (tools.heatmapBtn) {
        tools.heatmapBtn.classList.add('active');
    }
    if (tools.heatmapPanel) {
        tools.heatmapPanel.classList.remove('d-none');
    }
    try {
        const [res] = await Promise.all(Ajax.call([{
            methodname: 'mod_gear_get_heatmap_data',
            args: {gearid: tools.viewer.gearId},
        }]));
        renderHeatmap(tools, res.hotspots || []);
    } catch (err) {
        Notification.exception(err);
    }
};

/**
 * Update Study Mode progress badge.
 *
 * @param {Object} tools SceneTools instance
 */
export const updateStudyProgress = (tools) => {
    const el = document.getElementById('gear-study-progress-' + tools.viewer.cmid);
    if (!el) {
        return;
    }
    const total = (tools.viewer.hotspotMeshes || []).filter((m) => m.userData.type !== 'teleport').length;
    el.textContent = `${tools.studyRevealed.size} / ${total}`;
};

/**
 * Toggle Student Study / Flashcard Mode.
 *
 * @param {Object} tools SceneTools instance
 */
export const toggleStudyMode = async(tools) => {
    await tools.ensurePanelsRendered();
    tools.studyActive = !tools.studyActive;
    if (tools.studyBtn) {
        tools.studyBtn.classList.toggle('active', tools.studyActive);
    }
    if (tools.studyBar) {
        tools.studyBar.classList.toggle('d-none', !tools.studyActive);
    }
    tools.viewer.container.classList.toggle('gear-study-mode', tools.studyActive);
    const labels = tools.viewer.container.querySelectorAll('.gear-hotspot-label');
    if (tools.studyActive) {
        tools.studyRevealed.clear();
        labels.forEach((lbl) => lbl.classList.add('gear-study-masked'));
        updateStudyProgress(tools);
    } else {
        labels.forEach((lbl) => lbl.classList.remove('gear-study-masked'));
    }
};

/**
 * Mark a hotspot as revealed in Study Mode and update progress.
 *
 * @param {Object} tools SceneTools instance
 * @param {number|string} hotspotId
 */
export const markStudyRevealed = (tools, hotspotId) => {
    if (!tools.studyActive) {
        return;
    }
    tools.studyRevealed.add(Number(hotspotId));
    updateStudyProgress(tools);
};

/**
 * Wire Heatmap, Study Mode, and Split View panel controls.
 *
 * @param {Object} tools SceneTools instance
 * @param {number} cmid
 */
export const wireHeatmapAndStudy = (tools, cmid) => {
    if (tools.heatmapPanel) {
        tools.heatmapPanel.querySelector('.gear-panel-close').addEventListener('click', () => {
            if (tools.heatmapActive) {
                toggleHeatmap(tools);
            }
        });
    }
    if (tools.studyBar) {
        tools.studyBar.querySelector('.gear-study-reset').addEventListener('click', () => {
            tools.studyRevealed.clear();
            updateStudyProgress(tools);
            tools.viewer.container.querySelectorAll('.gear-hotspot-label').forEach((lbl) => {
                lbl.classList.add('gear-study-masked');
            });
        });
        tools.studyBar.querySelector('.gear-study-exit').addEventListener('click', () => {
            if (tools.studyActive) {
                toggleStudyMode(tools);
            }
        });
    }
    if (tools.splitBar) {
        const slider = document.getElementById('gear-split-slider-' + cmid);
        if (slider) {
            slider.addEventListener('input', (e) => {
                tools.splitRatio = Math.max(0.1, Math.min(0.9, (parseFloat(e.target.value) || 50) / 100));
                if (tools.splitDivider) {
                    tools.splitDivider.style.left = (tools.splitRatio * 100) + '%';
                }
            });
        }
        tools.splitBar.querySelector('.gear-split-exit').addEventListener('click', () => {
            if (tools.splitActive) {
                tools.toggleSplitView();
            }
        });
    }
};

/**
 * Export a printable HTML / PDF Study Sheet with a 3D snapshot and unlocked hotspots.
 *
 * @param {Object} tools SceneTools instance
 */
export const exportStudySheet = async(tools) => {
    const renderer = tools.viewer.renderer;
    const scene = tools.viewer.scene;
    const camera = tools.viewer.camera;
    let snapshot = '';
    if (renderer && scene && camera) {
        renderer.render(scene, camera);
        snapshot = renderer.domElement.toDataURL('image/png');
    }
    const stripTags = (html) => {
        const doc = new DOMParser().parseFromString(html || '', 'text/html');
        return (doc.body.textContent || '').trim();
    };
    const items = (tools.viewer.hotspotMeshes || [])
        .filter((m) => m.userData.type !== 'teleport')
        .map((m, idx) => {
            const hs = m.userData;
            let cfg = {};
            if (hs.config) {
                try {
                    cfg = typeof hs.config === 'string' ? JSON.parse(hs.config) : hs.config;
                } catch (e) {
                    cfg = {};
                }
            }
            const options = Array.isArray(cfg.options) ? cfg.options : [];
            return {
                num: idx + 1,
                title: hs.title || '#' + hs.id,
                type: hs.type || 'info',
                text: stripTags(hs.content),
                has_options: options.length > 0, // eslint-disable-line camelcase
                options,
            };
        });
    const context = {
        title: tools.viewer.config?.name || document.title,
        generated: new Date().toISOString().slice(0, 10),
        snapshot,
        has_hotspots: items.length > 0, // eslint-disable-line camelcase
        hotspots: items,
    };
    try {
        const {html} = await Templates.renderForPromise('mod_gear/study_sheet', context);
        const win = window.open('', '_blank');
        if (win) {
            win.document.open();
            win.document.write(html);
            win.document.close();
        } else {
            const blob = new Blob([html], {type: 'text/html;charset=utf-8'});
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `gear-study-sheet-${tools.viewer.cmid}.html`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        }
    } catch (err) {
        Notification.exception(err);
    }
};

/**
 * Display computed model optimization stats in the Parts Inspector panel.
 *
 * @param {Object} tools SceneTools instance
 */
export const updateModelStatsDisplay = (tools) => {
    const el = document.getElementById('gear-model-stats-' + tools.viewer.cmid);
    if (!el || !tools.modelStats) {
        return;
    }
    const tpl = tools.strings.stats_summary || 'Meshes: {$a->meshes} | Triangles: {$a->tris} | Materials: {$a->mats}';
    el.textContent = tpl
        .replace('{$a->meshes}', String(tools.modelStats.meshes))
        .replace('{$a->tris}', tools.modelStats.triangles.toLocaleString())
        .replace('{$a->mats}', String(tools.modelStats.materials));
};

/**
 * Compute mesh, triangle, and material counts for the Optimization Breakdown.
 *
 * @param {Object} tools SceneTools instance
 */
export const computeModelStats = (tools) => {
    if (!tools.viewer.modelContainer) {
        return;
    }
    let meshes = 0;
    let triangles = 0;
    const materials = new Set();
    tools.viewer.modelContainer.traverse((obj) => {
        if (!obj.isMesh || !obj.geometry) {
            return;
        }
        meshes++;
        const geom = obj.geometry;
        if (geom.index) {
            triangles += Math.round(geom.index.count / 3);
        } else if (geom.attributes && geom.attributes.position) {
            triangles += Math.round(geom.attributes.position.count / 3);
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
            if (m) {
                materials.add(m.uuid);
            }
        });
    });
    tools.modelStats = {meshes, triangles, materials: materials.size};
    updateModelStatsDisplay(tools);
};

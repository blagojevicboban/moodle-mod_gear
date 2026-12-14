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
 * Animations, material variants and the guided tour of a GEAR scene.
 *
 * @module     mod_gear/extras
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'three';
import Ajax from 'core/ajax';
import Notification from 'core/notification';
import Str from 'core/str';
import ModalSaveCancel from 'core/modal_save_cancel';
import ModalEvents from 'core/modal_events';
import {escapeHtml, iconEl, prefersReducedMotion} from './dom';

const STRINGS = [
    'animation', 'animationspeed', 'animationtimeline', 'defaultssaved', 'materialvariant', 'pauseanimation', 'playanimation',
    'savedefaults',
    'tour', 'touradd', 'tourauto', 'tourcapture', 'tourclose', 'tourdelete', 'tourdeleteconfirm', 'touredit',
    'tourempty', 'tournext', 'tourprevious',
    'tourmovedown', 'tourmoveup', 'tourstep', 'tourtext', 'tourtitle', 'variantdefault', 'tourhotspot', 'tourclip',
    'tourvariant', 'tournone', 'tourlist', 'tournarration', 'tournarrationerror', 'tournarrationrecord',
    'tournarrationremove', 'tournarrationstop', 'tournarrationupload',
];
const SPEEDS = [0.25, 0.5, 1, 1.5, 2];
const TOUR_MS = 900;

/**
 * Plays the animations of the loaded models, switches material variants and runs the guided tour.
 */
export default class SceneExtras {
    /**
     * Constructor.
     *
     * @param {Object} viewer The GearViewer that owns the scene (camera, controls, container, config, gearid, canManage)
     */
    constructor(viewer) {
        this.viewer = viewer;
        this.mixers = [];
        this.actions = new Map(); // Clip name -> actions (one per model that has the clip).
        this.variantNames = [];
        this.variantMeshes = []; // Entries {mesh, base, mappings, parser}.
        this.materialCache = new Map();
        this.playing = false;
        this.speed = 1;
        this.tour = Array.isArray(viewer.config.tour) ? viewer.config.tour.slice() : [];
        this.tourIndex = -1;
        this.flight = null;
        this.strings = {};
        this.panel = null;
    }

    /**
     * Register a loaded glTF: collect its animation clips and material variants.
     *
     * @param {Object} gltf Result of GLTFLoader
     * @param {THREE.Object3D} object The scene that was added to the viewer
     */
    addModel(gltf, object) {
        if (gltf.animations && gltf.animations.length) {
            const mixer = new THREE.AnimationMixer(object);
            this.mixers.push(mixer);
            gltf.animations.forEach((clip) => {
                const list = this.actions.get(clip.name) || [];
                list.push(mixer.clipAction(clip));
                this.actions.set(clip.name, list);
            });
        }
        this.collectVariants(gltf, object);
    }

    /**
     * Read the KHR_materials_variants extension of a glTF file.
     *
     * @param {Object} gltf Result of GLTFLoader
     * @param {THREE.Object3D} object The loaded scene
     */
    collectVariants(gltf, object) {
        const json = gltf.parser && gltf.parser.json;
        const names = json && json.extensions && json.extensions.KHR_materials_variants
            ? json.extensions.KHR_materials_variants.variants : null;
        if (!names || !names.length) {
            return;
        }
        const offset = this.variantNames.length;
        names.forEach((variant) => this.variantNames.push(variant.name));
        object.traverse((mesh) => {
            const association = mesh.isMesh ? gltf.parser.associations.get(mesh) : null;
            if (!association || association.meshes === undefined) {
                return;
            }
            const primitive = json.meshes[association.meshes].primitives[association.primitives || 0];
            const extension = primitive && primitive.extensions ? primitive.extensions.KHR_materials_variants : null;
            if (extension && extension.mappings) {
                this.variantMeshes.push({
                    mesh,
                    base: mesh.material,
                    offset,
                    mappings: extension.mappings,
                    parser: gltf.parser,
                });
            }
        });
    }

    /**
     * Build the controls once all models are loaded and apply the saved defaults.
     */
    async ready() {
        const keys = await Str.get_strings(STRINGS.map((key) => ({key, component: 'mod_gear'})));
        STRINGS.forEach((key, i) => {
            this.strings[key] = keys[i];
        });
        const hasTour = this.tour.length > 0 || this.viewer.canManage;
        if (!this.actions.size && !this.variantNames.length && !hasTour) {
            return;
        }
        this.buildPanel(hasTour);

        const saved = this.viewer.config.animation || {};
        if (this.actions.size) {
            this.speed = SPEEDS.includes(Number(saved.speed)) ? Number(saved.speed) : 1;
            this.speedSelect.value = String(this.speed);
            if (saved.clip && this.actions.has(saved.clip)) {
                this.clipSelect.value = saved.clip;
            }
            this.selectClip(this.clipSelect.value);
            if (saved.autoplay && !prefersReducedMotion()) {
                this.setPlaying(true);
            }
        }
        const variant = this.variantNames.indexOf(this.viewer.config.variant);
        if (variant >= 0) {
            this.variantSelect.value = String(variant);
            await this.selectVariant(variant);
        }
    }

    /**
     * Create the animation, variant and tour controls inside the viewer.
     *
     * @param {boolean} hasTour Whether the tour button is shown
     */
    buildPanel(hasTour) {
        const s = this.strings;
        const panel = this.el('div', 'gear-extras');
        this.panel = panel;

        if (this.actions.size) {
            const row = this.el('div', 'gear-extras-row');
            const clips = Array.from(this.actions.keys()).map((name, i) => [name, name || '#' + (i + 1)]);
            this.clipSelect = this.select(row, s.animation, clips);
            this.playButton = this.el('button', 'btn btn-sm btn-light');
            this.playButton.appendChild(iconEl('fa fa-play'));
            this.playButton.type = 'button';
            this.playButton.setAttribute('aria-pressed', 'false');
            this.playButton.title = s.playanimation;
            this.playButton.setAttribute('aria-label', s.playanimation);
            this.playButton.addEventListener('click', () => this.setPlaying(!this.playing));
            row.appendChild(this.playButton);
            this.speedSelect = this.select(row, s.animationspeed, SPEEDS.map((v) => [String(v), v + '\u00d7']));
            this.speedSelect.value = '1';
            this.clipSelect.addEventListener('change', () => this.selectClip(this.clipSelect.value));
            this.speedSelect.addEventListener('change', () => {
                this.speed = Number(this.speedSelect.value);
                this.mixers.forEach((mixer) => {
                    mixer.timeScale = this.speed;
                });
            });
            panel.appendChild(row);

            const timelineRow = this.el('div', 'gear-extras-row gear-anim-timeline-row');
            this.scrubber = document.createElement('input');
            this.scrubber.type = 'range';
            this.scrubber.className = 'gear-anim-scrubber';
            this.scrubber.min = '0';
            this.scrubber.max = '1';
            this.scrubber.step = '0.001';
            this.scrubber.value = '0';
            this.scrubber.setAttribute('aria-label', s.animationtimeline);
            this.scrubber.title = s.animationtimeline;
            this.scrubber.addEventListener('input', () => {
                const dur = this.getDuration();
                if (dur > 0) {
                    this.seekTime(Number(this.scrubber.value) * dur, false);
                }
            });
            this.timeLabel = this.el('span', 'gear-anim-time', '00:00 / 00:00');
            timelineRow.append(this.scrubber, this.timeLabel);
            panel.appendChild(timelineRow);
        }
        if (this.variantNames.length) {
            const row = this.el('div', 'gear-extras-row');
            this.variantSelect = this.select(row, s.materialvariant,
                [['-1', s.variantdefault]].concat(this.variantNames.map((name, i) => [String(i), name])));
            this.variantSelect.addEventListener('change', () => this.selectVariant(Number(this.variantSelect.value)));
            panel.appendChild(row);
        }
        const row = this.el('div', 'gear-extras-row');
        if (hasTour) {
            const button = this.el('button', 'btn btn-sm btn-light');
            button.append(iconEl('fa fa-route'), document.createTextNode(' ' + s.tour));
            button.type = 'button';
            button.addEventListener('click', () => this.openTour());
            row.appendChild(button);
        }
        if (this.viewer.canManage && (this.actions.size || this.variantNames.length)) {
            const save = this.el('button', 'btn btn-sm btn-outline-light', s.savedefaults);
            save.type = 'button';
            save.addEventListener('click', () => this.saveDefaults());
            row.appendChild(save);
        }
        if (row.childNodes.length) {
            panel.appendChild(row);
        }
        this.viewer.container.appendChild(panel);
    }

    /**
     * Create an element.
     *
     * @param {string} tag Tag name
     * @param {string} className Classes
     * @param {string} [text] Text content
     * @returns {HTMLElement}
     */
    el(tag, className, text) {
        const node = document.createElement(tag);
        node.className = className;
        if (text) {
            node.textContent = text;
        }
        return node;
    }

    /**
     * Add a labelled select to a row.
     *
     * @param {HTMLElement} row Parent row
     * @param {string} label Accessible label
     * @param {Array} options List of [value, text]
     * @returns {HTMLSelectElement}
     */
    select(row, label, options) {
        const select = this.el('select', 'custom-select form-select form-select-sm gear-extras-select');
        select.setAttribute('aria-label', label);
        select.title = label;
        options.forEach(([value, text]) => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = text;
            select.appendChild(option);
        });
        row.appendChild(select);
        return select;
    }

    /**
     * Make a clip the current one (stops the previous clip).
     *
     * @param {string} name Clip name
     */
    selectClip(name) {
        const wasPlaying = this.playing;
        this.actions.forEach((list) => list.forEach((action) => action.stop()));
        this.currentClip = name;
        (this.actions.get(name) || []).forEach((action) => {
            action.reset();
            action.play();
            action.paused = !wasPlaying;
        });
        this.mixers.forEach((mixer) => {
            mixer.timeScale = this.speed;
        });
        if (!wasPlaying) {
            this.mixers.forEach((mixer) => mixer.update(0));
        }
        this.syncScrubberUI();
    }

    /**
     * Return all available animation clip names.
     *
     * @returns {string[]}
     */
    getClipNames() {
        return Array.from(this.actions.keys());
    }

    /**
     * Duration of the active animation clip in seconds.
     *
     * @returns {number}
     */
    getDuration() {
        const list = this.actions.get(this.currentClip);
        if (!list || !list.length) {
            return 0;
        }
        return list[0].getClip().duration || 0;
    }

    /**
     * Current playback time of the active animation clip in seconds.
     *
     * @returns {number}
     */
    getCurrentTime() {
        const list = this.actions.get(this.currentClip);
        if (!list || !list.length) {
            return 0;
        }
        const dur = this.getDuration();
        const raw = list[0].time || 0;
        return dur > 0 ? ((raw % dur) + dur) % dur : raw;
    }

    /**
     * Format seconds as MM:SS.d for the timeline readout.
     *
     * @param {number} seconds
     * @returns {string}
     */
    formatTime(seconds) {
        const s = Math.max(0, Number(seconds) || 0);
        const mins = Math.floor(s / 60);
        const secs = Math.floor(s % 60);
        const tenths = Math.floor((s - Math.floor(s)) * 10);
        return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0') + '.' + tenths;
    }

    /**
     * Synchronize the timeline slider and time readout with the active clip.
     */
    syncScrubberUI() {
        if (!this.scrubber || !this.timeLabel) {
            return;
        }
        const dur = this.getDuration();
        const cur = this.getCurrentTime();
        this.scrubber.value = dur > 0 ? String(Math.min(1, Math.max(0, cur / dur))) : '0';
        this.timeLabel.textContent = this.formatTime(cur) + ' / ' + this.formatTime(dur);
    }

    /**
     * Seek the active animation clip to a specific timestamp in seconds.
     *
     * @param {number} seconds Target timestamp
     * @param {boolean} [pauseAfter=false] Whether to pause playback after seeking
     */
    seekTime(seconds, pauseAfter = false) {
        const list = this.actions.get(this.currentClip);
        if (!list || !list.length) {
            return;
        }
        const dur = this.getDuration();
        const target = dur > 0 ? Math.min(dur, Math.max(0, Number(seconds) || 0)) : 0;
        list.forEach((action) => {
            const wasPaused = action.paused;
            action.paused = false;
            action.time = target;
            action.getMixer().update(0);
            action.paused = pauseAfter ? true : wasPaused;
        });
        if (pauseAfter) {
            this.setPlaying(false);
        }
        this.syncScrubberUI();
    }

    /**
     * Switch to a named animation clip and seek to the given timestamp (pausing on that frame).
     *
     * @param {string} clipName Clip name
     * @param {number} seconds Timestamp in seconds
     */
    seekTo(clipName, seconds) {
        if (!clipName || !this.actions.has(clipName)) {
            return;
        }
        if (this.currentClip !== clipName) {
            this.selectClip(clipName);
            if (this.clipSelect) {
                this.clipSelect.value = clipName;
            }
        }
        this.seekTime(seconds, true);
    }

    /**
     * Play or pause the current clip.
     *
     * @param {boolean} play True to play
     */
    setPlaying(play) {
        this.playing = play;
        (this.actions.get(this.currentClip) || []).forEach((action) => {
            action.paused = !play;
        });
        if (this.playButton) {
            const label = play ? this.strings.pauseanimation : this.strings.playanimation;
            this.playButton.replaceChildren(iconEl('fa fa-' + (play ? 'pause' : 'play')));
            this.playButton.title = label;
            this.playButton.setAttribute('aria-label', label);
            this.playButton.setAttribute('aria-pressed', play ? 'true' : 'false');
        }
    }

    /**
     * Show a material variant.
     *
     * @param {number} index Variant index, -1 for the materials of the model itself
     */
    async selectVariant(index) {
        for (const entry of this.variantMeshes) {
            const local = index - entry.offset;
            const mapping = index < 0 ? null : entry.mappings.find((m) => m.variants.includes(local));
            if (!mapping) {
                entry.mesh.material = entry.base;
                continue;
            }
            if (!this.materialCache.has(entry.parser)) {
                this.materialCache.set(entry.parser, new Map());
            }
            const cache = this.materialCache.get(entry.parser);
            if (!cache.has(mapping.material)) {
                cache.set(mapping.material, await entry.parser.getDependency('material', mapping.material));
            }
            entry.mesh.material = cache.get(mapping.material) || entry.base;
        }
    }

    /**
     * Advance the animations and the camera flight (called from the render loop).
     *
     * @param {number} delta Seconds since the last frame
     */
    update(delta) {
        if (this.playing) {
            this.mixers.forEach((mixer) => mixer.update(delta));
            this.syncScrubberUI();
        }
        if (this.flight) {
            const f = this.flight;
            f.elapsed += delta * 1000;
            const t = Math.min(1, f.elapsed / TOUR_MS);
            const e = t * t * (3 - 2 * t);
            this.viewer.camera.position.lerpVectors(f.fromPosition, f.toPosition, e);
            this.viewer.controls.target.lerpVectors(f.fromTarget, f.toTarget, e);
            this.viewer.controls.update();
            if (t >= 1) {
                this.flight = null;
            }
        }
    }

    /**
     * Save the clip, speed, autoplay and variant as the defaults of the activity.
     */
    saveDefaults() {
        Ajax.call([{
            methodname: 'mod_gear_save_scene_config',
            args: {
                gearid: this.viewer.gearid,
                animation: JSON.stringify({clip: this.currentClip || '', autoplay: this.playing, speed: this.speed}),
                variant: this.variantSelect && this.variantSelect.value !== '-1'
                    ? this.variantNames[Number(this.variantSelect.value)] : '',
            },
        }])[0].then(() => {
            this.viewer.config.animation = {clip: this.currentClip || '', autoplay: this.playing, speed: this.speed};
            Notification.addNotification({message: this.strings.defaultssaved, type: 'success'});
            return null;
        }).catch(Notification.exception);
    }

    /**
     * Open the guided tour panel at the first step.
     */
    openTour() {
        if (!this.tourPanel) {
            this.buildTourPanel();
        }
        this.tourPanel.hidden = false;
        this.tourIndex = this.tour.length ? 0 : -1;
        this.showStep(false);
        this.tourPanel.querySelector('.gear-tour-next').focus();
    }

    /**
     * Close the tour panel.
     */
    closeTour() {
        this.tourPanel.querySelector('.gear-tour-audio').pause();
        this.tourPanel.hidden = true;
        this.flight = null;
        this.panel.querySelector('button').focus();
    }

    /**
     * Create the panel with the step text and the navigation buttons.
     */
    buildTourPanel() {
        const s = this.strings;
        const panel = this.el('div', 'gear-tour');
        panel.setAttribute('role', 'region');
        panel.setAttribute('aria-label', s.tour);
        panel.hidden = true;
        const head = this.el('div', 'gear-tour-head');
        head.appendChild(this.el('strong', 'gear-tour-title'));
        const closeBtn = this.el('button', 'gear-tour-close close', '\u00d7');
        closeBtn.type = 'button';
        closeBtn.setAttribute('aria-label', s.tourclose);
        head.appendChild(closeBtn);

        const body = this.el('div', 'gear-tour-body');
        body.setAttribute('aria-live', 'polite');

        const nav = this.el('div', 'gear-tour-nav');
        const prevBtn = this.el('button', 'btn btn-sm btn-light gear-tour-prev', s.tourprevious);
        prevBtn.type = 'button';
        const nextBtn = this.el('button', 'btn btn-sm btn-primary gear-tour-next', s.tournext);
        nextBtn.type = 'button';
        nav.append(prevBtn, this.el('span', 'gear-tour-count'), nextBtn);

        const audio = this.el('audio', 'gear-tour-audio');
        audio.controls = true;
        audio.preload = 'none';
        audio.hidden = true;
        audio.setAttribute('aria-label', s.tournarration);

        panel.append(head, body, audio, nav);
        if (this.viewer.canManage) {
            const list = this.el('ol', 'gear-tour-list');
            list.setAttribute('aria-label', s.tourlist);
            this.wireTourList(list);
            panel.appendChild(list);
            const edit = this.el('div', 'gear-tour-edit');
            [
                ['add', s.touradd, 'plus'], ['edit', s.touredit, 'pen'], ['capture', s.tourcapture, 'camera'],
                ['auto', s.tourauto, 'magic'], ['delete', s.tourdelete, 'trash'],
                ['up', s.tourmoveup, 'arrow-up'], ['down', s.tourmovedown, 'arrow-down'],
            ].forEach(([action, label, icon]) => {
                const button = this.el('button', 'btn btn-sm btn-outline-light');
                button.appendChild(iconEl('fa fa-' + icon));
                button.type = 'button';
                button.dataset.action = action;
                button.title = label;
                button.setAttribute('aria-label', label);
                edit.appendChild(button);
            });
            panel.appendChild(edit);
            edit.addEventListener('click', (e) => {
                const button = e.target.closest('button');
                if (button) {
                    this.editAction(button.dataset.action);
                }
            });
        }
        panel.querySelector('.gear-tour-close').addEventListener('click', () => this.closeTour());
        panel.querySelector('.gear-tour-prev').addEventListener('click', () => this.go(-1));
        panel.querySelector('.gear-tour-next').addEventListener('click', () => this.go(1));
        panel.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                this.closeTour();
            }
        });
        this.viewer.controls.addEventListener('start', () => {
            this.flight = null;
        });
        this.viewer.container.appendChild(panel);
        this.tourPanel = panel;
    }

    /**
     * Move to the previous or next step.
     *
     * @param {number} direction -1 or 1
     */
    go(direction) {
        const next = this.tourIndex + direction;
        if (next >= 0 && next < this.tour.length) {
            this.tourIndex = next;
            this.showStep(true);
        }
    }

    /**
     * Show the current step and fly the camera to its view.
     *
     * @param {boolean} fly Whether to move the camera
     */
    async showStep(fly) {
        const panel = this.tourPanel;
        const step = this.tour[this.tourIndex];
        const total = this.tour.length;
        panel.querySelector('.gear-tour-title').textContent = step ? step.title : '';
        panel.querySelector('.gear-tour-body').textContent = step ? step.text : this.strings.tourempty;
        panel.querySelector('.gear-tour-count').textContent = step
            ? await Str.get_string('tourstep', 'mod_gear', {current: this.tourIndex + 1, total}) : '';
        panel.querySelector('.gear-tour-prev').disabled = !step || this.tourIndex === 0;
        panel.querySelector('.gear-tour-next').disabled = !step || this.tourIndex >= total - 1;
        const audio = panel.querySelector('.gear-tour-audio');
        audio.pause();
        if (step && step.audio && this.viewer.tourAudioUrl) {
            audio.src = this.viewer.tourAudioUrl + encodeURIComponent(step.audio);
            audio.hidden = false;
        } else {
            audio.removeAttribute('src');
            audio.hidden = true;
        }
        this.renderTourList();
        panel.querySelectorAll('.gear-tour-edit [data-action]').forEach((button) => {
            const a = button.dataset.action;
            const alwaysOn = a === 'add' || a === 'auto';
            button.disabled = !step && !alwaysOn ? true
                : (a === 'up' && this.tourIndex === 0) || (a === 'down' && this.tourIndex >= total - 1);
        });
        if (step && (fly || this.tourIndex === 0)) {
            this.flyTo(step);
            this.applyStepEffects(step);
        }
    }

    /**
     * Run what a step asks for besides moving the camera: play a clip, show a material variant, open a hotspot.
     *
     * @param {Object} step Tour step
     */
    async applyStepEffects(step) {
        if (step.clip && this.actions.has(step.clip)) {
            if (this.clipSelect) {
                this.clipSelect.value = step.clip;
            }
            this.selectClip(step.clip);
            this.setPlaying(!prefersReducedMotion());
        }
        const variant = this.variantNames.indexOf(step.variant);
        if (variant >= 0) {
            this.variantSelect.value = String(variant);
            await this.selectVariant(variant);
        }
        if (step.clipping && this.viewer.tools) {
            this.viewer.tools.setClipping(step.clipping);
        }
        if (typeof step.explodeFactor === 'number' && this.viewer.tools) {
            this.viewer.tools.setExplodeFactor(step.explodeFactor);
        }
        if (step.hotspot) {
            const mesh = (this.viewer.hotspotMeshes || []).find((m) => Number(m.userData.id) === Number(step.hotspot));
            // A hotspot that is still locked for this student is not in the scene, so the step simply skips it.
            if (mesh && mesh.userData.type !== 'teleport') {
                this.viewer.showHotspotPopup(mesh.userData);
            }
        }
    }

    /**
     * Hotspots of the scene that a tour step can open.
     *
     * @returns {Array} List of [id, title]
     */
    hotspotChoices() {
        return (this.viewer.hotspotMeshes || []).filter((m) => m.userData.type !== 'teleport')
            .map((m) => [String(m.userData.id), m.userData.title || '#' + m.userData.id]);
    }

    /**
     * Move the camera to the view of a step.
     *
     * @param {Object} step Tour step
     */
    flyTo(step) {
        const camera = this.viewer.camera;
        const controls = this.viewer.controls;
        const toPosition = new THREE.Vector3(...step.position);
        const toTarget = new THREE.Vector3(...step.target);
        if (prefersReducedMotion()) {
            camera.position.copy(toPosition);
            controls.target.copy(toTarget);
            controls.update();
            return;
        }
        this.flight = {
            elapsed: 0,
            fromPosition: camera.position.clone(),
            toPosition,
            fromTarget: controls.target.clone(),
            toTarget,
        };
    }

    /**
     * Handle one of the teacher's edit buttons.
     *
     * @param {string} action add, edit, delete, up or down
     */
    async editAction(action) {
        const i = this.tourIndex;
        if (action === 'add' || action === 'edit') {
            const existing = action === 'edit' ? this.tour[i] : null;
            const values = await this.askStep(existing);
            if (!values) {
                return;
            }
            if (existing) {
                Object.assign(existing, values);
            } else {
                // A new step remembers the current camera view and explode state.
                const view = this.captureCurrentView();
                this.tour.splice(i + 1, 0, {...values, ...view});
                this.tourIndex = i + 1;
            }
        } else if (action === 'capture') {
            if (!this.tour[i]) {
                return;
            }
            Object.assign(this.tour[i], this.captureCurrentView());
        } else if (action === 'auto') {
            const steps = this.buildAutoTourSteps();
            if (!steps.length) {
                return;
            }
            if (this.viewer.config && this.viewer.config.aiavailable) {
                await this.enrichTourWithAI(steps);
            }
            this.tour = steps;
            this.tourIndex = 0;
        } else if (action === 'delete') {
            try {
                await Notification.deleteCancelPromise(
                    this.strings.tourdelete, this.strings.tourdeleteconfirm, await Str.get_string('delete', 'core'));
            } catch (e) {
                return;
            }
            this.tour.splice(i, 1);
            this.tourIndex = Math.min(i, this.tour.length - 1);
        } else {
            const j = action === 'up' ? i - 1 : i + 1;
            [this.tour[i], this.tour[j]] = [this.tour[j], this.tour[i]];
            this.tourIndex = j;
        }
        await this.saveTour();
        this.showStep(false);
    }

    /**
     * Ask for the title and text of a step.
     *
     * @param {Object|null} step Existing step to edit
     * @returns {Promise<Object|null>} {title, text} or null when cancelled
     */
    async askStep(step) {
        const id = 'gear-tour-' + this.viewer.cmid;
        const s = this.strings;
        const modal = await ModalSaveCancel.create({
            title: step ? s.touredit : s.touradd,
            body: '<div class="mb-3"><label class="form-label" for="' + id + '-title">' + escapeHtml(s.tourtitle) + '</label>' +
                '<input type="text" class="form-control" maxlength="120" id="' + id + '-title" value="' +
                escapeHtml(step ? step.title : '') + '"></div>' +
                '<div class="mb-3"><label class="form-label" for="' + id + '-text">' + escapeHtml(s.tourtext) + '</label>' +
                '<textarea class="form-control" rows="4" maxlength="1000" id="' + id + '-text">' +
                escapeHtml(step ? step.text : '') + '</textarea></div>' +
                this.choiceField(id + '-hotspot', s.tourhotspot, this.hotspotChoices(), step ? step.hotspot : '') +
                this.choiceField(id + '-clip', s.tourclip, Array.from(this.actions.keys()).map((n) => [n, n]),
                    step ? step.clip : '') +
                this.choiceField(id + '-variant', s.tourvariant, this.variantNames.map((n) => [n, n]),
                    step ? step.variant : '') + this.narrationField(id),
            removeOnClose: true,
        });
        const root = modal.getRoot()[0];
        const narration = {audio: step && step.audio ? step.audio : ''};
        const stopRecording = this.wireNarration(root, id, narration);
        return new Promise((resolve) => {
            let values = null;
            modal.getRoot().on(ModalEvents.save, () => {
                values = {
                    title: root.querySelector('#' + id + '-title').value.trim(),
                    text: root.querySelector('#' + id + '-text').value.trim(),
                    hotspot: Number(root.querySelector('#' + id + '-hotspot')?.value || 0),
                    clip: root.querySelector('#' + id + '-clip')?.value || '',
                    variant: root.querySelector('#' + id + '-variant')?.value || '',
                    audio: narration.audio,
                };
            });
            modal.getRoot().on(ModalEvents.hidden, () => {
                stopRecording();
                resolve(values);
            });
            modal.getRoot().on(ModalEvents.shown, () => root.querySelector('#' + id + '-title').focus());
            modal.show();
        });
    }

    /**
     * The narration part of the step form: player, record, upload and remove.
     *
     * @param {string} id Prefix of the element ids
     * @returns {string} HTML
     */
    narrationField(id) {
        const s = this.strings;
        const record = typeof MediaRecorder !== 'undefined' && navigator.mediaDevices
            ? '<button type="button" class="btn btn-sm btn-outline-secondary mr-2" id="' + id + '-rec">' +
                escapeHtml(s.tournarrationrecord) + '</button>' : '';
        return '<fieldset class="mb-3"><legend class="form-label h6">' + escapeHtml(s.tournarration) + '</legend>' +
            '<audio controls preload="none" class="d-block w-100 mb-2" id="' + id + '-audio" hidden></audio>' +
            '<div class="d-flex flex-wrap align-items-center">' + record +
            '<label class="btn btn-sm btn-outline-secondary mr-2 mb-0" for="' + id + '-file">' +
            escapeHtml(s.tournarrationupload) + '</label>' +
            '<input type="file" class="sr-only" accept="audio/*" id="' + id + '-file">' +
            '<button type="button" class="btn btn-sm btn-outline-danger" id="' + id + '-remove">' +
            escapeHtml(s.tournarrationremove) + '</button></div>' +
            '<div class="small mt-1" role="status" id="' + id + '-status"></div></fieldset>';
    }

    /**
     * Make the narration controls of the step form work.
     *
     * @param {HTMLElement} root Modal root
     * @param {string} id Prefix of the element ids
     * @param {Object} state Object whose audio property holds the file name
     * @returns {Function} Call it when the form closes, it stops a recording that is still running
     */
    wireNarration(root, id, state) {
        const s = this.strings;
        const audio = root.querySelector('#' + id + '-audio');
        const status = root.querySelector('#' + id + '-status');
        const recBtn = root.querySelector('#' + id + '-rec');
        const removeBtn = root.querySelector('#' + id + '-remove');
        const refresh = () => {
            if (state.audio && this.viewer.tourAudioUrl) {
                audio.src = this.viewer.tourAudioUrl + encodeURIComponent(state.audio);
                audio.hidden = false;
            } else {
                audio.removeAttribute('src');
                audio.hidden = true;
            }
            removeBtn.disabled = !state.audio;
        };
        const send = async(blob, name) => {
            const data = new FormData();
            data.append('file', blob, name);
            try {
                const url = M.cfg.wwwroot + '/mod/gear/upload_tour_audio.php?cmid=' + this.viewer.cmid +
                    '&sesskey=' + M.cfg.sesskey;
                const reply = await (await fetch(url, {method: 'POST', body: data})).json();
                if (!reply.success) {
                    throw new Error(reply.message);
                }
                state.audio = reply.filename;
                status.textContent = '';
            } catch (e) {
                status.textContent = s.tournarrationerror + (e.message ? ' ' + e.message : '');
            }
            refresh();
        };
        refresh();
        removeBtn.addEventListener('click', () => {
            state.audio = '';
            refresh();
        });
        root.querySelector('#' + id + '-file').addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                send(file, file.name);
            }
        });
        if (!recBtn) {
            return () => null;
        }
        let recorder = null;
        recBtn.addEventListener('click', async() => {
            if (recorder) {
                recorder.stop();
                return;
            }
            try {
                const stream = await navigator.mediaDevices.getUserMedia({audio: true});
                const chunks = [];
                recorder = new MediaRecorder(stream);
                recorder.addEventListener('dataavailable', (e) => chunks.push(e.data));
                recorder.addEventListener('stop', () => {
                    stream.getTracks().forEach((track) => track.stop());
                    const type = recorder.mimeType || 'audio/webm';
                    recorder = null;
                    recBtn.textContent = s.tournarrationrecord;
                    send(new Blob(chunks, {type}), 'narration.' + (type.includes('ogg') ? 'ogg' : 'webm'));
                });
                recorder.start();
                recBtn.textContent = s.tournarrationstop;
            } catch (e) {
                status.textContent = s.tournarrationerror + ' ' + e.message;
            }
        });
        // A recording still running when the form closes must release the microphone.
        return () => recorder && recorder.stop();
    }

    /**
     * Fill the list of steps shown to teachers.
     */
    renderTourList() {
        const list = this.tourPanel.querySelector('.gear-tour-list');
        if (!list) {
            return;
        }
        list.replaceChildren(...this.tour.map((step, i) => {
            const item = this.el('li', 'gear-tour-list-item' + (i === this.tourIndex ? ' active' : ''));
            item.draggable = true;
            item.dataset.index = String(i);
            item.append(iconEl('fa fa-grip-vertical'), document.createTextNode(' ' + (step.title || '#' + (i + 1))));
            if (step.audio) {
                item.append(document.createTextNode(' '), iconEl('fa fa-microphone'));
            }
            return item;
        }));
    }

    /**
     * Let teachers jump to a step and drag steps into a new order.
     *
     * @param {HTMLElement} list The ol element
     */
    wireTourList(list) {
        let from = -1;
        list.addEventListener('click', (e) => {
            const item = e.target.closest('li');
            if (item) {
                this.tourIndex = Number(item.dataset.index);
                this.showStep(true);
            }
        });
        list.addEventListener('dragstart', (e) => {
            const item = e.target.closest('li');
            from = item ? Number(item.dataset.index) : -1;
            if (item) {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(from));
            }
        });
        list.addEventListener('dragover', (e) => {
            if (from >= 0) {
                e.preventDefault();
            }
        });
        list.addEventListener('drop', async(e) => {
            const item = e.target.closest('li');
            e.preventDefault();
            const to = item ? Number(item.dataset.index) : -1;
            if (from < 0 || to < 0 || to === from) {
                from = -1;
                return;
            }
            const [moved] = this.tour.splice(from, 1);
            this.tour.splice(to, 0, moved);
            this.tourIndex = to;
            from = -1;
            await this.saveTour();
            this.showStep(false);
        });
    }

    /**
     * A select with "none" and the given choices, or nothing when there are no choices.
     *
     * @param {string} id Element id
     * @param {string} label Label
     * @param {Array} choices List of [value, text]
     * @param {*} selected Selected value
     * @returns {string} HTML
     */
    choiceField(id, label, choices, selected) {
        if (!choices.length) {
            return '';
        }
        const options = [['', this.strings.tournone]].concat(choices).map(([value, text]) =>
            '<option value="' + escapeHtml(value) + '"' + (String(selected || '') === String(value) ? ' selected' : '') + '>' +
            escapeHtml(text) + '</option>').join('');
        return '<div class="mb-3"><label class="form-label" for="' + id + '">' + escapeHtml(label) + '</label>' +
            '<select class="form-control custom-select" id="' + id + '">' + options + '</select></div>';
    }

    /**
     * Capture the current camera position, target, and explode factor.
     *
     * @returns {Object} View snapshot
     */
    captureCurrentView() {
        const camera = this.viewer.camera;
        const target = this.viewer.controls.target;
        const round4 = (n) => Math.round(n * 1e4) / 1e4;
        const view = {
            position: [camera.position.x, camera.position.y, camera.position.z].map(round4),
            target: [target.x, target.y, target.z].map(round4),
        };
        if (this.viewer.tools && typeof this.viewer.tools.explodeFactor === 'number') {
            view.explodeFactor = this.viewer.tools.explodeFactor;
        }
        if (this.viewer.tools && this.viewer.tools.getClipping) {
            view.clipping = this.viewer.tools.getClipping();
        }
        return view;
    }

    /**
     * Generate tour steps from all non-teleport hotspots in the scene.
     *
     * @returns {Array} Tour steps
     */
    buildAutoTourSteps() {
        const meshes = (this.viewer.hotspotMeshes || []).filter((m) => m.userData.type !== 'teleport');
        const round4 = (n) => Math.round(n * 1e4) / 1e4;
        const center = this.viewer.tools && this.viewer.tools.modelBounds
            ? new THREE.Vector3(
                this.viewer.tools.modelBounds.center.x,
                this.viewer.tools.modelBounds.center.y,
                this.viewer.tools.modelBounds.center.z
            )
            : new THREE.Vector3(0, 0, 0);
        return meshes.map((m) => {
            const hp = m.position.clone();
            const dir = hp.clone().sub(center);
            if (dir.lengthSq() < 0.001) {
                dir.set(0, 0.4, 1);
            }
            dir.normalize();
            const camPos = hp.clone().addScaledVector(dir, 1.8).add(new THREE.Vector3(0, 0.35, 0));
            return {
                title: m.userData.title || '#' + m.userData.id,
                text: (m.userData.content || '').replace(/<[^>]+>/g, '').slice(0, 200),
                hotspot: String(m.userData.id),
                position: [camPos.x, camPos.y, camPos.z].map(round4),
                target: [hp.x, hp.y, hp.z].map(round4),
            };
        });
    }

    /**
     * Enrich auto-generated tour steps with short Moodle AI narration when available.
     *
     * @param {Array} steps Tour steps to enrich in place
     */
    async enrichTourWithAI(steps) {
        for (const step of steps) {
            try {
                const res = await Ajax.call([{
                    methodname: 'mod_gear_generate_content',
                    args: {
                        gearid: this.viewer.gearid,
                        prompt: `Write a concise 2-sentence educational tour narration for "${step.title}".`,
                        type: 'info',
                    },
                }])[0];
                if (res && res.content) {
                    step.text = res.content.replace(/<[^>]+>/g, '').trim().slice(0, 280);
                }
            } catch {
                // Keep original hotspot text if AI generation fails or is unavailable.
            }
        }
    }

    /**
     * Save the tour steps.
     *
     * @returns {Promise}
     */
    saveTour() {
        return Ajax.call([{
            methodname: 'mod_gear_save_scene_config',
            args: {gearid: this.viewer.gearid, tour: JSON.stringify(this.tour)},
        }])[0].catch(Notification.exception);
    }

    /**
     * Release the mixers and panels.
     */
    destroy() {
        this.mixers.forEach((mixer) => mixer.stopAllAction());
        this.flight = null;
    }
}

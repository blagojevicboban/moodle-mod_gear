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
 * GEAR Viewer - Main JavaScript module for 3D/AR/VR viewing.
 *
 * @module     mod_gear/viewer-lazy
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// Three.js ES module imports (bundled via Rollup for Moodle AMD compatibility).
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {TransformControls} from 'three/examples/jsm/controls/TransformControls.js';

// Moodle AMD dependencies (external - loaded via RequireJS at runtime).
import Ajax from 'core/ajax';
import Notification from 'core/notification';
import Str from 'core/str';
import Templates from 'core/templates';
import SceneExtras from './extras';
import SceneTools from './tools';
import {showHelpModal, showLeaderboardModal} from './modals';
import * as xr from './xr';
import hotspotsUi from './hotspots_ui';
import loader from './loader';

    /**
     * GEAR Viewer class.
     */
    class GearViewer {
        /**
         * Constructor.
         *
         * @param {Object} options Configuration options
         */
        constructor(options) {
            this.cmid = options.cmid;
            this.gearid = options.gearid;
            this.config = options.config || {};
            // Hotspot feature flags from scene config.
            if (this.config.hotspots && typeof this.config.hotspots.enabled !== 'undefined') {
                this.hotspotsEnabled = !!this.config.hotspots.enabled;
            } else {
                this.hotspotsEnabled = true;
            }
            this.hotspotsEditable = (this.config.hotspots && !!this.config.hotspots.edit) || false;
            this.hotspotScale = (this.config.camera && this.config.camera.hotspotScale) || 1.5;
            this.hotspotColor = (this.config.camera && this.config.camera.hotspotColor) || '#6366f1';
            this.arEnabled = options.ar_enabled || false;
            this.vrEnabled = options.vr_enabled || false;
            this.modelsData = [];
            this.hotspotsData = [];
            this.hotspotsData = [];
            this.canManage = options.canmanage || false;
            this.userid = options.userid || 0; // The current user ID for WebRTC
            this.peerjsUrl = options.peerjsurl || '';
            this.peerServer = options.peerserver || null;
            this.aiAvailable = !!options.aiavailable;
            this.dracoPath = options.dracopath || '';
            this.basisPath = options.basispath || '';
            this.usdzUrl = options.usdzurl || '';
            this.tourAudioUrl = options.touraudiourl;
            this.sceneName = options.name || '';

            this.container = document.getElementById('gear-viewer-' + this.cmid);
            this.canvas = document.getElementById('gear-canvas-' + this.cmid);

            this.isFullscreen = false;
            this.isAutoRotating = false;
            this.scene = null;
            this.camera = null;
            this.renderer = null;
            this.controls = null;
            this.model = null;
            this.models = []; // All loaded model objects (the first one is this.model).
            this.hotspotMeshes = [];
            this.raycaster = null;
            this.mouse = new THREE.Vector2();
            this.audioListener = null;
            this.modelContainer = new THREE.Group();
            this.extras = new SceneExtras(this);
            this.tools = new SceneTools(this);
            this.clock = new THREE.Clock();
            this.movingHotspotId = null; // Track hotspot being moved.
            this.tooltipElement = null; // Tooltip element for hover display.
            this.activeTooltipHotspot = null; // Track which hotspot tooltip is showing.

            this.init();
        }

        /**
         * Initialize the viewer.
         */
        async init() {
            try {
                this.pointLabel = await Str.get_string('point', 'mod_gear');
                await this.loadThreeJS();
                this.setupScene();
                this.setupControls();
                this.setupRaycaster();

                // Find out what WebXR can do before the AR and VR buttons are wired up.
                await this.checkWebXRSupport();
                this.setupEventListeners();
                await this.tools.init();

                // Wait for overlay UI to be added to DOM before proceeding
                await this.setupOverlay();

                // Fetch data from server to avoid large arguments in js_call_amd.
                await this.fetchSceneData();

                this.loadModels();
                if (this.hotspotsEnabled) {
                    this.loadHotspots();
                }
                this.animate();

                // Dispatch loaded event.
                var eventDetail = {cmid: this.cmid, gearid: this.gearid};
                document.dispatchEvent(new CustomEvent('gear:scene:loaded', {detail: eventDetail}));
            } catch (error) {
                Notification.exception(error);
            }
        }

        /**
         * Setup fallback UI for devices without WebXR support.
         */
        async setupFallbackUI() {
            return xr.setupFallbackUI(this);
        }

        /**
         * Detect iOS / iPadOS AR Quick Look support via <a rel="ar">.
         *
         * @returns {boolean}
         */
        supportsQuickLook() {
            return xr.supportsQuickLook();
        }

        /**
         * Check WebXR support and setup fallback if needed.
         */
        async checkWebXRSupport() {
            return xr.checkWebXRSupport(this);
        }

        /**
         * Fetch models and hotspots from the server.
         */
        async fetchSceneData() {
            try {
                const response = await Ajax.call([{
                    methodname: 'mod_gear_get_scene_data',
                    args: {gearid: this.gearid}
                }])[0];

                this.modelsData = response.models || [];
                this.hotspotsData = response.hotspots || [];

                // Parse position and config for hotspots.
                this.hotspotsData.forEach(h => {
                    if (typeof h.position === 'string') {
                        try {
 h.position = JSON.parse(h.position);
} catch (e) {
 h.position = {x: 0, y: 0, z: 0};
}
                    }
                    if (typeof h.config === 'string') {
                        try {
 h.config = JSON.parse(h.config);
} catch (e) {
 h.config = {};
}
                    }
                });
            } catch (error) {
                window.console.error('GEAR: Failed to fetch scene data', error);
                throw error;
            }
        }

        /**
         * Load Three.js library.
         * Three.js is loaded by PHP before AMD, so just verify it exists.
         */
        async loadThreeJS() {
            // Three.js is loaded via PHP $PAGE->requires->js() before this module.
            // Just wait for it to be available.
            if (typeof THREE === 'undefined') {
                // Wait a bit for scripts to load.
                await new Promise(resolve => setTimeout(resolve, 500));
            }
            if (typeof THREE === 'undefined') {
                throw new Error(await Str.get_string('loading', 'mod_gear') + ': Three.js not loaded. Please check view.php.');
            }
        }

        /**
         * Setup the Three.js scene.
         */
        setupScene() {
            var bgColor;
            var aspect;
            var camPos;

            // Create scene.
            this.scene = new THREE.Scene();

            // Set background color.
            bgColor = this.config.background || '#1a1a2e';
            this.scene.background = new THREE.Color(bgColor);

            // Create camera.
            aspect = this.container.clientWidth / this.container.clientHeight;
            this.camera = new THREE.PerspectiveCamera(75, aspect, 0.1, 1000);
            camPos = this.config.camera?.position || [0, 1.6, 3];
            this.camera.position.set(camPos[0], camPos[1], camPos[2]);

            // Create renderer optimized for performance.
            // Disable antialiasing on high-DPI screens since it is unnecessary and costly.
            var isLowDPI = (window.devicePixelRatio < 2);
            this.renderer = new THREE.WebGLRenderer({
                canvas: this.canvas,
                antialias: isLowDPI,
                alpha: true,
                powerPreference: 'high-performance'
            });
            this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
            // Cap the pixel ratio to 2 to prevent extreme performance hits on 3x-4x mobile screens.
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
            this.renderer.outputColorSpace = THREE.SRGBColorSpace;
            this.renderer.xr.enabled = true;

            // Framebuffer scaling in WebXR to maintain high FPS in VR/AR.
            if (this.renderer.xr.setFramebufferScaleFactor) {
                this.renderer.xr.setFramebufferScaleFactor(0.8);
            }

            // Create model container and add to scene.
            this.scene.add(this.modelContainer);

            // Audio Listener.
            this.audioListener = new THREE.AudioListener();
            this.camera.add(this.audioListener);

            // Add lighting.
            this.setupLighting();

            // Add resize handler (kept so that destroy() can remove it).
            this.resizeHandler = () => this.onResize();
            window.addEventListener('resize', this.resizeHandler);

            // Do not render while the tab is hidden or the canvas is scrolled out of view.
            this.pageVisible = !document.hidden;
            this.inViewport = true;
            this.visibilityHandler = () => {
                this.pageVisible = !document.hidden;
            };
            document.addEventListener('visibilitychange', this.visibilityHandler);
            if (window.IntersectionObserver) {
                this.viewObserver = new IntersectionObserver((entries) => {
                    this.inViewport = entries.some((entry) => entry.isIntersecting);
                });
                this.viewObserver.observe(this.container);
            }
            window.addEventListener('pagehide', () => this.destroy(), {once: true});
        }

        /**
         * Setup scene lighting.
         */
        setupLighting() {
            var preset = this.config.lighting || 'studio';
            var ambient;
            var keyLight;
            var fillLight;
            var rimLight;
            var sunLight;
            var skyLight;
            var spotLight;

            // Ambient light.
            ambient = new THREE.AmbientLight(0xffffff, 0.5);
            this.scene.add(ambient);

            switch (preset) {
                case 'studio':
                    // Key light.
                    keyLight = new THREE.DirectionalLight(0xffffff, 1);
                    keyLight.position.set(5, 5, 5);
                    this.scene.add(keyLight);

                    // Fill light.
                    fillLight = new THREE.DirectionalLight(0xffffff, 0.5);
                    fillLight.position.set(-5, 0, 5);
                    this.scene.add(fillLight);

                    // Rim light.
                    rimLight = new THREE.DirectionalLight(0xffffff, 0.3);
                    rimLight.position.set(0, 5, -5);
                    this.scene.add(rimLight);
                    break;

                case 'outdoor':
                    sunLight = new THREE.DirectionalLight(0xffffcc, 1.2);
                    sunLight.position.set(10, 10, 5);
                    this.scene.add(sunLight);

                    skyLight = new THREE.HemisphereLight(0x87ceeb, 0x3d5c5c, 0.6);
                    this.scene.add(skyLight);
                    break;

                case 'dark':
                    spotLight = new THREE.SpotLight(0xffffff, 0.8);
                    spotLight.position.set(0, 5, 0);
                    this.scene.add(spotLight);
                    break;
            }
        }

        /**
         * Setup orbit controls.
         */
        setupControls() {
            this.controls = new OrbitControls(this.camera, this.canvas);
            this.controls.enableDamping = true;
            this.controls.dampingFactor = 0.05;
            this.controls.screenSpacePanning = false;
            this.controls.minDistance = 0.5;
            this.controls.maxDistance = 50;
            this.controls.maxPolarAngle = Math.PI;

            if (this.canManage && typeof TransformControls !== 'undefined') {
                this.transformControl = new TransformControls(this.camera, this.renderer.domElement);
                this.transformControl.setMode('translate');
                this.transformControl.addEventListener('dragging-changed', (event) => {
                    this.controls.enabled = !event.value;
                    if (!event.value && this.movingHotspotId) {
                        if (this.transformControl.object) {
                            var pos = this.transformControl.object.position;
                            this.updateHotspotPosition(this.movingHotspotId, pos);
                        }
                    }
                });
                this.scene.add(this.transformControl);
            }
        }

        /**
         * Setup UI event listeners.
         */
        setupEventListeners() {
            var fullscreenBtn;
            var autorotateBtn;
            var arBtn;
            var vrBtn;

            // Fullscreen button.
            fullscreenBtn = document.getElementById('gear-fullscreen-' + this.cmid);
            if (fullscreenBtn) {
                fullscreenBtn.addEventListener('click', () => this.toggleFullscreen());
            }

            // Auto-rotate button.
            autorotateBtn = document.getElementById('gear-autorotate-' + this.cmid);
            if (autorotateBtn) {
                autorotateBtn.addEventListener('click', () => this.toggleAutoRotate());
            }

            // AR button.
            arBtn = document.getElementById('gear-ar-' + this.cmid);
            if (arBtn && this.arEnabled) {
                this.setupARButton(arBtn);
            }

            // VR button.
            vrBtn = document.getElementById('gear-vr-' + this.cmid);
            if (vrBtn && this.vrEnabled) {
                this.setupVRButton(vrBtn);
            }

            // Leaderboard button.
            var leaderBtn = document.getElementById('gear-leaderboard-' + this.cmid);
            if (leaderBtn) {
                leaderBtn.addEventListener('click', () => this.showLeaderboard());
            }

            // Save view button (from template).
            var saveBtn = document.getElementById('gear-saveview-' + this.cmid);
            if (saveBtn) {
                saveBtn.addEventListener('click', () => this.saveCurrentView());
            }

            // Export scene button.
            var exportBtn = document.getElementById('gear-export-scene-' + this.cmid);
            if (exportBtn) {
                exportBtn.addEventListener('click', () => {
                    window.location.href = M.cfg.wwwroot + '/mod/gear/export_scene.php?format=zip&cmid=' + this.cmid;
                });
            }

            // Import scene button.
            var importBtn = document.getElementById('gear-import-scene-' + this.cmid);
            var importInput = document.getElementById('gear-import-file-' + this.cmid);

            // AI Auto-Annotate button.
            var aiAnnotateBtn = document.getElementById('gear-ai-annotate-' + this.cmid);
            if (aiAnnotateBtn) {
                aiAnnotateBtn.addEventListener('click', () => this.autoAnnotateModel(aiAnnotateBtn));
            }
            if (importBtn && importInput) {
                importBtn.addEventListener('click', () => importInput.click());
                importInput.addEventListener('change', async() => {
                    if (!importInput.files || !importInput.files[0]) {
                        return;
                    }
                    const file = importInput.files[0];
                    const isPackage = /\.zip$/i.test(file.name);
                    try {
                        await Notification.saveCancelPromise(
                            await Str.get_string('confirm', 'core'),
                            await Str.get_string('import_scene_confirm', 'mod_gear'),
                            await Str.get_string('import_scene', 'mod_gear')
                        );
                    } catch {
                        importInput.value = '';
                        return;
                    }
                    if (isPackage) {
                        await this.importScenePackage(file);
                        importInput.value = '';
                        return;
                    }
                    const reader = new FileReader();
                    reader.onload = async(ev) => {
                        const jsonStr = ev.target.result;
                        try {
                            JSON.parse(jsonStr);
                        } catch {
                            Notification.alert(
                                await Str.get_string('error', 'core'),
                                await Str.get_string('import_scene_invalid', 'mod_gear')
                            );
                            importInput.value = '';
                            return;
                        }
                        Ajax.call([{
                            methodname: 'mod_gear_import_scene',
                            args: {
                                gearid: this.gearid,
                                scenedata: jsonStr,
                                mode: 'replace'
                            }
                        }])[0].then(async(res) => {
                            importInput.value = '';
                            if (res.success) {
                                Notification.addNotification({
                                    message: await Str.get_string('import_scene_success', 'mod_gear', res.count),
                                    type: 'success'
                                });
                                await this.reloadAllHotspots();
                            }
                            return null;
                        }).catch(Notification.exception);
                    };
                    reader.readAsText(file);
                });
            }

            // Hotspot scale slider.
            var scaleSlider = document.getElementById('gear-hotspot-scale-' + this.cmid);
            if (scaleSlider) {
                scaleSlider.value = this.hotspotScale;
                scaleSlider.addEventListener('input', (e) => {
                    this.hotspotScale = parseFloat(e.target.value);
                    this.updateHotspotsScale();
                });
            }

            // Hotspot color picker.
            var colorPicker = document.getElementById('gear-hotspot-color-' + this.cmid);
            if (colorPicker) {
                colorPicker.value = this.hotspotColor;
                colorPicker.addEventListener('input', (e) => {
                    this.hotspotColor = e.target.value;
                    this.updateHotspotsColor();
                });
            }

            // (Overlay controls are now awaited in init)

            // Initialize tooltips for control hints using native Bootstrap API.
            // We avoid jQuery's .tooltip() plugin as it may not be available in Moodle 4.x AMD context.
            try {
                document.querySelectorAll('.gear-help-hint, .gear-control-btn').forEach(function(el) {
                    if (window.bootstrap && window.bootstrap.Tooltip) {
                        new window.bootstrap.Tooltip(el, {trigger: 'click hover focus'});
                    }
                });
            } catch (e) {
                // Tooltip initialisation is non-critical; silently ignore failures.
                window.console.warn('GEAR: tooltip init failed', e);
            }
        }

        /**
         * Setup overlay controls (Hotspots & Leaderboard floating on scene).
         */
        async setupOverlay() {
            return Templates.render('mod_gear/overlay_controls', {
                cmid: this.cmid,
                canManage: this.canManage
            }).then((html, js) => {
                Templates.appendNodeContents(this.container, html, js);
                this.setupOverlayEventListeners();
                return null;
            }).catch(Notification.exception);
        }

        /**
         * Setup event listeners for the overlay controls.
         */
        setupOverlayEventListeners() {
            var overlay = document.getElementById('gear-scene-overlay-' + this.cmid);
            if (!overlay) {
 return;
}

            // Help button.
            var helpBtn = document.getElementById('gear-help-btn-' + this.cmid);
            if (helpBtn) {
                helpBtn.addEventListener('click', () => this.showHelp());
            }

            // Leaderboard button.
            var leaderBtn = document.getElementById('gear-leaderboard-btn-' + this.cmid);
            if (leaderBtn) {
                leaderBtn.addEventListener('click', () => this.showLeaderboard());
            }

            // Hotspots dropdown toggle.
            var hotspotsNav = document.getElementById('gear-hotspots-nav-' + this.cmid);
            if (hotspotsNav) {
                var toggle = hotspotsNav.querySelector('.dropdown-toggle');
                toggle.addEventListener('click', (e) => {
                    e.preventDefault();
                    hotspotsNav.classList.toggle('show');
                    hotspotsNav.querySelector('.dropdown-menu').classList.toggle('show');
                });

                // Close when clicking outside.
                document.addEventListener('click', (e) => {
                    if (!hotspotsNav.contains(e.target)) {
                        hotspotsNav.classList.remove('show');
                        hotspotsNav.querySelector('.dropdown-menu').classList.remove('show');
                    }
                });
            }
        }


        /**
         * Update all existing hotspots with current scale.
         */
        updateHotspotsScale() {
            if (!this.hotspotMeshes) {
 return;
}
            this.hotspotMeshes.forEach(mesh => {
                mesh.scale.set(this.hotspotScale, this.hotspotScale, this.hotspotScale);
            });
        }

        /**
         * Update all existing hotspots with current color.
         */
        updateHotspotsColor() {
            if (!this.hotspotMeshes) {
 return;
}
            const color = new THREE.Color(this.hotspotColor);
            this.hotspotMeshes.forEach(mesh => {
                // Audio hotspots have their own color logic but we can apply the general one
                // unless it is specifically overridden.
                mesh.material.color.copy(color);
            });
        }

        /**
         * Save current camera and model state.
         */
        async saveCurrentView() {
            const camPos = this.camera.position;
            const targetPos = this.controls.target;

            // 1. Save Camera Config (Scene level).
            const scenePromise = Ajax.call([{
                methodname: 'mod_gear_save_scene_config',
                args: {
                    gearid: this.gearid,
                    camera: JSON.stringify({
                        position: [camPos.x, camPos.y, camPos.z],
                        target: [targetPos.x, targetPos.y, targetPos.z],
                        hotspotScale: this.hotspotScale,
                        hotspotColor: this.hotspotColor,
                        explodeFactor: this.tools.explodeFactor,
                        envPreset: this.tools.envPreset,
                        clipping: {
                            enabled: this.tools.clippingActive,
                            axis: this.tools.clippingAxis,
                            offset: this.tools.clippingOffset,
                            inverted: this.tools.clippingInverted
                        }
                    })
                }
            }])[0];

            // 2. Save the transform of every model.
            const modelPromises = this.models.filter((object) => object.userData.modelId).map((object) => Ajax.call([{
                methodname: 'mod_gear_save_model_transform',
                args: {
                    id: object.userData.modelId,
                    position: JSON.stringify({x: object.position.x, y: object.position.y, z: object.position.z}),
                    rotation: JSON.stringify({x: object.rotation.x, y: object.rotation.y, z: object.rotation.z}),
                    scale: object.scale.x
                }
            }])[0]);

            Promise.all([scenePromise, ...modelPromises]).then(async() => {
                Notification.addNotification({
                    message: await Str.get_string('saveviewsuccess', 'mod_gear'),
                    type: 'success'
                });
                return null;
            }).catch(Notification.exception);
        }

        /**
         * Let the user click once on any 3D mesh in the scene and return its name.
         *
         * @param {Function} callback Receives mesh name or null on cancel
         */
        pickMeshFromScene(callback) {
            if (!this.canvas || !this.tools) {
                callback(null);
                return;
            }
            const prevCursor = this.canvas.style.cursor;
            this.canvas.style.cursor = 'crosshair';
            const onPick = (e) => {
                if (e.button !== 0) {
                    return;
                }
                const hit = this.tools.raycastModel(e);
                this.canvas.removeEventListener('pointerdown', onPick, true);
                this.canvas.style.cursor = prevCursor || 'default';
                if (hit && hit.object && hit.object.isMesh) {
                    e.stopPropagation();
                    callback(hit.object.name || '');
                } else {
                    callback(null);
                }
            };
            this.canvas.addEventListener('pointerdown', onPick, true);
        }

        /**
         * Let the user click a 3D point on the model for a pin-drop quiz.
         *
         * @param {Function} callback Receives THREE.Vector3 point or null on cancel
         */
        pickPointFromScene(callback) {
            if (!this.canvas || !this.tools) {
                callback(null);
                return;
            }
            const prevCursor = this.canvas.style.cursor;
            this.canvas.style.cursor = 'crosshair';
            const onPick = (e) => {
                if (e.button !== 0) {
                    return;
                }
                const hit = this.tools.raycastModel(e);
                this.canvas.removeEventListener('pointerdown', onPick, true);
                this.canvas.style.cursor = prevCursor || 'default';
                if (hit && hit.point) {
                    e.stopPropagation();
                    callback(hit.point.clone());
                } else {
                    callback(null);
                }
            };
            this.canvas.addEventListener('pointerdown', onPick, true);
        }

        /**
         * Attach a 3D leader line to a hotspot sphere when callout mode is enabled.
         *
         * @param {THREE.Mesh} sphere Hotspot sphere
         * @param {Object} config Parsed hotspot config
         */
        attachCalloutLine(sphere, config) {
            if (!config || !config.callout || !sphere) {
                return;
            }
            const geom = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(0, 0, 0),
                new THREE.Vector3(0, 0.35, 0),
                new THREE.Vector3(0.18, 0.48, 0),
            ]);
            const mat = new THREE.LineBasicMaterial({color: 0xf8fafc, transparent: true, opacity: 0.9});
            const line = new THREE.Line(geom, mat);
            const tipGeom = new THREE.SphereGeometry(0.025, 10, 10);
            const tipMat = new THREE.MeshBasicMaterial({color: 0x38bdf8});
            const tip = new THREE.Mesh(tipGeom, tipMat);
            tip.position.set(0.18, 0.48, 0);
            sphere.add(line);
            sphere.add(tip);
        }

        /**
         * Collect center coordinates of named meshes for AI Auto-Annotate.
         *
         * @returns {Map<string, Object>} Map of mesh name to {x, y, z}
         */
        async collectNamedPartCenters() {
            const aiAnnotate = await import('mod_gear/ai_annotate');
            return aiAnnotate.collectNamedPartCenters(this);
        }

        async saveAutoHotspotItem(item, pos) {
            const aiAnnotate = await import('mod_gear/ai_annotate');
            return aiAnnotate.saveAutoHotspotItem(this, item, pos);
        }

        async autoAnnotateModel(btn) {
            const aiAnnotate = await import('mod_gear/ai_annotate');
            return aiAnnotate.autoAnnotateModel(this, btn);
        }


        /**
         * Show Help modal.
         */
        /**
         * Show Help modal.
         */
        showHelp() {
            showHelpModal(this);
        }

        /**
         * Show Leaderboard modal.
         */
        showLeaderboard() {
            showLeaderboardModal(this);
        }

        /**
         * Setup AR button with WebXR check.
         *
         * @param {HTMLElement} button AR button element
         */
        async setupARButton(button) {
            return xr.setupARButton(this, button);
        }

        canOpenQuickLook() {
            return xr.supportsQuickLook();
        }

        openQuickLook() {
            return xr.launchQuickLookAR(this);
        }

        async setupVRButton(button) {
            return xr.setupVRButton(this, button);
        }

        /**
         * Animation loop.
         */
        animate() {
            this.renderer.setAnimationLoop(() => {
                const delta = this.clock.getDelta();
                if (!this.renderer.xr.isPresenting && (!this.pageVisible || !this.inViewport)) {
                    return;
                }
                if (this.isAutoRotating) {
                    this.modelContainer.rotation.y += 0.005;
                }

                this.extras.update(delta);
                this.controls.update();
                if (!this.tools?.renderSplitFrame()) {
                    this.renderer.render(this.scene, this.camera);
                }
            });
        }

        /**
         * Stop rendering and release listeners and GPU resources (called when the page is left).
         */
        destroy() {
            if (!this.renderer) {
                return;
            }
            this.renderer.setAnimationLoop(null);
            this.extras.destroy();
            this.tools.destroy();
            window.removeEventListener('resize', this.resizeHandler);
            document.removeEventListener('visibilitychange', this.visibilityHandler);
            if (this.viewObserver) {
                this.viewObserver.disconnect();
            }
            this.scene.traverse((obj) => {
                if (obj.geometry) {
                    obj.geometry.dispose();
                }
                if (obj.material) {
                    (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((m) => m.dispose());
                }
            });
            if (this.ktx2Loader) {
                this.ktx2Loader.dispose();
            }
            this.renderer.dispose();
            if (this.tooltipElement) {
                this.tooltipElement.remove();
                this.tooltipElement = null;
            }
        }

        /**
         * Announce a message to screen readers (polite live region, only used for keyboard navigation).
         *
         * @param {string} text Text to announce
         */
        announce(text) {
            if (!this.statusRegion) {
                this.statusRegion = document.createElement('div');
                this.statusRegion.className = 'visually-hidden';
                this.statusRegion.setAttribute('role', 'status');
                this.statusRegion.setAttribute('aria-live', 'polite');
                this.container.appendChild(this.statusRegion);
            }
            this.statusRegion.textContent = text;
        }

        /**
         * Handle window resize.
         */
        onResize() {
            var width = this.container.clientWidth;
            var height = this.container.clientHeight;

            this.camera.aspect = width / height;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(width, height);
        }

        /**
         * Toggle fullscreen mode.
         */
        toggleFullscreen() {
            var container = this.container.closest('.gear-viewer-container');
            var btn;
            var icon;

            container.classList.toggle('fullscreen');
            this.isFullscreen = !this.isFullscreen;

            btn = document.getElementById('gear-fullscreen-' + this.cmid);
            icon = btn.querySelector('i');
            icon.classList.toggle('fa-expand', !this.isFullscreen);
            icon.classList.toggle('fa-compress', this.isFullscreen);

            setTimeout(() => this.onResize(), 100);
        }

        /**
         * Toggle auto-rotation.
         */
        toggleAutoRotate() {
            var btn;

            this.isAutoRotating = !this.isAutoRotating;

            btn = document.getElementById('gear-autorotate-' + this.cmid);
            btn.classList.toggle('active', this.isAutoRotating);
        }

        /**
         * Start AR session (WebXR immersive-ar or iOS AR Quick Look USDZ fallback).
         */
        async startARSession() {
            return xr.startARSession(this);
        }

        async launchQuickLookAR() {
            return xr.launchQuickLookAR(this);
        }

        async startVRSession() {
            return xr.startVRSession(this);
        }

        /**
         * Track user events.
         *
         * @param {string} action Action name
         * @param {Object} data Additional data
         */
        trackEvent(action, data = {}) {
            Ajax.call([{
                methodname: 'mod_gear_track_event',
                args: {
                    gearid: this.gearid,
                    action: action,
                    data: JSON.stringify(data)
                }
            }]);
        }

        /**
         * Render hotspot list in the floating dropdown.
         */

        /**
         * Ask the teacher for the topic the AI assistant should write about.
         *
         * @returns {Promise<string>} The topic, or an empty string when the dialog was cancelled
         */
        async askAiTopic() {
            const aiAnnotate = await import('mod_gear/ai_annotate');
            return aiAnnotate.askAiTopic(this.cmid);
        }

        async generateContent(prompt, type) {
            const aiAnnotate = await import('mod_gear/ai_annotate');
            return aiAnnotate.generateContent(this.gearid, prompt, type);
        }
    }

    // Hotspot UI and model loading live in their own modules and are mixed into the viewer.
    Object.assign(GearViewer.prototype, hotspotsUi, loader);


/**
 * Report the seconds the student has the model in view: every 30 seconds while the tab is visible, and when the page is left.
 *
 * @param {GearViewer} viewer Viewer instance
 */
function trackViewTime(viewer) {
    if (viewer.viewTimeTracked) {
        return;
    }
    viewer.viewTimeTracked = true;
    let visibleSince = document.hidden ? null : Date.now();
    let pending = 0;
    const collect = () => {
        if (visibleSince !== null) {
            pending += Math.round((Date.now() - visibleSince) / 1000);
            visibleSince = Date.now();
        }
    };
    const flush = (leaving) => {
        collect();
        const seconds = Math.min(300, pending);
        if (seconds < 1) {
            return;
        }
        pending -= seconds;
        if (leaving && navigator.sendBeacon) {
            const url = M.cfg.wwwroot + '/lib/ajax/service.php?sesskey=' + M.cfg.sesskey + '&info=mod_gear_track_event';
            const args = {gearid: viewer.gearid, action: 'view_time', data: JSON.stringify({seconds})};
            navigator.sendBeacon(url, new Blob([JSON.stringify([{index: 0, methodname: 'mod_gear_track_event', args}])],
                {type: 'application/json'}));
            return;
        }
        viewer.trackEvent('view_time', {seconds});
    };
    setInterval(() => {
        if (!document.hidden) {
            flush(false);
        }
    }, 30000);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            flush(true);
            visibleSince = null;
        } else {
            visibleSince = Date.now();
        }
    });
}

/**
 * Initialize the GEAR viewer.
 *
 * @param {Object} options Configuration options
 */
function init(options) {
    var viewerInstance = new GearViewer(options);
    var sync = null;

    // UI listeners for collaboration (Voice & Chat).
    document.addEventListener('gear:scene:loaded', async(e) => {
        if (e.detail.cmid == options.cmid) {
            trackViewTime(viewerInstance);
            if (!options.collab) {
                // Collaborative mode is off: no shared session, no WebRTC, no chat; hide its controls.
                ['gear-voice-btn-', 'gear-chat-toggle-btn-', 'gear-chat-panel-'].forEach((prefix) => {
                    var el = document.getElementById(prefix + options.cmid);
                    if (el) {
                        el.style.display = 'none';
                    }
                });
                return;
            }
            // Collaboration (PeerJS, WebRTC) is a separate chunk, fetched only when the activity has it switched on.
            if (!sync) {
                const syncModule = await import('mod_gear/sync');
                sync = new syncModule.default(viewerInstance);
            }
            sync.start();

            // Voice chat button listener.
            var voiceBtn = document.getElementById('gear-voice-btn-' + options.cmid);
            if (voiceBtn) {
                voiceBtn.addEventListener('click', () => {
                    sync.joinVoiceChat();
                });
            }

            // Chat UI listeners.
            var chatToggleBtn = document.getElementById('gear-chat-toggle-btn-' + options.cmid);
            var chatPanel = document.getElementById('gear-chat-panel-' + options.cmid);
            var chatCloseBtn = document.getElementById('gear-chat-close-' + options.cmid);
            var chatInput = document.getElementById('gear-chat-input-' + options.cmid);
            var chatSend = document.getElementById('gear-chat-send-' + options.cmid);

            if (chatToggleBtn && chatPanel) {
                chatToggleBtn.addEventListener('click', () => {
                    chatPanel.classList.toggle('d-none');
                    if (!chatPanel.classList.contains('d-none')) {
                        chatInput.focus();
                    }
                });
                chatCloseBtn.addEventListener('click', () => {
                    chatPanel.classList.add('d-none');
                });

                chatSend.addEventListener('click', () => {
                    if (chatInput.value.trim() !== '') {
                        sync.sendChatMessage(chatInput.value.trim());
                        chatInput.value = '';
                    }
                });
                chatInput.addEventListener('keypress', (e) => {
                    if (e.key === 'Enter' && chatInput.value.trim() !== '') {
                        sync.sendChatMessage(chatInput.value.trim());
                        chatInput.value = '';
                    }
                });
            }
        }
    });
}

// Export module for Moodle AMD (Rollup will convert to AMD format).
export default {
    init: init
};

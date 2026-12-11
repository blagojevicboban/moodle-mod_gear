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

/**
 * GEAR model loading: glTF/Draco/KTX2/Meshopt loader setup, progress overlay, auto-framing.
 *
 * @module     mod_gear/loader
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/examples/jsm/loaders/DRACOLoader.js';
import {KTX2Loader} from 'three/examples/jsm/loaders/KTX2Loader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import Notification from 'core/notification';
import Str from 'core/str';

// Above this many triangles the scene is rendered at pixel ratio 1; above the second limit the teacher is warned.
const HEAVY_TRIANGLES = 500000;
const WARN_TRIANGLES = 1000000;

/**
 * Methods mixed into GearViewer.prototype (they use the viewer as this).
 */
export default {
    /**
     * Load 3D models from config data.
     */
    async loadModels() {
        try {
            if (this.modelsData && this.modelsData.length > 0) {
                const loader = this.createGltfLoader();
                const total = this.modelsData.length;

                for (let index = 0; index < total; index++) {
                    const modelData = this.modelsData[index];
                    const gltf = await new Promise((resolve, reject) => {
                        loader.load(modelData.url, resolve, (event) => this.showLoadProgress(index, total, event), reject);
                    });
                    const object = this.prepareModel(gltf.scene, modelData);
                    this.modelContainer.add(object);
                    this.extras.addModel(gltf, object);
                    this.models.push(object);
                    if (!this.model) {
                        this.model = object;
                    }
                }

                // If scene config has saved camera, use it, otherwise center on everything that was loaded.
                if (this.config.camera && this.config.camera.position) {
                    const cp = this.config.camera.position;
                    const ct = this.config.camera.target || [0, 0, 0];
                    this.camera.position.set(cp[0], cp[1], cp[2]);
                    this.controls.target.set(ct[0], ct[1], ct[2]);
                    this.controls.update();
                } else {
                    this.centerCameraOnModel(this.modelContainer);
                }

                // Animations, material variants and the guided tour.
                await this.extras.ready();
                this.tools.onModelsLoaded();
                await this.adaptToModelSize();

                // Mark as loaded.
                this.container.classList.add('loaded');
            } else {
                // No models uploaded yet - show placeholder.
                this.addPlaceholderModel();
                this.container.classList.add('loaded');
            }
        } catch (error) {
            // Error loading model - say so instead of silently showing a placeholder.
            window.console.error('GEAR: Error loading model:', error);
            this.addPlaceholderModel();
            this.container.classList.add('loaded');
            this.announce(await Str.get_string('modelloaderror', 'mod_gear'));
            Notification.addNotification({
                message: await Str.get_string('modelloaderror', 'mod_gear'),
                type: 'error'
            });
        }
    },

    /**
     * A glTF loader that also reads Draco and Meshopt compressed models (decoders are self-hosted).
     *
     * @returns {GLTFLoader}
     */
    createGltfLoader() {
        const loader = new GLTFLoader();
        if (this.dracoPath) {
            const draco = new DRACOLoader();
            draco.setDecoderPath(this.dracoPath);
            loader.setDRACOLoader(draco);
        }
        if (this.basisPath) {
            // KTX2 (Basis Universal) textures: the transcoder picks the format that this GPU supports.
            this.ktx2Loader = new KTX2Loader();
            this.ktx2Loader.setTranscoderPath(this.basisPath);
            this.ktx2Loader.detectSupport(this.renderer);
            loader.setKTX2Loader(this.ktx2Loader);
        }
        loader.setMeshoptDecoder(MeshoptDecoder);
        return loader;
    },

    /**
     * Upload a scene package (zip) to the server, which replaces the models and hotspots, then reload the page.
     *
     * @param {File} file The zip package
     */
    async importScenePackage(file) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('sesskey', M.cfg.sesskey);
        try {
            const resp = await fetch(M.cfg.wwwroot + '/mod/gear/import_package.php?cmid=' + this.cmid, {
                method: 'POST',
                body: formData,
            });
            const result = await resp.json();
            if (!result.success) {
                Notification.alert(await Str.get_string('error', 'core'), result.message || '');
                return;
            }
            Notification.addNotification({
                message: await Str.get_string('import_package_success', 'mod_gear', result.count),
                type: 'success',
            });
            window.location.reload();
        } catch (e) {
            Notification.exception(e);
        }
    },

    /**
     * Lower the render resolution for heavy models and phones, and tell the teacher when a model is too heavy.
     */
    async adaptToModelSize() {
        let triangles = 0;
        this.modelContainer.traverse((object) => {
            if (object.isMesh && object.geometry) {
                const geometry = object.geometry;
                triangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
            }
        });
        this.triangleCount = Math.round(triangles);
        const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
        let ratio = Math.min(window.devicePixelRatio, touch ? 1.5 : 2);
        if (triangles > HEAVY_TRIANGLES) {
            ratio = Math.min(ratio, 1);
        }
        this.renderer.setPixelRatio(ratio);
        if (this.canManage && triangles > WARN_TRIANGLES) {
            Notification.addNotification({
                message: await Str.get_string('modeltoolarge', 'mod_gear', this.triangleCount.toLocaleString()),
                type: 'warning'
            });
        }
    },

    /**
     * Show the loading progress in the loading overlay.
     *
     * @param {number} index Index of the model that is loading
     * @param {number} total Number of models
     * @param {ProgressEvent} event Progress event
     */
    showLoadProgress(index, total, event) {
        const label = this.container.querySelector('.gear-loading p');
        if (!label || !event.lengthComputable) {
            return;
        }
        const done = (index + event.loaded / event.total) / total;
        label.textContent = Math.round(done * 100) + '%';
    },

    /**
     * Apply the saved orientation, position, rotation and scale of a model.
     *
     * @param {THREE.Object3D} object The loaded scene
     * @param {Object} modelData Model record
     * @returns {THREE.Object3D}
     */
    prepareModel(object, modelData) {
        // Fix model orientation - rotate 180 degrees on X axis to make the model upright (glTF coordinate system).
        object.rotation.x = Math.PI;
        object.userData.modelId = modelData.id;

        const parse = (value) => {
            try {
                return typeof value === 'string' ? JSON.parse(value) : value;
            } catch (e) {
                window.console.warn('GEAR: Failed to parse model transform', e);
                return null;
            }
        };
        const p = modelData.position ? parse(modelData.position) : null;
        if (p) {
            object.position.set(p.x, p.y, p.z);
        }
        const r = modelData.rotation ? parse(modelData.rotation) : null;
        if (r) {
            object.rotation.set(r.x, r.y, r.z);
        }
        object.scale.setScalar(modelData.scale ? parseFloat(modelData.scale) : 1);
        return object;
    },

    /**
     * Add a placeholder model for testing.
     */
    addPlaceholderModel() {
        var geometry = new THREE.BoxGeometry(1, 1, 1);
        var material = new THREE.MeshStandardMaterial({
            color: 0x4a90d9,
            metalness: 0.3,
            roughness: 0.4
        });
        this.model = new THREE.Mesh(geometry, material);
        this.models = [this.model];
        this.modelContainer.add(this.model);
    },

    /**
     * Center camera on loaded model.
     *
     * @param {Object} model The model to center on
     */
    centerCameraOnModel(model) {
        var box = new THREE.Box3().setFromObject(model);
        var center = box.getCenter(new THREE.Vector3());
        var size = box.getSize(new THREE.Vector3());

        var maxDim = Math.max(size.x, size.y, size.z);
        var fov = this.camera.fov * (Math.PI / 180);
        var cameraZ = Math.abs(maxDim / 2 / Math.tan(fov / 2));
        cameraZ *= 1.5; // Add some padding.

        this.camera.position.set(center.x, center.y, center.z + cameraZ);
        this.controls.target.copy(center);
        this.controls.update();
    }
};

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
 * Small display-only GEAR viewer for other plugins (filter_gear, tiny_gear, qtype_gear): orbit, animation and picking
 * of model parts, without hotspots, tools, collaboration or XR. It shares the Three.js build (mod_gear/three-lazy).
 *
 * @module     mod_gear/embed
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/examples/jsm/loaders/DRACOLoader.js';
import {KTX2Loader} from 'three/examples/jsm/loaders/KTX2Loader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const HIGHLIGHT = 0x22c55e;

/**
 * URL of a model that ships with mod_gear (assets/library/<file>).
 *
 * @param {string} file File name, for example mechanical_gearbox.glb
 * @returns {string}
 */
export const libraryUrl = (file) => M.cfg.wwwroot + '/mod/gear/assets/library/' + encodeURIComponent(file);

/**
 * Name of the part that a mesh belongs to: its own name, or the nearest named ancestor.
 *
 * @param {THREE.Object3D} object A mesh
 * @returns {string}
 */
const partName = (object) => {
    let current = object;
    while (current) {
        if (current.name && !/^(Scene|Object3D|Group|RootNode|Sketchfab_model)$/i.test(current.name)) {
            return current.name;
        }
        current = current.parent;
    }
    return '';
};

/**
 * Create a glTF loader that also reads Draco, KTX2 and Meshopt models (decoders are fetched only when a model uses them).
 *
 * @param {THREE.WebGLRenderer} renderer Renderer (KTX2 needs it to detect GPU support)
 * @returns {GLTFLoader}
 */
const createLoader = (renderer) => {
    const loader = new GLTFLoader();
    const base = M.cfg.wwwroot + '/mod/gear/vendorjs/';
    const draco = new DRACOLoader();
    draco.setDecoderPath(base + 'draco/');
    loader.setDRACOLoader(draco);
    const ktx2 = new KTX2Loader();
    ktx2.setTranscoderPath(base + 'basis/');
    ktx2.detectSupport(renderer);
    loader.setKTX2Loader(ktx2);
    loader.setMeshoptDecoder(MeshoptDecoder);
    return loader;
};

/**
 * Mount a viewer in a container.
 *
 * @param {HTMLElement} container Element that the canvas is added to (needs a height)
 * @param {Object} options url (required), clip, autorotate, background, onpick(name, mesh, hit), onload()
 * @returns {Promise<Object>} Handle: parts(), highlight(name), clear(), play(clip), destroy(), pick(x, y),
 *   setMarkers(points, selected), focus(position)
 */
export const mount = async(container, options) => {
    const canvas = document.createElement('canvas');
    canvas.className = 'gear-embed-canvas';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.setAttribute('role', 'img');
    if (options.label) {
        canvas.setAttribute('aria-label', options.label);
    }
    canvas.tabIndex = 0;
    container.appendChild(canvas);

    const width = () => Math.max(container.clientWidth, 1);
    const height = () => Math.max(container.clientHeight, 1);

    const renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width(), height(), false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(options.background || '#1a1a2e');
    const camera = new THREE.PerspectiveCamera(60, width() / height(), 0.01, 1000);
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const key = new THREE.DirectionalLight(0xffffff, 1);
    key.position.set(5, 5, 5);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.5);
    fill.position.set(-5, 0, 5);
    scene.add(fill);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.autoRotate = !!options.autorotate;

    let mixer = null;
    let clips = [];
    let root = null;
    const meshes = [];
    const highlighted = new Map();

    const gltf = await new Promise((resolve, reject) => {
        createLoader(renderer).load(options.url, resolve, undefined, reject);
    });
    root = gltf.scene;
    root.rotation.x = Math.PI; // Same orientation fix as the activity viewer.
    scene.add(root);
    root.traverse((object) => {
        if (object.isMesh) {
            meshes.push(object);
        }
    });

    // Frame the model.
    const box = new THREE.Box3().setFromObject(root);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const distance = Math.abs(maxDim / 2 / Math.tan(camera.fov * Math.PI / 360)) * 1.5;
    camera.position.set(center.x, center.y, center.z + distance);
    controls.target.copy(center);
    controls.update();

    clips = gltf.animations || [];
    const play = (name) => {
        if (!clips.length) {
            return false;
        }
        if (!mixer) {
            mixer = new THREE.AnimationMixer(root);
        }
        mixer.stopAllAction();
        const clip = clips.find((c) => c.name === name) || clips[0];
        mixer.clipAction(clip).play();
        return true;
    };
    if (options.clip) {
        play(options.clip);
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const pick = (clientX, clientY) => {
        const rect = canvas.getBoundingClientRect();
        pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hit = raycaster.intersectObjects(meshes, false)[0];
        return hit ? {name: partName(hit.object), mesh: hit.object, point: hit.point} : null;
    };

    // A click is a press and release without a drag; a drag orbits the model.
    let downAt = null;
    canvas.addEventListener('pointerdown', (event) => {
        downAt = {x: event.clientX, y: event.clientY};
    });
    canvas.addEventListener('pointerup', (event) => {
        if (!downAt || !options.onpick) {
            return;
        }
        const moved = Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y);
        downAt = null;
        if (moved > 4) {
            return;
        }
        const hit = pick(event.clientX, event.clientY);
        options.onpick(hit ? hit.name : null, hit ? hit.mesh : null, hit);
    });

    const clear = () => {
        highlighted.forEach((original, mesh) => {
            mesh.material = original;
        });
        highlighted.clear();
    };
    const highlight = (name) => {
        clear();
        meshes.forEach((mesh) => {
            if (name && partName(mesh) === name) {
                highlighted.set(mesh, mesh.material);
                const copy = mesh.material.clone();
                if (copy.emissive) {
                    copy.emissive.setHex(HIGHLIGHT);
                    copy.emissiveIntensity = 0.6;
                }
                mesh.material = copy;
            }
        });
    };

    // Small spheres drawn over the model, for the points that a student marks on a submitted model.
    const markerGroup = new THREE.Group();
    scene.add(markerGroup);
    const setMarkers = (points, selected) => {
        markerGroup.children.slice().forEach((child) => {
            child.geometry.dispose();
            child.material.dispose();
            markerGroup.remove(child);
        });
        const radius = maxDim * 0.02;
        points.forEach((point, i) => {
            const marker = new THREE.Mesh(
                new THREE.SphereGeometry(radius, 16, 12),
                new THREE.MeshBasicMaterial({color: i === selected ? 0xfacc15 : 0x6366f1, depthTest: false})
            );
            marker.renderOrder = 999;
            marker.position.set(...point.position);
            markerGroup.add(marker);
        });
    };
    const focus = (position) => {
        controls.target.set(...position);
        controls.update();
    };

    let visible = true;
    let observer = null;
    if (window.IntersectionObserver) {
        observer = new IntersectionObserver((entries) => {
            visible = entries.some((entry) => entry.isIntersecting);
        });
        observer.observe(container);
    }
    const resizer = window.ResizeObserver ? new ResizeObserver(() => {
        renderer.setSize(width(), height(), false);
        camera.aspect = width() / height();
        camera.updateProjectionMatrix();
    }) : null;
    if (resizer) {
        resizer.observe(container);
    }

    const clock = new THREE.Clock();
    let frame = 0;
    let alive = true;
    const loop = () => {
        if (!alive) {
            return;
        }
        frame = requestAnimationFrame(loop);
        if (!visible || document.hidden) {
            clock.getDelta();
            return;
        }
        const delta = clock.getDelta();
        if (mixer) {
            mixer.update(delta);
        }
        controls.update();
        renderer.render(scene, camera);
    };
    loop();

    const destroy = () => {
        alive = false;
        cancelAnimationFrame(frame);
        if (observer) {
            observer.disconnect();
        }
        if (resizer) {
            resizer.disconnect();
        }
        controls.dispose();
        renderer.dispose();
        canvas.remove();
    };

    if (options.onload) {
        options.onload();
    }

    return {
        parts: () => Array.from(new Set(meshes.map(partName).filter((n) => n))),
        clips: () => clips.map((c) => c.name),
        highlight,
        clear,
        play,
        pick,
        setMarkers,
        focus,
        destroy,
    };
};

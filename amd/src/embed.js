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
 * Parse a camera preset: 6 numbers [px, py, pz, tx, ty, tz] as an array or comma-separated string.
 *
 * @param {Array<number>|string|null|undefined} value
 * @returns {number[]|null}
 */
const parseCamera = (value) => {
    if (!value) {
        return null;
    }
    const raw = Array.isArray(value) ? value : String(value).split(',');
    if (raw.length !== 6) {
        return null;
    }
    const nums = raw.map((v) => Number(v));
    return nums.every((n) => Number.isFinite(n)) ? nums : null;
};

/**
 * Mount a viewer in a container.
 *
 * @param {HTMLElement} container Element that the canvas is added to (needs a height)
 * @param {Object} options url (required), clip, autorotate, background, scrollZoom, camera,
 *   onpick(name, mesh, hit), onload(), oncontextlost()
 * @returns {Promise<Object>} Handle: parts(), clips(), highlight(name, color), highlightMany(items), clear(),
 *   play(clip), pauseAnimation(), resumeAnimation(), isPlaying(), setAutorotate(enabled), getAutorotate(),
 *   resetCamera(), getCamera(), setCamera(cam), destroy(), pick(x, y), setMarkers(points, selected), focus(position)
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

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true});
    } catch (e) {
        canvas.remove();
        throw e;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width(), height(), false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    // Set when the viewer is complete; until then a lost context only makes the loading fail.
    let teardown = null;
    let contextlost = false;
    const onContextLost = (event) => {
        event.preventDefault();
        contextlost = true;
        if (teardown && options.oncontextlost) {
            teardown();
            options.oncontextlost();
        }
    };
    canvas.addEventListener('webglcontextlost', onContextLost, false);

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
    const gateWheel = options.scrollZoom === false;
    if (gateWheel) {
        controls.enableZoom = false;
    }

    let mixer = null;
    let clips = [];
    let playing = false;
    let root = null;
    const meshes = [];
    const highlighted = new Map();

    // Free the WebGL context at once: browsers allow about 16 and drop the oldest when there are more.
    const releaseContext = () => {
        canvas.removeEventListener('webglcontextlost', onContextLost, false);
        controls.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        canvas.remove();
    };

    let gltf;
    try {
        gltf = await new Promise((resolve, reject) => {
            createLoader(renderer).load(options.url, resolve, undefined, reject);
        });
        if (contextlost) {
            throw new Error('WebGL context lost');
        }
    } catch (e) {
        releaseContext();
        throw e;
    }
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
    const initialPosition = new THREE.Vector3(center.x, center.y, center.z + distance);
    const initialTarget = center.clone();
    const savedCam = parseCamera(options.camera);
    if (savedCam) {
        initialPosition.set(savedCam[0], savedCam[1], savedCam[2]);
        initialTarget.set(savedCam[3], savedCam[4], savedCam[5]);
    }
    const resetCamera = () => {
        camera.position.copy(initialPosition);
        controls.target.copy(initialTarget);
        controls.update();
    };
    const getCamera = () => {
        const r = (n) => Math.round(n * 1000) / 1000;
        return [
            r(camera.position.x), r(camera.position.y), r(camera.position.z),
            r(controls.target.x), r(controls.target.y), r(controls.target.z),
        ];
    };
    const setCamera = (cam) => {
        const parsed = parseCamera(cam);
        if (!parsed) {
            return false;
        }
        camera.position.set(parsed[0], parsed[1], parsed[2]);
        controls.target.set(parsed[3], parsed[4], parsed[5]);
        controls.update();
        return true;
    };
    resetCamera();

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
        playing = true;
        return true;
    };
    const pauseAnimation = () => {
        playing = false;
    };
    const resumeAnimation = () => {
        if (!clips.length) {
            return false;
        }
        if (!mixer) {
            return play('');
        }
        playing = true;
        return true;
    };
    const isPlaying = () => playing;
    const setAutorotate = (enabled) => {
        controls.autoRotate = !!enabled;
    };
    const getAutorotate = () => !!controls.autoRotate;
    if (options.clip) {
        play(options.clip);
    }

    const onFocus = () => {
        if (gateWheel) {
            controls.enableZoom = true;
        }
    };
    const onBlur = () => {
        if (gateWheel) {
            controls.enableZoom = false;
        }
    };
    canvas.addEventListener('focus', onFocus);
    canvas.addEventListener('blur', onBlur);

    // Keyboard controls when the canvas has focus: arrows orbit, +/- zoom, R resets, Space toggles animation.
    const orbitStep = (dTheta, dPhi) => {
        const offset = camera.position.clone().sub(controls.target);
        const spherical = new THREE.Spherical().setFromVector3(offset);
        spherical.theta += dTheta;
        spherical.phi = Math.max(0.1, Math.min(Math.PI - 0.1, spherical.phi + dPhi));
        offset.setFromSpherical(spherical);
        camera.position.copy(controls.target).add(offset);
        controls.update();
    };
    const zoomStep = (factor) => {
        const offset = camera.position.clone().sub(controls.target);
        const len = offset.length();
        const next = Math.max(maxDim * 0.2, Math.min(maxDim * 12, len * factor));
        offset.setLength(next);
        camera.position.copy(controls.target).add(offset);
        controls.update();
    };
    const onKeyDown = (event) => {
        if (event.key === 'ArrowLeft') {
            event.preventDefault();
            orbitStep(0.15, 0);
        } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            orbitStep(-0.15, 0);
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            orbitStep(0, -0.12);
        } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            orbitStep(0, 0.12);
        } else if (event.key === '+' || event.key === '=') {
            event.preventDefault();
            zoomStep(0.88);
        } else if (event.key === '-' || event.key === '_') {
            event.preventDefault();
            zoomStep(1.14);
        } else if (event.key === 'r' || event.key === 'R') {
            event.preventDefault();
            resetCamera();
        } else if (event.key === ' ' && clips.length) {
            event.preventDefault();
            if (playing) {
                pauseAnimation();
            } else {
                resumeAnimation();
            }
        }
    };
    canvas.addEventListener('keydown', onKeyDown);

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
            if (mesh.material !== original) {
                mesh.material.dispose();
            }
            mesh.material = original;
        });
        highlighted.clear();
    };
    const applyHighlight = (name, color) => {
        const hex = typeof color === 'number' ? color : HIGHLIGHT;
        const needle = (name || '').trim().toLowerCase();
        if (!needle) {
            return;
        }
        meshes.forEach((mesh) => {
            if (partName(mesh).toLowerCase() === needle) {
                if (!highlighted.has(mesh)) {
                    highlighted.set(mesh, mesh.material);
                }
                const original = highlighted.get(mesh);
                const copy = original.clone();
                if (copy.emissive) {
                    copy.emissive.setHex(hex);
                    copy.emissiveIntensity = 0.6;
                }
                mesh.material = copy;
            }
        });
    };
    const highlight = (name, color) => {
        clear();
        applyHighlight(name, color);
    };
    const highlightMany = (items) => {
        clear();
        (items || []).forEach((item) => {
            if (typeof item === 'string') {
                applyHighlight(item, HIGHLIGHT);
            } else if (item && item.name) {
                applyHighlight(item.name, item.color);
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
            let color = i === selected ? 0xfacc15 : 0x6366f1;
            if (typeof point.color === 'number') {
                color = point.color;
            }
            const marker = new THREE.Mesh(
                new THREE.SphereGeometry(radius, 16, 12),
                new THREE.MeshBasicMaterial({color, depthTest: false})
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
        if (mixer && playing) {
            mixer.update(delta);
        }
        controls.update();
        renderer.render(scene, camera);
    };
    loop();

    const destroy = () => {
        if (!alive) {
            return;
        }
        alive = false;
        cancelAnimationFrame(frame);
        canvas.removeEventListener('focus', onFocus);
        canvas.removeEventListener('blur', onBlur);
        canvas.removeEventListener('keydown', onKeyDown);
        if (observer) {
            observer.disconnect();
        }
        if (resizer) {
            resizer.disconnect();
        }
        releaseContext();
    };
    teardown = destroy;

    if (options.onload) {
        options.onload();
    }

    return {
        parts: () => Array.from(new Set(meshes.map(partName).filter((n) => n))),
        clips: () => clips.map((c) => c.name),
        highlight,
        highlightMany,
        clear,
        play,
        pauseAnimation,
        resumeAnimation,
        isPlaying,
        setAutorotate,
        getAutorotate,
        resetCamera,
        getCamera,
        setCamera,
        pick,
        setMarkers,
        focus,
        destroy,
    };
};

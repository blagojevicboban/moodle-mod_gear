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
 * WebXR (AR/VR), VR hand controllers, and iOS AR Quick Look (USDZ) helpers for mod_gear.
 *
 * @module     mod_gear/xr
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'three';
import Notification from 'core/notification';
import Str from 'core/str';
import {iconEl} from './dom';

/**
 * Detect iOS / iPadOS AR Quick Look support via <a rel="ar">.
 *
 * @returns {boolean}
 */
export const supportsQuickLook = () => {
    const anchor = document.createElement('a');
    return Boolean(anchor.relList && typeof anchor.relList.supports === 'function' && anchor.relList.supports('ar'));
};

/**
 * Setup fallback UI for devices without WebXR support.
 *
 * @param {Object} viewer GearViewer instance
 */
export const setupFallbackUI = async(viewer) => {
    const fallbackMessage = await Str.get_string('webxrnotsupported', 'mod_gear');
    const fallbackDetail = await Str.get_string('fallbackmessage', 'mod_gear');
    const notice = document.createElement('div');
    notice.className = 'alert alert-warning gear-fallback-notice';
    notice.style.cssText = 'position: absolute; top: 10px; left: 10px; right: 10px; z-index: 1000; ' +
        'background: rgba(255, 243, 205, 0.15); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); ' +
        'border: 1px solid rgba(255, 193, 7, 0.3); border-radius: 8px; ' +
        'color: rgba(255, 255, 255, 0.9); text-shadow: 0 1px 2px rgba(0,0,0,0.3);';
    const detail = document.createElement('small');
    detail.textContent = fallbackDetail;
    notice.append(
        iconEl('fa fa-info-circle'),
        document.createTextNode(' ' + fallbackMessage),
        document.createElement('br'),
        detail
    );

    const viewerContainer = document.getElementById('gear-viewer-' + viewer.cmid);
    if (viewerContainer) {
        viewerContainer.prepend(notice);
    }

    const arBtn = document.getElementById('gear-ar-' + viewer.cmid);
    const vrBtn = document.getElementById('gear-vr-' + viewer.cmid);
    if (arBtn) {
        arBtn.style.display = 'none';
    }
    if (vrBtn) {
        vrBtn.style.display = 'none';
    }
};

/**
 * Check WebXR support and keep the AR button active on iOS Quick Look devices.
 *
 * @param {Object} viewer GearViewer instance
 */
export const checkWebXRSupport = async(viewer) => {
    const arBtn = document.getElementById('gear-ar-' + viewer.cmid);
    const vrBtn = document.getElementById('gear-vr-' + viewer.cmid);
    viewer.quickLookSupported = supportsQuickLook();
    viewer.arSupported = false;
    viewer.vrSupported = false;

    if ('xr' in navigator) {
        try {
            try {
                viewer.arSupported = await navigator.xr.isSessionSupported('immersive-ar');
            } catch (e) {
                // AR not supported - ignore.
            }
            try {
                viewer.vrSupported = await navigator.xr.isSessionSupported('immersive-vr');
            } catch (e) {
                // VR not supported - ignore.
            }
        } catch (error) {
            window.console.warn('GEAR: WebXR check failed:', error);
        }
    }

    if (!viewer.arSupported && viewer.quickLookSupported && arBtn) {
        const qlLabel = await Str.get_string('ar_quicklook', 'mod_gear');
        arBtn.title = qlLabel;
        arBtn.setAttribute('aria-label', qlLabel);
    } else if (!viewer.arSupported && arBtn) {
        arBtn.style.display = 'none';
        arBtn.disabled = true;
    }

    if (!viewer.vrSupported && vrBtn) {
        vrBtn.style.display = 'none';
        vrBtn.disabled = true;
    }
};

/**
 * Open a static USDZ URL or dynamically export loaded 3D models to USDZ for iOS AR Quick Look.
 *
 * @param {Object} viewer GearViewer instance
 */
export const launchQuickLookAR = async(viewer) => {
    if (viewer.usdzUrl) {
        const anchor = document.createElement('a');
        anchor.rel = 'ar';
        anchor.href = viewer.usdzUrl;
        anchor.appendChild(document.createElement('img'));
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        document.dispatchEvent(new CustomEvent('gear:ar:started', {detail: {cmid: viewer.cmid, quickLook: true}}));
        viewer.trackEvent('ar_start');
        return;
    }

    if (!viewer.models || !viewer.models.length) {
        Notification.addNotification({
            message: await Str.get_string('ar_quicklook_nomodel', 'mod_gear'),
            type: 'warning',
        });
        return;
    }

    const arBtn = document.getElementById('gear-ar-' + viewer.cmid);
    if (arBtn) {
        arBtn.disabled = true;
    }
    try {
        const exportGroup = new THREE.Group();
        viewer.models.forEach((model) => {
            exportGroup.add(model.clone(true));
        });
        // The exporter (with fflate) is a separate chunk, fetched only when an iOS user opens AR.
        const {USDZExporter} = await import('mod_gear/usdz_export');
        const exporter = new USDZExporter();
        const usdz = await exporter.parse(exportGroup, {quickLookCompatible: true});
        const blob = new Blob([usdz], {type: 'model/vnd.usdz+zip'});
        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.rel = 'ar';
        link.href = url;
        link.download = 'gear-model-' + viewer.cmid + '.usdz';
        // Safari requires a child <img> inside <a rel="ar"> to trigger AR Quick Look.
        const img = document.createElement('img');
        img.width = 1;
        img.height = 1;
        img.alt = '';
        link.appendChild(img);
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);

        document.dispatchEvent(new CustomEvent('gear:ar:started', {detail: {cmid: viewer.cmid, quickLook: true}}));
        viewer.trackEvent('ar_start');
    } catch (error) {
        Notification.exception(error);
    } finally {
        if (arBtn) {
            arBtn.disabled = false;
        }
    }
};

/**
 * Start AR session (WebXR immersive-ar or iOS AR Quick Look fallback).
 *
 * @param {Object} viewer GearViewer instance
 */
export const startARSession = async(viewer) => {
    if (!viewer.arSupported && (viewer.quickLookSupported || supportsQuickLook())) {
        await launchQuickLookAR(viewer);
        return;
    }
    try {
        const session = await navigator.xr.requestSession('immersive-ar', {
            requiredFeatures: ['hit-test', 'local-floor'],
        });
        viewer.renderer.xr.setSession(session);
        document.dispatchEvent(new CustomEvent('gear:ar:started', {detail: {cmid: viewer.cmid}}));
        viewer.trackEvent('ar_start');
    } catch (error) {
        Notification.exception(error);
    }
};

/**
 * Start VR session.
 *
 * @param {Object} viewer GearViewer instance
 */
export const startVRSession = async(viewer) => {
    try {
        const session = await navigator.xr.requestSession('immersive-vr', {
            optionalFeatures: ['local-floor', 'bounded-floor'],
        });
        viewer.renderer.xr.setSession(session);
        document.dispatchEvent(new CustomEvent('gear:vr:started', {detail: {cmid: viewer.cmid}}));
        viewer.trackEvent('vr_start');
    } catch (error) {
        Notification.exception(error);
    }
};

/**
 * Setup AR button with WebXR / Quick Look check.
 *
 * @param {Object} viewer GearViewer instance
 * @param {HTMLElement} button AR button element
 */
export const setupARButton = async(viewer, button) => {
    if (!viewer.arSupported && (viewer.quickLookSupported || supportsQuickLook())) {
        button.style.display = '';
        button.disabled = false;
        button.addEventListener('click', () => launchQuickLookAR(viewer));
    } else if (!viewer.arSupported) {
        button.disabled = true;
        button.title = await Str.get_string('arnotsupported', 'mod_gear');
    } else {
        button.addEventListener('click', () => startARSession(viewer));
    }
};

/**
 * Setup VR button with WebXR check.
 *
 * @param {Object} viewer GearViewer instance
 * @param {HTMLElement} button VR button element
 */
export const setupVRButton = async(viewer, button) => {
    if (!viewer.vrSupported) {
        button.disabled = true;
        button.title = await Str.get_string('webxrnotsupported', 'mod_gear');
    } else {
        button.addEventListener('click', () => startVRSession(viewer));
    }
};

/**
 * Toggle the audio of an audio hotspot directly inside a VR headset.
 *
 * @param {THREE.Mesh} hotspotMesh The hotspot mesh
 */
export const toggleVrAudio = (hotspotMesh) => {
    if (hotspotMesh.userData.type !== 'audio' || hotspotMesh.children.length === 0) {
        return;
    }
    const audio = hotspotMesh.children[0];
    if (audio.isPlaying) {
        audio.pause();
    } else {
        audio.play();
    }
};

/**
 * Handle VR Controller Select event (Trigger button).
 *
 * @param {Object} viewer GearViewer instance
 * @param {Event} event Controller select event
 */
export const onVRSelect = (viewer, event) => {
    const controller = event.target;
    const tempMatrix = new THREE.Matrix4();
    tempMatrix.identity().extractRotation(controller.matrixWorld);
    viewer.raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    viewer.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);

    const intersects = viewer.raycaster.intersectObjects(viewer.hotspotMeshes, false);
    if (intersects.length > 0) {
        const hotspotMesh = intersects[0].object;
        if (hotspotMesh.visible) {
            if (hotspotMesh.userData.type === 'teleport') {
                viewer.focusHotspot(hotspotMesh.userData.id);
            } else {
                viewer.showHotspotPopup(hotspotMesh.userData);
                toggleVrAudio(hotspotMesh);
            }
        }
    }
};

/**
 * Setup WebXR Controllers for VR hand interactions.
 *
 * @param {Object} viewer GearViewer instance
 */
export const setupVRControllers = (viewer) => {
    const geometry = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, -5),
    ]);
    const lineMaterial = new THREE.LineBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.5});

    const addController = (index) => {
        const controller = viewer.renderer.xr.getController(index);
        controller.addEventListener('select', (evt) => onVRSelect(viewer, evt));

        const line = new THREE.Line(geometry, lineMaterial);
        line.name = 'line';
        line.scale.z = 5;
        controller.add(line);

        viewer.scene.add(controller);
        return controller;
    };

    viewer.vrControllers = [addController(0), addController(1)];
};

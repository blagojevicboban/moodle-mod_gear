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
 * GEAR hotspot UI: raycasting, tooltips, navigation menu, popups, hotspot form and saving.
 *
 * @module     mod_gear/hotspots_ui
 * @copyright  2026 Boban Blagojevic
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'three';
import Ajax from 'core/ajax';
import Notification from 'core/notification';
import Str from 'core/str';
import Templates from 'core/templates';
import Policy from 'core_ai/policy';
import PolicyModal from 'core_ai/policymodal';
import CustomEvents from 'core/custom_interaction_events';
import {pickQuestion, getBankCategories} from './bank';
import {quizFormContext, showQuizTypeFields, renderQuizInPopup, submitQuizAnswer} from './quiz';
import * as xr from './xr';
import {refreshLayers, layerContext} from './layers';
import {escapeHtml, htmlToText, iconEl, prefersReducedMotion} from './dom';

/**
 * Turn a YouTube or Vimeo page URL into its embeddable player URL.
 *
 * @param {string} url Video URL entered by the teacher
 * @returns {{url: string, isIframe: boolean}} Embed URL and whether it needs an iframe
 */
const toEmbedUrl = (url) => {
    if (url.indexOf('youtube.com') !== -1 || url.indexOf('youtu.be') !== -1) {
        let videoId = '';
        if (url.indexOf('youtube.com/watch') !== -1) {
            videoId = new URLSearchParams(new URL(url).search).get('v');
        } else if (url.indexOf('youtu.be/') !== -1) {
            videoId = url.split('youtu.be/')[1].split('?')[0];
        } else if (url.indexOf('youtube.com/embed/') !== -1) {
            videoId = url.split('youtube.com/embed/')[1].split('?')[0];
        }
        return {url: videoId ? 'https://www.youtube.com/embed/' + videoId : url, isIframe: true};
    }
    if (url.indexOf('vimeo.com') !== -1) {
        if (url.indexOf('player.vimeo.com') === -1) {
            const vimeoId = url.split('vimeo.com/')[1].split('/')[0].split('?')[0];
            if (vimeoId) {
                return {url: 'https://player.vimeo.com/video/' + vimeoId, isIframe: true};
            }
        }
        return {url: url, isIframe: true};
    }
    return {url: url, isIframe: false};
};

/**
 * Methods mixed into GearViewer.prototype (they use the viewer as this).
 */
export default {
    /**
     * Setup raycaster for click detection.
     */
    setupRaycaster() {
        this.raycaster = new THREE.Raycaster();

        // Click handler for hotspots.
        this.canvas.addEventListener('click', (event) => {
            var rect = this.canvas.getBoundingClientRect();
            this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
            this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

            this.raycaster.setFromCamera(this.mouse, this.camera);

            // Check if we are moving a hotspot (Managers only).
            if (this.movingHotspotId !== null && this.canManage) {
                if (this.transformControl && this.transformControl.object) {
                    this.transformControl.detach();
                    this.movingHotspotId = null;
                    this.controls.enabled = true;
                    return;
                }

                var moveIntersects = this.raycaster.intersectObjects(this.models, true);
                if (moveIntersects.length > 0) {
                    var moveWorld = moveIntersects[0].point;
                    var moveLocal = this.modelContainer.worldToLocal(moveWorld.clone());
                    this.updateHotspotPosition(this.movingHotspotId, moveLocal);
                    return;
                }
            }

            // Shift+Click to add new hotspot (managers only).
            if (event.shiftKey && this.canManage && this.model && this.hotspotsEnabled) {
                var modelIntersects = this.raycaster.intersectObjects(this.models, true);
                if (modelIntersects.length > 0) {
                    var addWorld = modelIntersects[0].point;
                    var addLocal = this.modelContainer.worldToLocal(addWorld.clone());
                    this.showAddHotspotForm(addLocal);
                    return;
                }
            }

            // Normal click - check hotspots.
            var intersects = this.raycaster.intersectObjects(this.hotspotMeshes);

            if (intersects.length > 0) {
                var hotspotMesh = intersects[0].object;
                if (hotspotMesh.visible) {
                    if (hotspotMesh.userData.type === 'teleport') {
                        this.focusHotspot(hotspotMesh.userData.id);
                    } else {
                        this.showHotspotPopup(hotspotMesh.userData);
                    }
                }
            }
        });

        // Hover handler for tooltips.
        this.canvas.addEventListener('mousemove', (event) => {
            var rect = this.canvas.getBoundingClientRect();
            this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
            this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

            this.raycaster.setFromCamera(this.mouse, this.camera);
            var intersects = this.raycaster.intersectObjects(this.hotspotMeshes);

            if (intersects.length > 0) {
                var hotspotMesh = intersects[0].object;
                if (hotspotMesh.visible && hotspotMesh.userData.type !== 'teleport') {
                    this.showTooltip(hotspotMesh.userData, event);
                } else {
                    this.hideTooltip();
                }
            } else {
                this.hideTooltip();
            }
        });

        // Keyboard navigation for accessibility.
        this.canvas.setAttribute('tabindex', '0');
        this.canvas.setAttribute('role', 'application');

        this.canvas.addEventListener('focus', () => {
            this.canvas.style.outline = '2px solid #6366f1';
            this.canvas.style.outlineOffset = '2px';
        });

        this.canvas.addEventListener('blur', () => {
            this.canvas.style.outline = '';
            this.canvas.style.outlineOffset = '';
            this.hideTooltip();
        });

        this.canvas.addEventListener('keydown', (event) => {
            var focusedHotspotIndex = this.focusedHotspotIndex || 0;
            var visibleHotspots = this.hotspotMeshes.filter(function(mesh) {
                return mesh.visible && mesh.userData.type !== 'teleport';
            });

            switch (event.key) {
                case 'Tab':
                    // Allow default tab behavior but track focus.
                    break;

                case 'ArrowRight':
                case 'ArrowDown':
                    event.preventDefault();
                    focusedHotspotIndex = (focusedHotspotIndex + 1) % visibleHotspots.length;
                    this.focusedHotspotIndex = focusedHotspotIndex;
                    this.highlightFocusedHotspot(visibleHotspots[focusedHotspotIndex]);
                    break;

                case 'ArrowLeft':
                case 'ArrowUp':
                    event.preventDefault();
                    focusedHotspotIndex = (focusedHotspotIndex - 1 + visibleHotspots.length) % visibleHotspots.length;
                    this.focusedHotspotIndex = focusedHotspotIndex;
                    this.highlightFocusedHotspot(visibleHotspots[focusedHotspotIndex]);
                    break;

                case 'Enter':
                case ' ':
                    event.preventDefault();
                    if (visibleHotspots[focusedHotspotIndex]) {
                        var hotspot = visibleHotspots[focusedHotspotIndex];
                        if (hotspot.userData.type === 'teleport') {
                            this.focusHotspot(hotspot.userData.id);
                        } else {
                            this.showHotspotPopup(hotspot.userData);
                        }
                    }
                    break;

                case 'Escape':
                    this.hideTooltip();
                    break;
            }
        });

        // Touch support for mobile (long-press to show tooltip).
        this.longPressTimer = null;
        this.touchStartPos = {x: 0, y: 0};

        this.canvas.addEventListener('touchstart', (event) => {
            if (event.touches.length === 1) {
                var touch = event.touches[0];
                this.touchStartPos = {x: touch.clientX, y: touch.clientY};

                // Start long-press timer (500ms).
                this.longPressTimer = setTimeout(() => {
                    var rect = this.canvas.getBoundingClientRect();
                    this.mouse.x = ((touch.clientX - rect.left) / rect.width) * 2 - 1;
                    this.mouse.y = -((touch.clientY - rect.top) / rect.height) * 2 + 1;

                    this.raycaster.setFromCamera(this.mouse, this.camera);
                    var intersects = this.raycaster.intersectObjects(this.hotspotMeshes);

                    if (intersects.length > 0) {
                        var hotspotMesh = intersects[0].object;
                        if (hotspotMesh.visible && hotspotMesh.userData.type !== 'teleport') {
                            // Create synthetic event for positioning.
                            var syntheticEvent = {
                                clientX: touch.clientX,
                                clientY: touch.clientY
                            };
                            this.showTooltip(hotspotMesh.userData, syntheticEvent);

                            // Provide haptic feedback if available.
                            if (navigator.vibrate) {
                                navigator.vibrate(50);
                            }
                        }
                    }
                }, 500);
            }
        }, {passive: true});

        this.canvas.addEventListener('touchmove', (event) => {
            // Cancel long-press if user is scrolling/pinching.
            if (this.longPressTimer) {
                var touch = event.touches[0];
                var deltaX = Math.abs(touch.clientX - this.touchStartPos.x);
                var deltaY = Math.abs(touch.clientY - this.touchStartPos.y);

                // If moved more than 10px, cancel long-press.
                if (deltaX > 10 || deltaY > 10) {
                    clearTimeout(this.longPressTimer);
                    this.longPressTimer = null;
                }
            }
        }, {passive: true});

        this.canvas.addEventListener('touchend', () => {
            if (this.longPressTimer) {
                clearTimeout(this.longPressTimer);
                this.longPressTimer = null;
            }
        });

        this.setupVRControllers();
    },

    /**
     * Show tooltip for hotspot.
     *
     * @param {Object} hotspot Hotspot data
     * @param {MouseEvent} event Mouse event for positioning
     */
    showTooltip(hotspot, event) {
        // Don't show tooltip if already showing for this hotspot.
        if (this.activeTooltipHotspot && this.activeTooltipHotspot.id === hotspot.id) {
            this.updateTooltipPosition(event);
            return;
        }

        this.activeTooltipHotspot = hotspot;

        // Create tooltip element if it doesn't exist.
        if (!this.tooltipElement) {
            this.tooltipElement = document.createElement('div');
            this.tooltipElement.className = 'gear-hotspot-tooltip';
            this.tooltipElement.setAttribute('role', 'tooltip');
            this.tooltipElement.style.cssText = 'position:fixed;padding:12px;background:rgba(0,0,0,0.9);color:#fff;' +
                'border-radius:8px;pointer-events:none;z-index:10000;max-width:250px;font-size:14px;' +
                'box-shadow:0 4px 12px rgba(0,0,0,0.3);opacity:0;transform:scale(0.95);' +
                (prefersReducedMotion() ? '' : 'transition:opacity 0.2s ease-in-out, transform 0.2s ease-in-out;');
            document.body.appendChild(this.tooltipElement);
        }

        // Get icon based on type.
        var iconMap = {
            'info': 'fa-info-circle',
            'quiz': 'fa-question-circle',
            'audio': 'fa-volume-up',
            'video': 'fa-video',
            'teleport': 'fa-street-view'
        };
        var icon = iconMap[hotspot.type] || 'fa-info-circle';

        // Build tooltip content with accessible labels.
        var header = document.createElement('div');
        header.style.cssText = 'display:flex;align-items:center;margin-bottom:6px;';
        var iconNode = iconEl('fa ' + icon);
        iconNode.style.cssText = 'margin-right:8px;font-size:16px;color:#6366f1;';
        var titleNode = document.createElement('strong');
        titleNode.textContent = hotspot.title || this.pointLabel;
        header.append(iconNode, titleNode);

        var nodes = [header];
        if (hotspot.content) {
            // Strip HTML tags for tooltip description.
            var plainText = htmlToText(hotspot.content);
            // Truncate if too long.
            if (plainText.length > 100) {
                plainText = plainText.substring(0, 100) + '...';
            }
            var descNode = document.createElement('div');
            descNode.style.cssText = 'opacity:0.8;font-size:12px;line-height:1.4;';
            descNode.textContent = plainText;
            nodes.push(descNode);
        }

        // Set accessible text for screen readers.
        this.tooltipElement.setAttribute('aria-label', (hotspot.title || this.pointLabel) + ': ' + htmlToText(hotspot.content));
        this.tooltipElement.replaceChildren(...nodes);

        // Show tooltip with animation.
        this.tooltipElement.style.display = 'block';

        // Trigger fade-in animation using requestAnimationFrame for smooth transition.
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                this.tooltipElement.style.opacity = '1';
                this.tooltipElement.style.transform = 'scale(1)';
            });
        });

        this.updateTooltipPosition(event);
    },

    /**
     * Update tooltip position to follow mouse.
     *
     * @param {MouseEvent} event Mouse event
     */
    updateTooltipPosition(event) {
        if (!this.tooltipElement) {
            return;
        }

        var offsetX = 15;
        var offsetY = 15;
        var x = event.clientX + offsetX;
        var y = event.clientY + offsetY;

        // Prevent tooltip from going off-screen.
        var tooltipRect = this.tooltipElement.getBoundingClientRect();
        if (x + tooltipRect.width > window.innerWidth) {
            x = event.clientX - tooltipRect.width - offsetX;
        }
        if (y + tooltipRect.height > window.innerHeight) {
            y = event.clientY - tooltipRect.height - offsetY;
        }

        this.tooltipElement.style.left = x + 'px';
        this.tooltipElement.style.top = y + 'px';
    },

    /**
     * Hide tooltip.
     */
    hideTooltip() {
        if (this.tooltipElement) {
            // Trigger fade-out animation.
            this.tooltipElement.style.opacity = '0';
            this.tooltipElement.style.transform = 'scale(0.95)';

            // Hide after animation completes.
            setTimeout(() => {
                if (this.tooltipElement) {
                    this.tooltipElement.style.display = 'none';
                }
            }, 200);
        }
        this.activeTooltipHotspot = null;
    },

    /**
     * Highlight the focused hotspot for keyboard navigation.
     *
     * @param {THREE.Mesh} mesh The hotspot mesh to highlight
     */
    highlightFocusedHotspot(mesh) {
        if (!mesh) {
            return;
        }

        // Reset previous highlight.
        this.hotspotMeshes.forEach(function(m) {
            if (m.userData._focused) {
                m.userData._focused = false;
                // Restore original emissive intensity.
                if (m.userData._originalEmissive !== undefined) {
                    m.material.emissiveIntensity = m.userData._originalEmissive;
                }
            }
        });

        // Highlight current focused hotspot.
        mesh.userData._focused = true;
        if (mesh.userData._originalEmissive === undefined) {
            mesh.userData._originalEmissive = mesh.material.emissiveIntensity || 0;
        }
        mesh.material.emissiveIntensity = 0.5;

        // Show tooltip at center of screen for keyboard users.
        var syntheticEvent = {
            clientX: window.innerWidth / 2,
            clientY: window.innerHeight / 2
        };
        this.showTooltip(mesh.userData, syntheticEvent);
        this.announce((mesh.userData.title || this.pointLabel) +
            (mesh.userData.content ? ': ' + htmlToText(mesh.userData.content).substring(0, 200) : ''));
    },

    /**
     * Setup WebXR Controllers for VR hand interactions.
     */
    setupVRControllers() {
        xr.setupVRControllers(this);
    },

    onVRSelect(event) {
        xr.onVRSelect(this, event);
    },

    toggleVrAudio(hotspotMesh) {
        xr.toggleVrAudio(hotspotMesh);
    },

    /**
     * Update hotspot position in DB and scene.
     *
     * @param {number} id
     * @param {THREE.Vector3} newPoint
     */
    updateHotspotPosition(id, newPoint) {
        var hotspot = this.hotspotsData.find(h => h.id == id);
        if (!hotspot) {
            return;
        }

        var position = {x: newPoint.x, y: newPoint.y, z: newPoint.z};

        Ajax.call([{
            methodname: 'mod_gear_save_hotspot',
            args: {
                id: id,
                gearid: this.gearid,
                modelid: 0,
                type: hotspot.type,
                title: hotspot.title,
                content: hotspot.content,
                position: JSON.stringify(position), // DB expects string
                icon: hotspot.icon || '',
                config: (typeof hotspot.config === 'object') ? JSON.stringify(hotspot.config) : (hotspot.config || '')
            }
        }])[0].then(async() => {
            // Update mesh.
            var mesh = this.hotspotMeshes.find(m => m.userData.id == id);
            if (mesh) {
                mesh.position.copy(newPoint);
            }
            // Update data.
            hotspot.position = position;

            this.movingHotspotId = null;
            this.canvas.style.cursor = 'auto';

            Notification.addNotification({
                message: await Str.get_string('hotspotmoved', 'mod_gear'),
                type: 'success'
            });
            return null;
        }).catch(Notification.exception);
    },

    /**
     * Load hotspots from data.
     */
    loadHotspots() {
        var geometry;
        var material;
        var pos;

        if (!this.hotspotsData || this.hotspotsData.length === 0) {
            this.renderHotspotsNav();
            return;
        }

        // Hotspot sphere geometry (increased size for better visibility).
        geometry = new THREE.SphereGeometry(0.12, 24, 24);
        material = new THREE.MeshBasicMaterial({
            color: new THREE.Color(this.hotspotColor),
            transparent: true,
            opacity: 0.9
        });

        for (const hotspot of this.hotspotsData) {
            const sphere = new THREE.Mesh(geometry, material.clone());
            sphere.scale.set(this.hotspotScale, this.hotspotScale, this.hotspotScale);
            pos = hotspot.position || {x: 0, y: 0, z: 0};
            sphere.position.set(pos.x, pos.y, pos.z);
            sphere.userData = hotspot;

            // Audio Support.
            if (hotspot.type === 'audio' && hotspot.config) {
                const config = (typeof hotspot.config === 'string') ? JSON.parse(hotspot.config) : hotspot.config;
                if (config.audioUrl) {
                    try {
                        const sound = new THREE.PositionalAudio(this.audioListener);
                        const audioLoader = new THREE.AudioLoader();
                        audioLoader.load(config.audioUrl, (buffer) => {
                            sound.setBuffer(buffer);
                            sound.setRefDistance(1);
                            sound.setRolloffFactor(1); // Default rolloff
                            sound.setLoop(true); // Default loop or config
                            sphere.add(sound);
                            sphere.userData.sound = sound;
                        });
                        // Differentiate audio hotspots visually.
                        sphere.material.color.setHex(0x10b981); // Green for audio
                    } catch (e) {
                        window.console.warn('GEAR: Failed to load audio', e);
                    }
                }
            }

            let parsedConfig = {};
            if (hotspot.config) {
                try {
                    parsedConfig = (typeof hotspot.config === 'string') ? JSON.parse(hotspot.config) : hotspot.config;
                } catch {
                    parsedConfig = {};
                }
            }
            this.attachCalloutLine(sphere, parsedConfig);
            this.modelContainer.add(sphere);
            this.hotspotMeshes.push(sphere);
        }

        this.renderHotspotsNav();
    },

    /**
     * Delete a hotspot.
     *
     * @param {number} id
     */
    deleteHotspot(id) {
        Ajax.call([{
            methodname: 'mod_gear_delete_hotspot',
            args: {id: id}
        }])[0].then(async() => {
            // Remove from data array.
            this.hotspotsData = this.hotspotsData.filter(h => h.id != id);

            // Remove from scene.
            var meshIdx = this.hotspotMeshes.findIndex(m => m.userData.id == id);
            if (meshIdx !== -1) {
                var mesh = this.hotspotMeshes[meshIdx];
                this.modelContainer.remove(mesh);
                if (mesh.geometry) {
                    mesh.geometry.dispose();
                }
                if (mesh.material) {
                    mesh.material.dispose();
                }
                this.hotspotMeshes.splice(meshIdx, 1);
            }

            // Refresh Nav.
            this.renderHotspotsNav();

            Notification.addNotification({
                message: await Str.get_string('hotspotdeleted', 'mod_gear'),
                type: 'success'
            });
            return null;
        }).catch(Notification.exception);
    },

    /**
     * Close the hotspot dropdown that contains the given element.
     *
     * @param {HTMLElement} element An element inside the dropdown
     */
    closeNavDropdown(element) {
        const dropdown = element.closest('.dropdown');
        if (dropdown) {
            dropdown.classList.remove('show');
            dropdown.querySelector('.dropdown-menu').classList.remove('show');
        }
    },

    /**
     * Connect the buttons of one entry of the hotspot list (open, and for managers edit and delete).
     *
     * @param {Object} hotspot Hotspot data
     */
    wireHotspotNavItem(hotspot) {
        const item = document.getElementById('gear-hotspot-nav-item-' + hotspot.id);
        if (!item) {
            return;
        }
        item.addEventListener('click', (e) => {
            e.stopPropagation();
            this.focusHotspot(hotspot.id);
            this.closeNavDropdown(item);
        });
        if (!this.canManage) {
            return;
        }

        const editBtn = document.getElementById('gear-hotspot-nav-edit-' + hotspot.id);
        if (editBtn) {
            editBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const pos = hotspot.position || {x: 0, y: 0, z: 0};
                this.showAddHotspotForm({x: pos.x, y: pos.y, z: pos.z}, hotspot);
                this.closeNavDropdown(item);
            });
        }

        const deleteBtn = document.getElementById('gear-hotspot-nav-delete-' + hotspot.id);
        if (deleteBtn) {
            deleteBtn.addEventListener('click', async(e) => {
                e.stopPropagation();
                if (await this.confirmDeleteHotspot()) {
                    this.deleteHotspot(hotspot.id);
                }
            });
        }
    },

    async renderHotspotsNav() {
        var menu = this.container.querySelector('.gear-hotspots-menu');
        if (!menu) {
            return;
        }

        await this.describeScene();

        menu.replaceChildren();

        if (this.hotspotsData.length === 0) {
            refreshLayers(this);
            const noHotspotsStr = await Str.get_string('nohotspots', 'mod_gear');
            const empty = document.createElement('span');
            empty.className = 'dropdown-item-text text-muted';
            empty.textContent = noHotspotsStr;
            menu.appendChild(empty);
            return;
        }

        for (const hotspot of this.hotspotsData) {
            var icon = 'fa-dot-circle';
            if (hotspot.type === 'quiz') {
                icon = 'fa-question-circle';
            }
            if (hotspot.type === 'audio') {
                icon = 'fa-volume-up';
            }
            if (hotspot.type === 'video') {
                icon = 'fa-video';
            }
            if (hotspot.type === 'teleport') {
                icon = 'fa-street-view';
            }

            try {
                const html = await Templates.render('mod_gear/hotspot_nav_item', {
                    id: hotspot.id,
                    icon: icon,
                    title: hotspot.title || await Str.get_string('point', 'mod_gear'),
                    canManage: this.canManage
                });

                Templates.appendNodeContents(menu, html, "");
                this.wireHotspotNavItem(hotspot);
            } catch (e) {
                Notification.exception(e);
            }
        }
        await refreshLayers(this);
    },

    /**
     * Focus camera on a specific hotspot.
     *
     * @param {number} hotspotId
     */
    focusHotspot(hotspotId) {
        var hotspotData = this.hotspotsData.find(h => h.id == hotspotId);
        var mesh = this.hotspotMeshes.find(m => m.userData.id == hotspotId);

        if (!hotspotData || !mesh) {
 return;
}

        // Highlight in Nav.
        document.querySelectorAll('.gear-hotspot-nav-item').forEach(el => el.classList.remove('active'));
        var navItem = document.getElementById('gear-hotspot-nav-item-' + hotspotId);
        if (navItem) {
            navItem.classList.add('active');
            navItem.scrollIntoView({behavior: 'smooth', inline: 'center'});
        }

        // Move Camera.
        var targetPos = new THREE.Vector3();
        mesh.getWorldPosition(targetPos);

        // Calculate a nice camera position relative to hotspot.
        // We want to look AT the hotspot from a short distance.
        var offset = new THREE.Vector3(0, 0.5, 1);
        var newCamPos = targetPos.clone().add(offset);

        // Simple transition (could use TWEEN if available, but OrbitControls target update is enough).
        this.controls.target.copy(targetPos);
        this.camera.position.copy(newCamPos);
        this.controls.update();

        // Blink effect on mesh.
        this.stopBlinking();
        this.activeBlinkMesh = mesh;
        if (!prefersReducedMotion()) {
            this.blinkInterval = setInterval(() => {
                mesh.visible = !mesh.visible;
            }, 300);
        }

        // Stop blinking after 3 seconds.
        setTimeout(() => this.stopBlinking(), 3000);

        if (hotspotData.type !== 'teleport') {
            this.showHotspotPopup(hotspotData);
        }
    },

    /**
     * Stop any active blinking.
     */
    stopBlinking() {
        if (this.blinkInterval) {
            clearInterval(this.blinkInterval);
            this.blinkInterval = null;
        }
        if (this.activeBlinkMesh) {
            this.activeBlinkMesh.visible = true;
            this.activeBlinkMesh = null;
        }
    },

    /**
     * Show hotspot popup using mustache.
     *
     * @param {Object} hotspot Hotspot data
     */
    async showHotspotPopup(hotspot) {
        this.tools?.markStudyRevealed(hotspot.id);
        if (hotspot.config && this.extras) {
            try {
                const hsCfg = (typeof hotspot.config === 'string') ? JSON.parse(hotspot.config) : hotspot.config;
                if (hsCfg && hsCfg.animClip) {
                    this.extras.seekTo(hsCfg.animClip, Number(hsCfg.animTime || 0));
                }
            } catch (e) {
                // Ignore malformed config JSON.
            }
        }
        var audioContext = {};
        if (hotspot.type === 'audio' && hotspot.sound) {
            audioContext = {
                isAudio: true,
                audioIcon: hotspot.sound.isPlaying ? 'fa-pause' : 'fa-play',
                audioText: hotspot.sound.isPlaying
                    ? Str.get_string('audio_pause', 'mod_gear')
                    : Str.get_string('audio_play', 'mod_gear')
            };
        }

        var videoContext = {};
        if (hotspot.type === 'video' && hotspot.config) {
            var config = (typeof hotspot.config === 'string') ? JSON.parse(hotspot.config) : hotspot.config;
            if (config.videoUrl) {
                const embed = toEmbedUrl(config.videoUrl);
                videoContext.isVideo = true;
                videoContext.videoUrl = embed.url;
                videoContext.isIframe = embed.isIframe;
            }
        }

        var context = {
            cmid: this.cmid,
            canManage: this.canManage,
            title: hotspot.title || await Str.get_string('hotspottype_info', 'mod_gear'),
            content: hotspot.content || '',
            isInfo: hotspot.type === 'info',
            isAudio: hotspot.type === 'audio',
            ...audioContext,
            ...videoContext
        };

        Templates.render('mod_gear/hotspot_popup', context).then((html, js) => {
            var existing = document.getElementById('gear-hotspot-popup-' + this.cmid);
            if (existing) {
                Templates.replaceNode(existing, html, js);
            } else {
                Templates.appendNodeContents(this.container, html, js);
            }

            var popup = document.getElementById('gear-hotspot-popup-' + this.cmid);
            popup.classList.add('active');

            const closePopup = () => {
                popup.classList.remove('active');
                popup.querySelectorAll('iframe').forEach(f => {
                    var src = f.src;
                    f.src = '';
                    f.src = src;
                });
                popup.querySelectorAll('video, audio').forEach(m => m.pause());
                if ('speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                }
            };

            // Event Listeners.
            popup.querySelector('.gear-hotspot-close').addEventListener('click', () => {
                closePopup();
            });

            if (this.canManage) {
                popup.querySelector('.gear-edit-hotspot')?.addEventListener('click', () => {
                    var pos = hotspot.position || {x: 0, y: 0, z: 0};
                    this.showAddHotspotForm({x: pos.x, y: pos.y, z: pos.z}, hotspot);
                    closePopup();
                });

                popup.querySelector('.gear-move-hotspot')?.addEventListener('click', async(e) => {
                    e.stopPropagation();
                    this.movingHotspotId = hotspot.id;
                    this.canvas.style.cursor = 'move';
                    closePopup();

                    if (this.transformControl) {
                        var meshToMove = this.hotspotMeshes.find(m => m.userData.id == hotspot.id);
                        if (meshToMove) {
                            this.transformControl.attach(meshToMove);
                        }
                    }
                    Notification.addNotification({
                        message: await Str.get_string('clicktoplace', 'mod_gear'),
                        type: 'info'
                    });
                });

                popup.querySelector('.gear-delete-hotspot')?.addEventListener('click', async() => {
                    if (await this.confirmDeleteHotspot()) {
                        this.deleteHotspot(hotspot.id);
                        closePopup();
                    }
                });
            }

            if (hotspot.type === 'quiz') {
                this.renderQuizInPopup(popup, hotspot);
            } else if (hotspot.type === 'audio' && hotspot.sound) {
                var toggleBtn = popup.querySelector('.gear-audio-toggle');
                toggleBtn.addEventListener('click', async() => {
                    if (hotspot.sound.isPlaying) {
                        hotspot.sound.pause();
                        const label = await Str.get_string('audio_play', 'mod_gear');
                        toggleBtn.replaceChildren(iconEl('fa fa-play'), document.createTextNode(' ' + label));
                    } else {
                        hotspot.sound.play();
                        const label = await Str.get_string('audio_pause', 'mod_gear');
                        toggleBtn.replaceChildren(iconEl('fa fa-pause'), document.createTextNode(' ' + label));
                    }
                });
            }

            // Text to Speech
            var ttsBtn = popup.querySelector('.gear-tts-btn');
            if (ttsBtn && 'speechSynthesis' in window) {
                ttsBtn.addEventListener('click', () => {
                    var isPlaying = ttsBtn.classList.contains('playing');
                    if (isPlaying) {
                        window.speechSynthesis.cancel();
                        ttsBtn.classList.remove('playing');
                        ttsBtn.replaceChildren(iconEl('fa fa-volume-up text-secondary'));
                    } else {
                        var plainText = (hotspot.title || '') + ". " + htmlToText(hotspot.content);
                        var utterance = new SpeechSynthesisUtterance(plainText);
                        utterance.lang = document.documentElement.lang || 'en-US';

                        utterance.onend = function() {
                            ttsBtn.classList.remove('playing');
                            ttsBtn.replaceChildren(iconEl('fa fa-volume-up text-secondary'));
                        };

                        window.speechSynthesis.cancel();
                        window.speechSynthesis.speak(utterance);

                        ttsBtn.classList.add('playing');
                        ttsBtn.replaceChildren(iconEl('fa fa-stop-circle text-danger'));
                    }
                });
            }

            // Highlight in Nav.
            document.querySelectorAll('.gear-hotspot-nav-item').forEach(el => el.classList.remove('active'));
            var navItem = document.getElementById('gear-hotspot-nav-item-' + hotspot.id);
            if (navItem) {
                navItem.classList.add('active');
                navItem.scrollIntoView({behavior: 'smooth', inline: 'center'});
            }

            // Track interaction.
            this.trackEvent('hotspot_click', {hotspotId: hotspot.id, title: hotspot.title});

            return null;
        }).catch(Notification.exception);
    },

    /**
     * Show form to add/edit a hotspot using mustache.
     *
     * @param {Object} point THREE.Vector3 position
     * @param {Object} [hotspotToEdit] Optional hotspot object when editing
     */
    showAddHotspotForm(point, hotspotToEdit) {
        var context = {
            cmid: this.cmid,
            aiAvailable: this.aiAvailable,
            posX: point.x.toFixed(3),
            posY: point.y.toFixed(3),
            posZ: point.z.toFixed(3),
            isInfo: true
        };

        let editCfg = null;
        if (hotspotToEdit && hotspotToEdit.config) {
            editCfg = typeof hotspotToEdit.config === 'string' ? JSON.parse(hotspotToEdit.config) : hotspotToEdit.config;
        }
        var quizOptions = this.hotspotsData
            .filter(h => h.type === 'quiz' && (!hotspotToEdit || h.id != hotspotToEdit.id))
            .map(h => ({
                id: h.id,
                title: h.title,
                selected: Boolean(editCfg && editCfg.requires_id == h.id)
            }));
        context.quizOptions = quizOptions;

        const clipNames = this.extras ? this.extras.getClipNames() : [];
        context.hasAnimations = clipNames.length > 0;
        context.animClips = clipNames.map((name) => ({
            name,
            selected: Boolean(editCfg && editCfg.animClip === name),
        }));
        context.animTime = (editCfg && typeof editCfg.animTime === 'number') ? editCfg.animTime : '';
        Object.assign(context, layerContext(editCfg, this.hotspotsData));

        if (hotspotToEdit) {
            var pos = hotspotToEdit.position || point;
            context.hotspotId = hotspotToEdit.id;
            context.title = hotspotToEdit.title || '';
            context.content = hotspotToEdit.content || '';
            context.posX = pos.x.toFixed(3);
            context.posY = pos.y.toFixed(3);
            context.posZ = pos.z.toFixed(3);
            context.isInfo = hotspotToEdit.type === 'info';
            context.isQuiz = hotspotToEdit.type === 'quiz';
            context.isAudio = hotspotToEdit.type === 'audio';
            context.isVideo = hotspotToEdit.type === 'video';
            context.isTeleport = hotspotToEdit.type === 'teleport';

            if (hotspotToEdit.type === 'quiz' && editCfg) {
                Object.assign(context, this.quizFormContext(editCfg));
            } else if (hotspotToEdit.type === 'audio' && editCfg) {
                context.audioUrl = editCfg.audioUrl || '';
            } else if (hotspotToEdit.type === 'video' && editCfg) {
                context.videoUrl = editCfg.videoUrl || '';
            }
        }

        Templates.render('mod_gear/hotspot_form', context).then((html, js) => {
            var existing = document.getElementById('gear-hotspot-form-' + this.cmid);
            if (existing) {
                Templates.replaceNode(existing, html, js);
            } else {
                Templates.appendNodeContents(this.container, html, js);
            }

            var form = document.getElementById('gear-hotspot-form-' + this.cmid);
            form.classList.add('active');

            this.setupHotspotFormEventListeners(form);

            return null;
        }).catch(Notification.exception);
    },

    /**
     * Template values of the quiz fields of the hotspot form for an existing quiz hotspot.
     *
     * @param {Object} config Hotspot config
     * @returns {Object} Template context values
     */
    quizFormContext(config) {
        return quizFormContext(config);
    },

    /**
     * Show the fields that belong to the chosen quiz type (options for choices, accepted answers for a typed answer).
     *
     * @param {HTMLElement} form The hotspot form
     */
    showQuizTypeFields(form) {
        showQuizTypeFields(form, this.cmid);
    },

    /**
     * Copy a question of the course question banks into the quiz fields of the hotspot form.
     *
     * @param {HTMLElement} form The hotspot form
     */
    async importBankQuestion(form) {
        let question;
        try {
            question = await pickQuestion(this.gearid, this.cmid);
        } catch (e) {
            Notification.exception(e);
            return;
        }
        if (!question) {
            return;
        }
        const field = (name) => form.querySelector('#gear-hotspot-input-' + name + '-' + this.cmid);
        const joined = question.options.join(', ');
        form.dataset.importedOptions = JSON.stringify(question.options);
        form.dataset.importedJoined = joined;
        field('options').value = joined;
        field('quiztype').value = question.quiztype;
        field('correct').value = question.quiztype === 'multi' ? question.corrects.join(', ') : question.correct;
        field('accepted').value = question.accepted.join('\n');
        field('casesensitive').checked = question.casesensitive;
        this.showQuizTypeFields(form);
        if (!field('title').value.trim()) {
            field('title').value = question.name;
        }
        field('content').value = '<p>' + escapeHtml(question.text) + '</p>';
        Notification.addNotification({message: await Str.get_string('importquestionimported', 'mod_gear'), type: 'info'});
    },

    /**
     * Setup event listeners for the hotspot form.
     *
     * @param {HTMLElement} form
     */
    setupHotspotFormEventListeners(form) {
        var typeSelect = form.querySelector('#gear-hotspot-input-type-' + this.cmid);
        var quizFields = form.querySelector('#gear-hotspot-quiz-fields-' + this.cmid);
        var audioFields = form.querySelector('#gear-hotspot-audio-fields-' + this.cmid);
        var videoFields = form.querySelector('#gear-hotspot-video-fields-' + this.cmid);

        const quizType = form.querySelector('#gear-hotspot-input-quiztype-' + this.cmid);
        if (quizType) {
            quizType.addEventListener('change', () => this.showQuizTypeFields(form));
        }
        const pickMeshBtn = form.querySelector('#gear-hotspot-pickmesh-' + this.cmid);
        const targetMeshInput = form.querySelector('#gear-hotspot-input-targetmesh-' + this.cmid);
        if (pickMeshBtn && targetMeshInput) {
            pickMeshBtn.addEventListener('click', () => {
                pickMeshBtn.classList.add('active');
                this.pickMeshFromScene((meshName) => {
                    pickMeshBtn.classList.remove('active');
                    if (meshName) {
                        targetMeshInput.value = meshName;
                    }
                });
            });
        }
        const pickSeqBtn = form.querySelector('#gear-hotspot-pickseq-' + this.cmid);
        const targetSeqInput = form.querySelector('#gear-hotspot-input-targetseq-' + this.cmid);
        if (pickSeqBtn && targetSeqInput) {
            pickSeqBtn.addEventListener('click', () => {
                pickSeqBtn.classList.add('active');
                this.pickMeshFromScene((meshName) => {
                    pickSeqBtn.classList.remove('active');
                    if (meshName) {
                        const cur = targetSeqInput.value.split(',').map(s => s.trim()).filter(Boolean);
                        cur.push(meshName);
                        targetSeqInput.value = cur.join(', ');
                    }
                });
            });
        }
        const bankCategorySelect = form.querySelector('#gear-hotspot-input-bankcategory-' + this.cmid);
        const manualFields = form.querySelector('.gear-quiz-manual-fields');
        if (bankCategorySelect) {
            const toggleCategoryMode = () => {
                if (manualFields) {
                    manualFields.hidden = parseInt(bankCategorySelect.value, 10) > 0;
                }
            };
            bankCategorySelect.addEventListener('change', toggleCategoryMode);
            getBankCategories(this.gearid).then((categories) => {
                const selected = String(bankCategorySelect.dataset.selected || '0');
                categories.forEach((cat) => {
                    const opt = document.createElement('option');
                    opt.value = String(cat.id);
                    opt.textContent = cat.name + ' (' + cat.questioncount + ')';
                    if (opt.value === selected) {
                        opt.selected = true;
                    }
                    bankCategorySelect.appendChild(opt);
                });
                toggleCategoryMode();
                return null;
            }).catch(() => null);
        }
        const importButton = form.querySelector('.gear-import-question');
        if (importButton) {
            importButton.addEventListener('click', () => this.importBankQuestion(form));
        }

        typeSelect.addEventListener('change', () => {
            quizFields.style.display = (typeSelect.value === 'quiz') ? 'block' : 'none';
            audioFields.style.display = (typeSelect.value === 'audio') ? 'block' : 'none';
            videoFields.style.display = (typeSelect.value === 'video') ? 'block' : 'none';
            return null;
        });

        // AI Assist button.
        var aiBtn = form.querySelector('.gear-ai-btn');
        aiBtn.addEventListener('click', async() => {
            // The AI usage policy of Moodle has to be accepted once per user.
            if (!await Policy.getPolicyStatus(this.userid)) {
                const policyModal = await PolicyModal.create();
                policyModal.getModal().on(CustomEvents.events.activate, policyModal.getActionSelector('save'), () => {
                    aiBtn.click();
                });
                return;
            }
            var type = typeSelect.value;
            var prompt = await this.askAiTopic();
            if (prompt) {
                aiBtn.disabled = true;
                aiBtn.textContent = await Str.get_string('generating', 'mod_gear');
                this.generateContent(prompt, type).then(async(data) => {
                    aiBtn.disabled = false;
                    aiBtn.textContent = await Str.get_string('aiassist', 'mod_gear');

                    if (type === 'quiz') {
                        try {
                            var json = JSON.parse(data);
                            form.querySelector('#gear-hotspot-input-title-' + this.cmid).value = json.question || '';
                            const optStr = json.options ? json.options.join(', ') : '';
                            form.querySelector('#gear-hotspot-input-options-' + this.cmid).value = optStr;
                            form.querySelector('#gear-hotspot-input-correct-' + this.cmid).value = json.correct || 0;
                        } catch (e) {
                            Notification.alert(
                                await Str.get_string('error', 'core'),
                                await Str.get_string('aifail', 'mod_gear')
                            );
                        }
                    } else if (type === 'info') {
                        form.querySelector('#gear-hotspot-input-title-' + this.cmid).value = prompt;
                        form.querySelector('#gear-hotspot-input-content-' + this.cmid).value = data;
                    }
                    return null;
                }).catch(async(err) => {
                    aiBtn.disabled = false;
                    aiBtn.textContent = await Str.get_string('aiassist', 'mod_gear');
                    Notification.alert(
                        await Str.get_string('error', 'core'),
                        err.message || await Str.get_string('generationfailed', 'mod_gear')
                    );
                    return null;
                });
            }
        });

        // Media upload triggers and file inputs.
        form.querySelectorAll('.gear-upload-trigger-btn').forEach((triggerBtn) => {
            triggerBtn.addEventListener('click', () => {
                const targetId = triggerBtn.dataset.target;
                const input = form.querySelector('#' + targetId);
                if (input) {
                    input.click();
                }
            });
        });

        form.querySelectorAll('input[type="file"]').forEach((fileInput) => {
            fileInput.addEventListener('change', async() => {
                if (!fileInput.files || !fileInput.files[0]) {
                    return;
                }
                const file = fileInput.files[0];
                const isAudio = fileInput.id.indexOf('audio') !== -1;
                const statusEl = form.querySelector(isAudio
                    ? '#gear-hotspot-audio-status-' + this.cmid
                    : '#gear-hotspot-video-status-' + this.cmid);
                const urlInput = form.querySelector(isAudio
                    ? '#gear-hotspot-input-audiourl-' + this.cmid
                    : '#gear-hotspot-input-videourl-' + this.cmid);

                statusEl.className = 'form-text text-muted gear-upload-status';
                statusEl.textContent = await Str.get_string('media_uploading', 'mod_gear');

                const formData = new FormData();
                formData.append('cmid', this.cmid);
                formData.append('sesskey', M.cfg.sesskey);
                formData.append('file', file);
                if (form.dataset.draftitemid) {
                    formData.append('draftitemid', form.dataset.draftitemid);
                }

                try {
                    const resp = await fetch(M.cfg.wwwroot + '/mod/gear/upload_media.php', {
                        method: 'POST',
                        body: formData
                    });
                    const data = await resp.json();
                    if (data.success) {
                        form.dataset.draftitemid = data.draftitemid;
                        urlInput.value = data.url;
                        statusEl.className = 'form-text text-success gear-upload-status';
                        statusEl.textContent = await Str.get_string('media_upload_success', 'mod_gear') +
                            ' (' + data.filename + ')';
                    } else {
                        statusEl.className = 'form-text text-danger gear-upload-status';
                        statusEl.textContent = data.message || 'Upload failed';
                    }
                } catch (err) {
                    statusEl.className = 'form-text text-danger gear-upload-status';
                    statusEl.textContent = err.message || 'Upload failed';
                }
            });
        });

        // Capture current animation clip and timestamp for hotspot sync.
        const captureAnimBtn = form.querySelector('.gear-capture-anim-btn');
        if (captureAnimBtn && this.extras) {
            captureAnimBtn.addEventListener('click', () => {
                const clipSelect = form.querySelector('#gear-hotspot-input-animclip-' + this.cmid);
                const timeInput = form.querySelector('#gear-hotspot-input-animtime-' + this.cmid);
                if (clipSelect && this.extras.currentClip) {
                    clipSelect.value = this.extras.currentClip;
                }
                if (timeInput) {
                    timeInput.value = this.extras.getCurrentTime().toFixed(2);
                }
            });
        }

        // Cancel button.
        form.querySelector('.gear-cancel-btn').addEventListener('click', () => {
            form.classList.remove('active');
        });

        // Save button.
        form.querySelector('.gear-save-btn').addEventListener('click', () => {
            this.saveNewHotspot(form);
        });
    },

    /**
     * Populate spatial 3D quiz fields (mesh, pin, sequence, assembly).
     *
     * @param {HTMLElement} form Hotspot form
     * @param {Object} config Config object
     * @param {Object} position 3D position
     * @param {string} quizType Quiz type
     * @returns {Promise<boolean>} True if valid
     */
    async applySpecialQuizFields(form, config, position, quizType) {
        delete config.options;
        delete config.correctAnswer;
        delete config.correctAnswers;
        if (quizType === 'mesh') {
            const meshInput = form.querySelector('#gear-hotspot-input-targetmesh-' + this.cmid);
            config.targetMesh = meshInput ? meshInput.value.trim() : '';
            if (!config.targetMesh) {
                Notification.alert(await Str.get_string('error', 'core'), await Str.get_string('quiz_targetmesh', 'mod_gear'));
                return false;
            }
            return true;
        }
        if (quizType === 'pin') {
            const radiusInput = form.querySelector('#gear-hotspot-input-pinradius-' + this.cmid);
            config.pinRadius = radiusInput ? (parseFloat(radiusInput.value) || 0.35) : 0.35;
            config.targetPoint = {x: position.x, y: position.y, z: position.z};
            return true;
        }
        const seqInput = form.querySelector('#gear-hotspot-input-targetseq-' + this.cmid);
        config.targetSequence = seqInput ? seqInput.value.split(',').map(s => s.trim()).filter(Boolean) : [];
        if (!config.targetSequence.length) {
            Notification.alert(await Str.get_string('error', 'core'), await Str.get_string('quiz_targetsequence', 'mod_gear'));
            return false;
        }
        return true;
    },

    /**
     * Populate and validate quiz fields on hotspot config.
     *
     * @param {HTMLElement} form Hotspot form
     * @param {Object} config Config object to mutate
     * @param {Object} position Hotspot 3D position
     * @returns {Promise<boolean>} True if valid
     */
    async buildHotspotQuizConfig(form, config, position) {
        const points = form.querySelector('#gear-hotspot-input-points-' + this.cmid).value;
        const maxAttemptsInput = form.querySelector('#gear-hotspot-input-maxattempts-' + this.cmid);
        const maxAttempts = maxAttemptsInput ? Math.max(0, parseInt(maxAttemptsInput.value, 10) || 0) : 0;
        if (maxAttempts > 0) {
            config.maxAttempts = maxAttempts;
        } else {
            delete config.maxAttempts;
        }
        const catSelect = form.querySelector('#gear-hotspot-input-bankcategory-' + this.cmid);
        const bankCategoryId = catSelect ? (parseInt(catSelect.value, 10) || 0) : 0;
        if (bankCategoryId > 0) {
            config.bankCategoryId = bankCategoryId;
            config.points = parseInt(points, 10) || 10;
            delete config.options;
            delete config.correctAnswer;
            delete config.correctAnswers;
            delete config.acceptedAnswers;
            return true;
        }
        delete config.bankCategoryId;
        const optionsStr = form.querySelector('#gear-hotspot-input-options-' + this.cmid).value;
        const correct = form.querySelector('#gear-hotspot-input-correct-' + this.cmid).value;
        const quizType = form.querySelector('#gear-hotspot-input-quiztype-' + this.cmid).value;
        config.options = form.dataset.importedJoined === optionsStr && form.dataset.importedOptions
            ? JSON.parse(form.dataset.importedOptions)
            : optionsStr.split(',').map(s => s.trim()).filter(Boolean);
        config.correctAnswer = parseInt(correct, 10);
        config.points = parseInt(points, 10);
        config.quizType = quizType;

        if (quizType === 'text') {
            delete config.options;
            delete config.correctAnswer;
            config.acceptedAnswers = form.querySelector('#gear-hotspot-input-accepted-' + this.cmid).value
                .split('\n').map(s => s.trim()).filter(Boolean);
            config.caseSensitive = form.querySelector('#gear-hotspot-input-casesensitive-' + this.cmid).checked;
            if (!config.acceptedAnswers.length) {
                Notification.alert(await Str.get_string('error', 'core'), await Str.get_string('quiz_noaccepted', 'mod_gear'));
                return false;
            }
            return true;
        }
        if (quizType === 'mesh' || quizType === 'pin' || quizType === 'sequence' || quizType === 'assembly') {
            return this.applySpecialQuizFields(form, config, position, quizType);
        }
        if (quizType === 'multi') {
            delete config.correctAnswer;
            config.correctAnswers = correct.split(',').map(s => parseInt(s.trim(), 10))
                .filter(n => !isNaN(n) && n >= 0 && n < config.options.length);
            if (!config.correctAnswers.length) {
                Notification.alert(await Str.get_string('error', 'core'), await Str.get_string('quiz_nocorrect', 'mod_gear'));
                return false;
            }
        }
        if (config.options.length < 2) {
            Notification.alert(await Str.get_string('error', 'core'), await Str.get_string('quiz_minoptions', 'mod_gear'));
            return false;
        }
        return true;
    },

    /**
     * Save a new hotspot via AJAX.
     *
     * @param {HTMLElement} form The form element
     */
    async saveNewHotspot(form) {
        var titleInput = form.querySelector('#gear-hotspot-input-title-' + this.cmid);
        var contentInput = form.querySelector('#gear-hotspot-input-content-' + this.cmid);
        var title = titleInput.value.trim();
        var content = contentInput.value.trim();
        var position = {
            x: parseFloat(form.dataset.posX),
            y: parseFloat(form.dataset.posY),
            z: parseFloat(form.dataset.posZ)
        };

        var typeInput = form.querySelector('#gear-hotspot-input-type-' + this.cmid);
        var type = typeInput.value;
        var config = {};

        var requiresInput = form.querySelector('#gear-hotspot-input-requires-' + this.cmid);
        if (requiresInput && requiresInput.value) {
            config.requires_id = requiresInput.value; // eslint-disable-line camelcase
        }

        if (type === 'quiz') {
            const ok = await this.buildHotspotQuizConfig(form, config, position);
            if (!ok) {
                return;
            }
        } else if (type === 'audio') {
            var audioUrl = form.querySelector('#gear-hotspot-input-audiourl-' + this.cmid).value.trim();
            config.audioUrl = audioUrl;
        } else if (type === 'video') {
            var videoUrl = form.querySelector('#gear-hotspot-input-videourl-' + this.cmid).value.trim();
            config.videoUrl = videoUrl;
        }

        const calloutEl = form.querySelector('#gear-hotspot-input-callout-' + this.cmid);
        if (calloutEl && calloutEl.checked) {
            config.callout = true;
        } else {
            delete config.callout;
        }

        const layerEl = form.querySelector('#gear-hotspot-input-layer-' + this.cmid);
        if (layerEl && layerEl.value.trim()) {
            config.layer = layerEl.value.trim().slice(0, 40);
        } else {
            delete config.layer;
        }

        const animClipEl = form.querySelector('#gear-hotspot-input-animclip-' + this.cmid);
        const animTimeEl = form.querySelector('#gear-hotspot-input-animtime-' + this.cmid);
        if (animClipEl && animClipEl.value) {
            config.animClip = animClipEl.value;
            config.animTime = animTimeEl ? Math.max(0, parseFloat(animTimeEl.value) || 0) : 0;
        } else {
            delete config.animClip;
            delete config.animTime;
        }

        if (!title) {
            Notification.alert(
                await Str.get_string('error', 'core'),
                await Str.get_string('entertitle_error', 'mod_gear')
            );
            return;
        }

        // Determine whether creating new or editing existing hotspot.
        var hotspotId = form.dataset.hotspotId ? parseInt(form.dataset.hotspotId, 10) : 0;
        var draftitemId = form.dataset.draftitemid ? parseInt(form.dataset.draftitemid, 10) : 0;

        // Save via AJAX.
        Ajax.call([{
            methodname: 'mod_gear_save_hotspot',
            args: {
                id: hotspotId,
                gearid: this.gearid,
                modelid: 0,
                type: type,
                title: title,
                content: content,
                position: JSON.stringify(position),
                icon: (type === 'quiz') ? 'question' : 'info',
                config: JSON.stringify(config),
                draftitemid: draftitemId
            }
        }])[0].then(async(response) => {
            // Add hotspot mesh.
            var geometry = new THREE.SphereGeometry(0.08, 16, 16);
            var material = new THREE.MeshBasicMaterial({
                color: 0x6366f1,
                transparent: true,
                opacity: 0.9
            });
            if (hotspotId && hotspotId > 0) {
                // Update existing mesh data.
                var updated = false;
                for (var i = 0; i < this.hotspotMeshes.length; i++) {
                    var hm = this.hotspotMeshes[i];
                    if (hm.userData && hm.userData.id == hotspotId) {
                        hm.userData.title = title;
                        hm.userData.content = content;
                        hm.userData.type = type;
                        hm.userData.icon = (type === 'quiz') ? 'question' : 'info';
                        hm.userData.config = JSON.stringify(config);
                        // Update position if changed.
                        hm.position.set(position.x, position.y, position.z);
                        updated = true;
                        break;
                    }
                }

                // Update data array.
                var dataIdx = this.hotspotsData.findIndex(h => h.id == hotspotId);
                if (dataIdx !== -1) {
                    this.hotspotsData[dataIdx] = Object.assign(this.hotspotsData[dataIdx], {
                        title: title,
                        content: content,
                        type: type,
                        position: position,
                        config: JSON.stringify(config)
                    });
                }

                if (!updated) {
                    let sphere = new THREE.Mesh(geometry, material);
                    sphere.position.set(position.x, position.y, position.z);
                    sphere.userData = {
                        id: response.id,
                        title: title,
                        content: content,
                        type: type,
                        icon: (type === 'quiz') ? 'question' : 'info',
                        config: JSON.stringify(config)
                    };
                    this.modelContainer.add(sphere);
                    this.hotspotMeshes.push(sphere);
                }
            } else {
                let sphereData = {
                    id: response.id,
                    title: title,
                    content: content,
                    type: type,
                    position: position,
                    icon: (type === 'quiz') ? 'question' : 'info',
                    config: JSON.stringify(config)
                };
                this.hotspotsData.push(sphereData);

                let sphere = new THREE.Mesh(geometry, material);
                sphere.position.set(position.x, position.y, position.z);
                sphere.userData = sphereData;
                this.modelContainer.add(sphere);
                this.hotspotMeshes.push(sphere);
            }

            this.renderHotspotsNav();

            // Close form.
            form.classList.remove('active');
            Notification.addNotification({
                message: await Str.get_string('hotspotsaved', 'mod_gear'),
                type: 'success'
            });

            return response;
        }).catch(Notification.exception);
    },

    /**
     * Render quiz content using mustache.
     *
     * @param {HTMLElement} popup
     * @param {Object} hotspot
     */
    renderQuizInPopup(popup, hotspot) {
        renderQuizInPopup(this, popup, hotspot);
    },

    /**
     * Submit quiz answer.
     *
     * @param {Object} hotspot
     * @param {string} answer
     * @param {HTMLElement} popup
     */
    submitQuizAnswer(hotspot, answer, popup) {
        submitQuizAnswer(this, hotspot, answer, popup);
    },

    /**
     * Ask the server for hotspots that have just been unlocked (by solving a quiz) and add them to the scene.
     * The server never sends locked hotspots to students, so unlocking survives a page reload.
     */
    async refreshHotspots() {
        var known = new Set(this.hotspotMeshes.map(m => m.userData.id));

        await this.fetchSceneData();
        var all = this.hotspotsData;
        var added = all.filter(h => !known.has(h.id));
        if (added.length === 0) {
            return;
        }

        this.hotspotsData = added;
        this.loadHotspots();
        this.hotspotsData = all;
        this.renderHotspotsNav();

        // Pop animation for the new hotspots.
        this.hotspotMeshes.filter(m => !known.has(m.userData.id)).forEach(mesh => {
            var target = this.hotspotScale;
            mesh.scale.set(0.01, 0.01, 0.01);
            var growth = setInterval(() => {
                var curr = mesh.scale.x;
                if (curr >= target) {
                    clearInterval(growth);
                } else {
                    mesh.scale.set(curr + 0.1, curr + 0.1, curr + 0.1);
                }
            }, 30);
        });
    },

    /**
     * Fully clear and reload all hotspots in the scene and navigation menu.
     */
    async reloadAllHotspots() {
        for (var i = 0; i < this.hotspotMeshes.length; i++) {
            var mesh = this.hotspotMeshes[i];
            this.scene.remove(mesh);
            if (mesh.geometry) {
                mesh.geometry.dispose();
            }
            if (mesh.material) {
                mesh.material.dispose();
            }
        }
        this.hotspotMeshes = [];
        await this.fetchSceneData();
        if (this.hotspotsEnabled) {
            this.loadHotspots();
            this.renderHotspotsNav();
            this.updateA11yHotspots();
        }
    },

    /**
     * Text alternative of the 3D scene: the label of the canvas and a visually hidden list of hotspots
     * that screen reader users can move through and open.
     */
    async describeScene() {
        const alt = ((this.config && this.config.alt) || '').trim() || await Str.get_string('scenedefaultalt', 'mod_gear', {
            name: this.sceneName,
            count: this.hotspotsData.length,
        });
        this.canvas.setAttribute('aria-label', alt + ' ' + await Str.get_string('canvaslabel', 'mod_gear'));

        let region = this.container.querySelector('.gear-sr-scene');
        if (!region) {
            region = document.createElement('div');
            region.className = 'gear-sr-scene visually-hidden';
            region.setAttribute('role', 'region');
            this.container.appendChild(region);
        }
        region.setAttribute('aria-label', await Str.get_string('scenedescription', 'mod_gear'));
        region.textContent = '';
        const intro = document.createElement('p');
        intro.textContent = alt;
        region.appendChild(intro);

        const list = document.createElement('ul');
        const fallback = await Str.get_string('point', 'mod_gear');
        this.hotspotsData.forEach((hotspot) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = hotspot.title || fallback;
            button.addEventListener('click', () => this.focusHotspot(hotspot.id));
            const item = document.createElement('li');
            item.appendChild(button);
            list.appendChild(item);
        });
        region.appendChild(list);
    },

    /**
     * Ask the teacher to confirm that a hotspot is deleted.
     *
     * @returns {Promise<boolean>} True when the deletion was confirmed
     */
    async confirmDeleteHotspot() {
        try {
            await Notification.deleteCancelPromise(
                await Str.get_string('confirm', 'core'),
                await Str.get_string('deletehotspotconfirm', 'mod_gear'),
                await Str.get_string('delete', 'core')
            );
            return true;
        } catch (e) {
            return false;
        }
    }
};

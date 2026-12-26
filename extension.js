import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {getLoginManager} from 'resource:///org/gnome/shell/misc/loginManager.js';

const PANEL_CLASS = 'transparent-top-bar';
const SHADOW_CLASS = 'transparent-top-bar-text-shadow';
const DEFAULT_COLOR = [0, 0, 0];
// Windows whose top edge is within this distance of the panel count as touching it.
const TOUCH_MARGIN = 5;

export function parseColor(value) {
    const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
    return match ? match.slice(1).map(hex => parseInt(hex, 16)) : null;
}

export function buildStyle(originalStyle, color, opacity, duration) {
    const prefix = originalStyle?.trim()
        ? `${originalStyle.trim().replace(/;?$/, ';')} `
        : '';
    return `${prefix}background-color: rgba(${color.join(', ')}, ${(opacity / 100).toFixed(2)}); ` +
        `transition-duration: ${duration}ms;`;
}

export default class TransparentTopBar extends Extension {
    enable() {
        if (this._settings)
            return;

        this._connections = [];
        this._trackingConnections = [];
        this._windowConnections = new Map();
        this._tracking = false;
        this._idleId = 0;
        this._overviewActive = Main.overview.visible;
        try {
            this._settings = this.getSettings();
            this._connect(this._connections, this._settings, 'changed', (_settings, key) => {
                if (key === 'adaptive')
                    this._syncWindowTracking();
                this._apply();
            });
            this._connect(this._connections, Main.layoutManager, 'monitors-changed',
                () => this._apply());
            this._connect(this._connections, Main.layoutManager, 'startup-complete',
                () => this._apply());
            this._connect(this._connections, Main.sessionMode, 'updated',
                () => this._apply());
            this._connect(this._connections, Main.overview, 'showing', () => {
                this._overviewActive = true;
                this._apply();
            });
            this._connect(this._connections, Main.overview, 'hiding', () => {
                this._overviewActive = false;
                this._apply();
            });
            this._connect(this._connections, getLoginManager(), 'prepare-for-sleep',
                (_manager, suspending) => {
                    if (!suspending)
                        this._apply();
                });
            this._syncWindowTracking();
            this._apply();
        } catch (error) {
            // Shell may not call disable() after a failed enable().
            this.disable();
            throw error;
        }
    }

    _connect(list, object, signal, callback) {
        list.push([object, object.connect(signal, callback)]);
    }

    _disconnectAll(list) {
        for (const [object, id] of list.reverse())
            object.disconnect(id);
        list.length = 0;
    }

    _syncWindowTracking() {
        const enabled = this._settings.get_boolean('adaptive');
        if (enabled === this._tracking)
            return;

        this._tracking = enabled;
        if (!enabled) {
            this._disconnectAll(this._trackingConnections);
            for (const actor of [...this._windowConnections.keys()])
                this._untrackActor(actor);
            return;
        }

        this._connect(this._trackingConnections, global.window_group, 'child-added',
            (_group, actor) => {
                this._trackActor(actor);
                this._queueApply();
            });
        this._connect(this._trackingConnections, global.window_group, 'child-removed',
            (_group, actor) => {
                this._untrackActor(actor);
                this._queueApply();
            });
        this._connect(this._trackingConnections, global.window_manager, 'switch-workspace',
            () => this._queueApply());
        for (const actor of global.get_window_actors())
            this._trackActor(actor);
    }

    _trackActor(actor) {
        if (!(actor instanceof Meta.WindowActor) || this._windowConnections.has(actor))
            return;

        const queue = () => this._queueApply();
        this._windowConnections.set(actor, [
            actor.connect('notify::allocation', queue),
            actor.connect('notify::visible', queue),
        ]);
    }

    _untrackActor(actor) {
        const ids = this._windowConnections.get(actor);
        if (!ids)
            return;

        for (const id of ids)
            actor.disconnect(id);
        this._windowConnections.delete(actor);
    }

    // Window moves emit many allocation changes; coalesce them into one update.
    _queueApply() {
        if (this._idleId)
            return;

        this._idleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idleId = 0;
            this._apply();
            return GLib.SOURCE_REMOVE;
        });
    }

    _isWindowTouching(panel) {
        if (!this._tracking || this._overviewActive || !Main.sessionMode.hasWindows)
            return false;

        const [, panelY] = panel.get_transformed_position();
        const panelBottom = panelY + panel.get_height();
        return global.workspace_manager.get_active_workspace().list_windows().some(window =>
            window.is_on_primary_monitor() &&
            window.showing_on_its_workspace() &&
            !window.is_hidden() &&
            !window.minimized &&
            !window.skip_taskbar &&
            window.get_window_type() !== Meta.WindowType.DESKTOP &&
            window.get_frame_rect().y < panelBottom + TOUCH_MARGIN);
    }

    _apply() {
        const panel = Main.panel;
        if (!panel)
            throw new Error('Transparent Top Bar: GNOME Shell panel is unavailable');

        if (this._panel !== panel) {
            if (this._panel)
                this._restore(this._panel);
            this._panel = panel;
            this._originalStyle = panel.get_style();
            this._appliedStyle = undefined;
        } else if (panel.get_style() !== this._appliedStyle) {
            // Another component replaced the inline style; keep its version as the base.
            this._originalStyle = panel.get_style();
        }

        const colorValue = this._settings.get_string('background-color');
        let color = parseColor(colorValue);
        if (!color) {
            console.warn(`Transparent Top Bar: invalid background-color '${colorValue}', using black`);
            color = DEFAULT_COLOR;
        }
        const opacity = this._isWindowTouching(panel)
            ? this._settings.get_int('adaptive-opacity')
            : this._settings.get_int('opacity');
        const style = buildStyle(this._originalStyle, color, opacity,
            this._settings.get_int('transition-duration'));

        panel.add_style_class_name(PANEL_CLASS);
        if (this._settings.get_boolean('text-shadow'))
            panel.add_style_class_name(SHADOW_CLASS);
        else
            panel.remove_style_class_name(SHADOW_CLASS);
        if (panel.get_style() !== style)
            panel.set_style(style);
        this._appliedStyle = style;
    }

    _restore(panel) {
        panel.remove_style_class_name(PANEL_CLASS);
        panel.remove_style_class_name(SHADOW_CLASS);
        if (panel.get_style() === this._appliedStyle)
            panel.set_style(this._originalStyle ?? null);
    }

    disable() {
        if (this._idleId) {
            GLib.Source.remove(this._idleId);
            this._idleId = 0;
        }
        if (this._trackingConnections)
            this._disconnectAll(this._trackingConnections);
        for (const actor of [...(this._windowConnections?.keys() ?? [])])
            this._untrackActor(actor);
        this._tracking = false;
        if (this._connections)
            this._disconnectAll(this._connections);

        if (this._panel)
            this._restore(this._panel);
        this._panel = null;
        this._originalStyle = null;
        this._appliedStyle = undefined;
        this._settings = null;
    }
}

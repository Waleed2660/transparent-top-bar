import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

function toHex(rgba) {
    return `#${[rgba.red, rgba.green, rgba.blue]
        .map(value => Math.round(value * 255).toString(16).padStart(2, '0'))
        .join('')}`;
}

function toRgba(hex) {
    const rgba = new Gdk.RGBA();
    if (!/^#[0-9a-f]{6}$/i.test(hex) || !rgba.parse(hex))
        rgba.parse('#000000');
    return rgba;
}

function percentRow(settings, key, title, subtitle) {
    const row = new Adw.ActionRow({title, subtitle});
    const scale = new Gtk.Scale({
        adjustment: new Gtk.Adjustment({lower: 0, upper: 100, step_increment: 1, page_increment: 10}),
        digits: 0,
        draw_value: true,
        value_pos: Gtk.PositionType.LEFT,
        hexpand: true,
        width_request: 220,
        valign: Gtk.Align.CENTER,
    });
    scale.set_format_value_func((_scale, value) => `${Math.round(value)}%`);
    for (const mark of [0, 50, 100])
        scale.add_mark(mark, Gtk.PositionType.BOTTOM, null);
    settings.bind(key, scale.adjustment, 'value', Gio.SettingsBindFlags.DEFAULT);
    row.add_suffix(scale);
    return row;
}

export default class TransparentTopBarPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window.set_default_size(560, 620);
        window.set_search_enabled(false);

        // Appearance page
        const appearance = new Adw.PreferencesPage({
            title: 'Appearance',
            icon_name: 'applications-graphics-symbolic',
        });

        const background = new Adw.PreferencesGroup({
            title: 'Background',
            description: 'The top bar is fully transparent at 0% opacity. Raise the opacity to tint it.',
        });
        const colorRow = new Adw.ActionRow({
            title: 'Color',
            subtitle: 'Used for the tint and for adaptive mode',
        });
        const colorButton = new Gtk.ColorDialogButton({
            dialog: new Gtk.ColorDialog({title: 'Top bar color', with_alpha: false}),
            rgba: toRgba(settings.get_string('background-color')),
            valign: Gtk.Align.CENTER,
        });
        const colorButtonId = colorButton.connect('notify::rgba', () => {
            const hex = toHex(colorButton.rgba);
            if (settings.get_string('background-color') !== hex)
                settings.set_string('background-color', hex);
        });
        const colorSettingsId = settings.connect('changed::background-color', () => {
            const rgba = toRgba(settings.get_string('background-color'));
            if (!rgba.equal(colorButton.rgba))
                colorButton.rgba = rgba;
        });
        colorRow.add_suffix(colorButton);
        colorRow.set_activatable_widget(colorButton);
        background.add(colorRow);
        background.add(percentRow(settings, 'opacity', 'Opacity', 'Normal state'));
        appearance.add(background);

        const readability = new Adw.PreferencesGroup({title: 'Readability'});
        const shadowRow = new Adw.SwitchRow({
            title: 'Text and icon shadow',
            subtitle: 'Keeps the clock and icons legible on bright wallpapers',
        });
        settings.bind('text-shadow', shadowRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        readability.add(shadowRow);
        appearance.add(readability);
        window.add(appearance);

        // Behavior page
        const behavior = new Adw.PreferencesPage({
            title: 'Behavior',
            icon_name: 'preferences-system-symbolic',
        });

        const windows = new Adw.PreferencesGroup({
            title: 'Windows',
            description: 'Show a solid bar when a window reaches it, and stay transparent on an empty desktop or in the overview.',
        });
        const adaptiveRow = new Adw.SwitchRow({
            title: 'Adaptive mode',
            subtitle: 'Change opacity when a window touches the top bar',
        });
        settings.bind('adaptive', adaptiveRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        const adaptiveOpacityRow = percentRow(settings, 'adaptive-opacity',
            'Opacity with a window', 'Used while a window touches the top bar');
        settings.bind('adaptive', adaptiveOpacityRow, 'sensitive', Gio.SettingsBindFlags.GET);
        windows.add(adaptiveRow);
        windows.add(adaptiveOpacityRow);
        behavior.add(windows);

        const animation = new Adw.PreferencesGroup({title: 'Animation'});
        const durationRow = new Adw.SpinRow({
            title: 'Fade duration',
            subtitle: 'Milliseconds. 0 switches instantly',
            adjustment: new Gtk.Adjustment({lower: 0, upper: 1000, step_increment: 50, page_increment: 100}),
        });
        settings.bind('transition-duration', durationRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        animation.add(durationRow);
        behavior.add(animation);

        const reset = new Adw.PreferencesGroup({title: 'Reset'});
        const resetRow = new Adw.ActionRow({
            title: 'Restore defaults',
            subtitle: 'Fully transparent, adaptive mode off. Only affects this extension',
        });
        const resetButton = new Gtk.Button({
            label: 'Reset All',
            valign: Gtk.Align.CENTER,
            css_classes: ['destructive-action'],
        });
        resetButton.connect('clicked', () => {
            for (const key of settings.settings_schema.list_keys())
                settings.reset(key);
        });
        resetRow.add_suffix(resetButton);
        resetRow.set_activatable_widget(resetButton);
        reset.add(resetRow);
        behavior.add(reset);
        window.add(behavior);

        window.connect('close-request', () => {
            settings.disconnect(colorSettingsId);
            colorButton.disconnect(colorButtonId);
            return false;
        });
    }
}

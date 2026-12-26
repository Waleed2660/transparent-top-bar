import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Preferences from './prefs.js';
import {settings} from './shell-mocks.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

function drain() {
    const context = GLib.MainContext.default();
    while (context.pending())
        context.iteration(false);
}

function findAll(widget, predicate, results = []) {
    if (predicate(widget))
        results.push(widget);
    for (let child = widget.get_first_child(); child; child = child.get_next_sibling())
        findAll(child, predicate, results);
    return results;
}

function rowFor(window, title) {
    return findAll(window, w => w instanceof Adw.PreferencesRow && w.title === title)[0];
}

function inside(row, type) {
    return findAll(row, w => w instanceof type)[0];
}

Adw.init();
for (const key of settings.settings_schema.list_keys())
    settings.reset(key);
const window = new Adw.PreferencesWindow();
new Preferences().fillPreferencesWindow(window);

const pages = findAll(window, w => w instanceof Adw.PreferencesPage && w.title);
assert(pages.map(p => p.title).join() === 'Appearance,Behavior', 'Expected Appearance and Behavior pages');

const colorButton = inside(rowFor(window, 'Color'), Gtk.ColorDialogButton);
const opacity = inside(rowFor(window, 'Opacity'), Gtk.Scale);
const shadow = rowFor(window, 'Text and icon shadow');
const adaptive = rowFor(window, 'Adaptive mode');
const adaptiveRow = rowFor(window, 'Opacity with a window');
const adaptiveOpacity = inside(adaptiveRow, Gtk.Scale);
const duration = rowFor(window, 'Fade duration');
const reset = findAll(window, w => w instanceof Gtk.Button && w.get_label() === 'Reset All')[0];
assert(colorButton && opacity && shadow && adaptive && adaptiveOpacity && duration && reset,
    'Preferences controls were not constructed');

assert(opacity.get_value() === 0 && !shadow.active && !adaptive.active &&
    adaptiveOpacity.get_value() === 100 && duration.value === 250, 'Defaults not shown');
assert(!adaptiveRow.sensitive, 'Adaptive opacity editable while adaptive mode is off');

const rgba = new Gdk.RGBA();
rgba.parse('#336699');
colorButton.rgba = rgba;
opacity.set_value(45);
shadow.active = true;
adaptive.active = true;
adaptiveOpacity.set_value(80);
duration.value = 400;
drain();
assert(settings.get_string('background-color') === '#336699', 'Color not saved');
assert(settings.get_int('opacity') === 45, 'Opacity not saved');
assert(settings.get_boolean('text-shadow'), 'Shadow not saved');
assert(settings.get_boolean('adaptive') && adaptiveRow.sensitive, 'Adaptive not saved');
assert(settings.get_int('adaptive-opacity') === 80, 'Adaptive opacity not saved');
assert(settings.get_int('transition-duration') === 400, 'Duration not saved');

settings.set_string('background-color', '#ff0000');
settings.set_int('opacity', 10);
drain();
assert(colorButton.rgba.red === 1 && colorButton.rgba.blue === 0, 'External color change not shown');
assert(opacity.get_value() === 10, 'External opacity change not shown');
settings.set_string('background-color', 'garbage');
drain();
assert(colorButton.rgba.red === 0 && colorButton.rgba.green === 0, 'Invalid color not shown as black');

reset.emit('clicked');
drain();
for (const key of settings.settings_schema.list_keys())
    assert(settings.get_user_value(key) === null, `Reset All left ${key} modified`);
assert(opacity.get_value() === 0 && !adaptive.active && !adaptiveRow.sensitive &&
    duration.value === 250 && colorButton.rgba.red === 0, 'Reset not reflected in UI');

window.emit('close-request');
settings.set_string('background-color', '#00ff00');
drain();
assert(colorButton.rgba.green === 0, 'Closed preferences retained color handler');
window.destroy();
settings.reset('background-color');
print('PASS: preferences: two pages, all controls save and follow external changes, invalid color, Reset All, close cleanup');

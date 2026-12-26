import GLib from 'gi://GLib';
import TransparentTopBar, {buildStyle, parseColor} from './extension.js';
import {
    Main, Meta, Panel, Window, loginManager, settings, windowActors, windows,
} from './shell-mocks.js';

function assert(condition, message) {
    if (!condition)
        throw new Error(message);
}

function drain() {
    const context = GLib.MainContext.default();
    while (context.pending())
        context.iteration(false);
}

function resetAll() {
    for (const key of settings.settings_schema.list_keys())
        settings.reset(key);
}

function handlerCount() {
    return Main.layoutManager.handlers.size + Main.overview.handlers.size +
        Main.sessionMode.handlers.size + loginManager.handlers.size +
        global.window_group.handlers.size + global.window_manager.handlers.size +
        windowActors.reduce((sum, actor) => sum + actor.handlers.size, 0);
}

function assertClean(panel, style = 'color: red;') {
    assert(panel.classes.size === 1 && panel.classes.has('existing-theme-class'),
        `Extension classes leaked: ${[...panel.classes]}`);
    assert(panel.style === style, `Inline style was not restored: ${panel.style}`);
}

function background(panel) {
    return /background-color: (rgba\([^)]*\))/.exec(panel.style)?.[1];
}

// Pure helpers
assert(parseColor('#336699').join() === '51,102,153', 'parseColor failed');
assert(parseColor('#ABCDEF') !== null, 'Uppercase hex rejected');
for (const bad of ['', '#fff', 'red', '#12345g', '336699'])
    assert(parseColor(bad) === null, `Invalid color accepted: ${bad}`);
assert(buildStyle(null, [0, 0, 0], 0, 250) ===
    'background-color: rgba(0, 0, 0, 0.00); transition-duration: 250ms;', 'buildStyle without base');
assert(buildStyle('color: red', [1, 2, 3], 100, 0).startsWith('color: red; background-color: rgba(1, 2, 3, 1.00)'),
    'buildStyle did not preserve original style');

resetAll();
const extension = new TransparentTopBar();
extension.disable();
extension.enable();
assert(Main.panel.classes.has('transparent-top-bar'), 'Missing panel class');
assert(background(Main.panel) === 'rgba(0, 0, 0, 0.00)', 'Default is not fully transparent');
assert(Main.panel.style.startsWith('color: red; '), 'Original inline style not preserved');
assert(Main.panel.style.includes('transition-duration: 250ms;'), 'Default fade missing');
assert(!Main.panel.classes.has('transparent-top-bar-text-shadow'), 'Shadow on by default');
assert(global.window_group.handlers.size === 0, 'Window tracking active by default');
const baseHandlers = handlerCount();
extension.enable();
assert(handlerCount() === baseHandlers, 'Repeated enable duplicated signals');

// Appearance settings
settings.set_string('background-color', '#336699');
settings.set_int('opacity', 40);
assert(background(Main.panel) === 'rgba(51, 102, 153, 0.40)', 'Color/opacity not applied');
settings.set_int('transition-duration', 0);
assert(Main.panel.style.includes('transition-duration: 0ms;'), 'Fade duration not applied');
settings.set_boolean('text-shadow', true);
assert(Main.panel.classes.has('transparent-top-bar-text-shadow'), 'Shadow not applied');
settings.set_boolean('text-shadow', false);
assert(!Main.panel.classes.has('transparent-top-bar-text-shadow'), 'Shadow not removed');
settings.set_string('background-color', 'not-a-color');
assert(background(Main.panel) === 'rgba(0, 0, 0, 0.40)', 'Invalid color did not fall back');
resetAll();
assert(background(Main.panel) === 'rgba(0, 0, 0, 0.00)', 'Reset did not restore transparency');

// Adaptive mode
const nearWindow = new Window(32);
const actor = new Meta.WindowActor();
windows.push(nearWindow);
windowActors.push(actor);
assert(background(Main.panel) === 'rgba(0, 0, 0, 0.00)', 'Window affected panel with adaptive off');
settings.set_boolean('adaptive', true);
assert(actor.handlers.size === 2, 'Existing window actor not tracked');
assert(global.window_group.handlers.size === 2 && global.window_manager.handlers.size === 1,
    'Window tracking signals missing');
assert(background(Main.panel) === 'rgba(0, 0, 0, 1.00)', 'Touching window did not make panel solid');

nearWindow.y = 200;
actor.emit('notify::allocation');
actor.emit('notify::allocation');
const callsBefore = Main.panel.setStyleCalls;
drain();
assert(background(Main.panel) === 'rgba(0, 0, 0, 0.00)', 'Moved window did not restore transparency');
assert(Main.panel.setStyleCalls === callsBefore + 1, 'Allocation updates were not coalesced');

nearWindow.y = 10;
settings.set_int('adaptive-opacity', 70);
assert(background(Main.panel) === 'rgba(0, 0, 0, 0.70)', 'Adaptive opacity not applied');
nearWindow.minimized = true;
actor.emit('notify::visible');
drain();
assert(background(Main.panel) === 'rgba(0, 0, 0, 0.00)', 'Minimized window counted');
nearWindow.minimized = false;
for (const [property, value] of [['primary', false], ['skip_taskbar', true], ['type', Meta.WindowType.DESKTOP]]) {
    const previous = nearWindow[property];
    nearWindow[property] = value;
    global.window_manager.emit('switch-workspace');
    drain();
    assert(background(Main.panel) === 'rgba(0, 0, 0, 0.00)', `Window with ${property}=${value} counted`);
    nearWindow[property] = previous;
}
global.window_manager.emit('switch-workspace');
drain();
assert(background(Main.panel) === 'rgba(0, 0, 0, 0.70)', 'Workspace switch did not re-evaluate');

Main.overview.emit('showing');
assert(background(Main.panel) === 'rgba(0, 0, 0, 0.00)', 'Overview is not transparent');
Main.overview.emit('hiding');
assert(background(Main.panel) === 'rgba(0, 0, 0, 0.70)', 'Leaving overview did not restore adaptive state');
Main.sessionMode.hasWindows = false;
Main.sessionMode.emit('updated');
assert(background(Main.panel) === 'rgba(0, 0, 0, 0.00)', 'Session without windows not transparent');
Main.sessionMode.hasWindows = true;
Main.sessionMode.emit('updated');

const newActor = new Meta.WindowActor();
global.window_group.emit('child-added', newActor);
global.window_group.emit('child-added', {notAWindowActor: true});
assert(newActor.handlers.size === 2, 'New window actor not tracked');
global.window_group.emit('child-removed', newActor);
assert(newActor.handlers.size === 0, 'Removed window actor still tracked');
drain();

settings.set_boolean('adaptive', false);
assert(actor.handlers.size === 0 && global.window_group.handlers.size === 0 &&
    global.window_manager.handlers.size === 0, 'Disabling adaptive mode leaked handlers');
assert(background(Main.panel) === 'rgba(0, 0, 0, 0.00)', 'Adaptive off did not restore normal opacity');
settings.set_boolean('adaptive', true);

// Another component replacing the inline style is respected
Main.panel.style = 'font-size: 12px;';
settings.set_int('opacity', 20);
assert(Main.panel.style.startsWith('font-size: 12px; ') && !Main.panel.style.includes('color: red'),
    'External inline style was not adopted as the new base');

// Panel replacement on monitor change, startup and resume
let previous = Main.panel;
Main.panel = new Panel();
Main.layoutManager.emit('monitors-changed');
assertClean(previous, 'font-size: 12px;');
assert(Main.panel.classes.has('transparent-top-bar'), 'Monitor change did not apply');
previous = Main.panel;
Main.panel = new Panel();
Main.layoutManager.emit('startup-complete');
assertClean(previous);
previous = Main.panel;
Main.panel = new Panel();
loginManager.emit('prepare-for-sleep', true);
assert(!Main.panel.classes.has('transparent-top-bar'), 'Suspend changed panel');
loginManager.emit('prepare-for-sleep', false);
assertClean(previous);
assert(Main.panel.classes.has('transparent-top-bar'), 'Resume did not apply');

// Disable with a pending idle update
actor.emit('notify::allocation');
extension.disable();
drain();
assertClean(Main.panel);
assert(handlerCount() === 0, 'Disable leaked signal handlers');
settings.set_int('opacity', 90);
assertClean(Main.panel);
extension.enable();
assert(background(Main.panel) === 'rgba(0, 0, 0, 0.70)' && actor.handlers.size === 2,
    'Preferences not preserved across disable/enable');
extension.disable();

// Disabling restores a null inline style exactly
Main.panel = new Panel(null);
extension.enable();
extension.disable();
assert(Main.panel.style === null, 'Null inline style not restored');
Main.panel = new Panel();

for (let cycle = 0; cycle < 25; cycle++) {
    extension.enable();
    extension.disable();
    assertClean(Main.panel);
    assert(handlerCount() === 0, 'Repeated cycles leaked signals');
}

loginManager.failSignal = 'prepare-for-sleep';
let failed = false;
try {
    extension.enable();
} catch (error) {
    failed = error.message.includes('Cannot connect');
}
assert(failed, 'Failed enable was hidden');
assert(handlerCount() === 0, 'Failed enable leaked handlers');
assertClean(Main.panel);
loginManager.failSignal = null;

previous = Main.panel;
Main.panel = null;
failed = false;
try {
    extension.enable();
} catch (error) {
    failed = error.message.includes('panel is unavailable');
}
assert(failed, 'Missing panel was hidden');
assert(handlerCount() === 0, 'Missing panel leaked handlers');
Main.panel = previous;
extension.enable();
extension.disable();
assertClean(Main.panel);
resetAll();
print('PASS: lifecycle: appearance settings, invalid color fallback, adaptive mode (touch, minimize, monitor, skip-taskbar, desktop, workspace, overview, session), coalescing, inline style restore, panel replacement, resume, cleanup, failed-enable recovery');

import Gio from 'gi://Gio';

export const settings = new Gio.Settings({
    schema_id: 'org.gnome.shell.extensions.transparent-top-bar',
});

export class Extension {
    getSettings() {
        return settings;
    }
}

export class ExtensionPreferences extends Extension {}

export class SignalEmitter {
    constructor() {
        this.handlers = new Map();
        this.nextId = 1;
        this.failSignal = null;
    }

    connect(signal, callback) {
        if (signal === this.failSignal)
            throw new Error(`Cannot connect ${signal}`);
        const id = this.nextId++;
        this.handlers.set(id, [signal, callback]);
        return id;
    }

    disconnect(id) {
        if (!this.handlers.delete(id))
            throw new Error(`Unknown signal connection ${id}`);
    }

    emit(signal, ...args) {
        for (const [name, callback] of [...this.handlers.values()]) {
            if (name === signal)
                callback(this, ...args);
        }
    }
}

export const Meta = {
    WindowType: {NORMAL: 0, DESKTOP: 1},
    WindowActor: class extends SignalEmitter {},
};

export class Window {
    constructor(y) {
        this.y = y;
        this.minimized = false;
        this.skip_taskbar = false;
        this.type = Meta.WindowType.NORMAL;
        this.primary = true;
    }

    is_on_primary_monitor() {
        return this.primary;
    }

    showing_on_its_workspace() {
        return !this.minimized;
    }

    is_hidden() {
        return this.minimized;
    }

    get_window_type() {
        return this.type;
    }

    get_frame_rect() {
        return {y: this.y};
    }
}

export class Panel {
    constructor(style = 'color: red;') {
        this.classes = new Set(['existing-theme-class']);
        this.style = style;
        this.setStyleCalls = 0;
    }

    add_style_class_name(name) {
        this.classes.add(name);
    }

    remove_style_class_name(name) {
        this.classes.delete(name);
    }

    get_style() {
        return this.style;
    }

    set_style(style) {
        this.setStyleCalls++;
        this.style = style;
    }

    get_transformed_position() {
        return [0, 0];
    }

    get_height() {
        return 32;
    }
}

const overview = new SignalEmitter();
overview.visible = false;
const sessionMode = new SignalEmitter();
sessionMode.hasWindows = true;

export const Main = {
    panel: new Panel(),
    layoutManager: new SignalEmitter(),
    overview,
    sessionMode,
};
export const loginManager = new SignalEmitter();
export const getLoginManager = () => loginManager;

export const windows = [];
export const windowActors = [];
globalThis.global = {
    window_group: new SignalEmitter(),
    window_manager: new SignalEmitter(),
    workspace_manager: {
        get_active_workspace: () => ({list_windows: () => windows}),
    },
    get_window_actors: () => windowActors,
};

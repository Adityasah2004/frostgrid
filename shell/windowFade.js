import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

const SHOWN_TYPES = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG];

/** Fades a grid's cards out while any window is open on its monitor, and back when the desktop is clear. */
export class WindowFade {
    constructor(grid, settings) {
        this._grid = grid;
        this._settings = settings;
        this._shown = true;
        this._idle = 0;
        const later = () => this._later();
        this._ids = [
            [global.display, global.display.connect('restacked', later)],
            [global.display, global.display.connect('window-entered-monitor', later)],
            [global.display, global.display.connect('window-left-monitor', later)],
            [global.workspace_manager, global.workspace_manager.connect('active-workspace-changed', later)],
            ...['map', 'minimize', 'unminimize', 'destroy'].map(s => [global.window_manager, global.window_manager.connect(s, later)]),
            [settings, settings.connect('changed::hide-with-windows', later)],
        ];
        this._later();
    }

    destroy() {
        if (this._idle) GLib.Source.remove(this._idle);
        this._idle = 0;
        this._ids.forEach(([o, id]) => o.disconnect(id));
        this._ids = [];
    }

    _later() {
        if (this._idle) return;
        this._idle = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
            this._idle = 0;
            this.sync();
            return GLib.SOURCE_REMOVE;
        });
    }

    _covered() {
        if (this._grid.peeking || !this._settings.get_boolean('hide-with-windows')) return false;
        const monitor = this._grid.monitorIndex;
        const workspace = global.workspace_manager.get_active_workspace();
        return global.get_window_actors().some(actor => {
            const w = actor.meta_window;
            return w && !actor.is_destroyed() && !w.minimized && SHOWN_TYPES.includes(w.get_window_type())
                && w.located_on_workspace(workspace) && (monitor === null || w.get_monitor() === monitor);
        });
    }

    sync() {
        const show = !this._covered();
        if (show === this._shown) return;
        this._shown = show;
        const layer = this._grid.layer;
        layer.remove_all_transitions();
        if (show) layer.show();
        layer.ease({
            opacity: show ? 255 : 0,
            scale_x: show ? 1 : 0.97,
            scale_y: show ? 1 : 0.97,
            duration: show ? 260 : 180,
            mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
            onStopped: finished => { if (finished && !show) layer.hide(); },
        });
    }
}

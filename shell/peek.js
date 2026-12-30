import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const KEY = 'peek-shortcut';
const HOLD_MS = 300;
const DIM = 'background-color: rgba(0,0,0,0.5);';

/** Brings the cards up over the open windows: while the shortcut is held, or until Esc or a click if it was tapped. */
export class Peek {
    constructor(settings, grids) {
        this._grids = grids;
        this._open = null;
        this._leave = null;
        Main.wm.addKeybinding(KEY, settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.POPUP,
            (_display, _window, _event, binding) => { if (this._open) this.close(); else this._show(binding.get_mask()); });
    }

    destroy() {
        Main.wm.removeKeybinding(KEY);
        this.close(true);
    }

    _show(mask) {
        this._leave?.();
        if (Main.overview.visible || this._grids().length === 0) return;
        const grab = Main.pushModal(global.stage, { actionMode: Shell.ActionMode.POPUP });
        const group = new St.Widget({ name: 'gridgetsPeek', width: global.stage.width, height: global.stage.height });
        const dim = new St.Widget({ style: DIM, width: global.stage.width, height: global.stage.height, opacity: 0 });
        group.add_child(dim);
        Main.layoutManager.uiGroup.insert_child_above(group, global.window_group);
        const grids = this._grids();
        for (const grid of grids) {
            grid.get_parent().remove_child(grid);
            group.add_child(grid);
            grid.setPeeking(() => this.close());
        }
        dim.ease({ opacity: 255, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_QUAD });

        const since = Date.now();
        const held = () => mask !== 0 && (global.get_pointer()[2] & mask) !== 0;
        let holding = held();
        this._open = {
            grab, group, dim, grids,
            ids: [
                [global.stage, global.stage.connect('captured-event', (_s, event) => {
                    const type = event.type();
                    if (type === Clutter.EventType.KEY_PRESS && event.get_key_symbol() === Clutter.KEY_Escape) {
                        this.close();
                        return Clutter.EVENT_STOP;
                    }
                    if (type === Clutter.EventType.KEY_RELEASE && holding && !held()) {
                        holding = false;
                        if (Date.now() - since >= HOLD_MS) this.close();
                    }
                    return Clutter.EVENT_PROPAGATE;
                })],
                [global.display, global.display.connect('window-created', () => this.close())],
                [Main.overview, Main.overview.connect('showing', () => this.close(true))],
            ],
        };
    }

    close(now = false) {
        if (!this._open) {
            if (now) this._leave?.();
            return;
        }
        const { grab, group, dim, grids, ids } = this._open;
        this._open = null;
        ids.forEach(([o, id]) => o.disconnect(id));
        Main.popModal(grab);
        let left = false;
        const leave = () => {
            if (left) return;
            left = true;
            this._leave = null;
            for (const grid of grids) {
                if (grid.get_parent() !== group) continue;
                group.remove_child(grid);
                Main.layoutManager._backgroundGroup.add_child(grid);
            }
            group.destroy();
        };
        grids.forEach(grid => grid.setPeeking(null));
        if (now) {
            leave();
            return;
        }
        this._leave = leave;
        dim.ease({ opacity: 0, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_QUAD, onStopped: leave });
    }
}

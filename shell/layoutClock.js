import GLib from 'gi://GLib';
import { activeLayoutId, getLayouts, layoutDue, nowSeconds, switchLayout } from '../utils/layouts.js';

/** Switches to a layout when its start time comes round. */
export class LayoutClock {
    constructor(settings, onSwitch) {
        this._settings = settings;
        this._onSwitch = onSwitch;
        this._timer = 0;
        this._id = settings.connect('changed::layouts', () => this._sync());
        this._sync();
    }

    destroy() {
        this._settings.disconnect(this._id);
        if (this._timer) GLib.Source.remove(this._timer);
        this._timer = 0;
    }

    _sync() {
        const needed = getLayouts(this._settings).some(l => l.from);
        if (!needed && this._timer) {
            GLib.Source.remove(this._timer);
            this._timer = 0;
        } else if (needed && !this._timer) {
            this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 20, () => { this._check(); return GLib.SOURCE_CONTINUE; });
            this._check();
        }
    }

    _check() {
        const due = layoutDue(getLayouts(this._settings), this._settings.get_int64('layout-switched-at'));
        if (!due) return;
        if (due === activeLayoutId(this._settings)) {
            this._settings.set_int64('layout-switched-at', nowSeconds());
            return;
        }
        const layout = switchLayout(this._settings, due);
        if (layout) this._onSwitch(layout.name);
    }
}

import { layoutText } from './stacks.js';
import { activeLayoutId } from './layouts.js';

const LIMIT = 40;

/** Undo and redo for the cards on the desktop, wherever the edit came from. Kept while the screen is locked. */
class History {
    constructor() {
        this._past = [];
        this._future = [];
        this._now = null;
        this._layout = null;
        this._silent = null;
    }

    start(settings) {
        this._settings = settings;
        this._id = settings.connect('changed::widgets', () => this._record());
        this._record();
    }

    stop() {
        this._settings?.disconnect(this._id);
        this._settings = null;
    }

    /** The next save of exactly this text is housekeeping, not an edit. */
    silence(json) {
        this._silent = json;
    }

    _record() {
        const json = this._settings.get_string('widgets');
        const layout = activeLayoutId(this._settings);
        if (layout !== this._layout) {
            // Undoing across layouts would put one layout's cards into another.
            this._past = [];
            this._future = [];
        } else if (this._now !== null && json !== this._silent && layoutText(json) !== layoutText(this._now)) {
            this._past.push(this._now);
            if (this._past.length > LIMIT) this._past.shift();
            this._future = [];
        }
        this._silent = null;
        this._now = json;
        this._layout = layout;
    }

    get canUndo() { return this._past.length > 0; }
    get canRedo() { return this._future.length > 0; }

    undo() { this._step(this._past, this._future); }
    redo() { this._step(this._future, this._past); }

    _step(from, to) {
        const json = from.pop();
        if (json === undefined || !this._settings) return;
        to.push(this._now);
        this.silence(json);
        this._settings.set_string('widgets', json);
    }
}

export const history = new History();

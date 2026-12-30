import St from 'gi://St';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import { createCard } from './kit.js';
import { attachButtonFeedback } from '../../shell/widgetUIUtils.js';
import { followIsle } from '../../utils/isleClient.js';
import { getGridgetsDataDir, loadJsonFromFileAsync, resolveTextOnAccentColor, saveJsonToFile } from '../../utils/widgetUtils.js';

/**
 * Isle's own list while Isle runs, so ticking a task in either place ticks both.
 * Without Isle the card keeps its own list in a file.
 */
export function createTodoNode(config, w, h, x, y) {
    const file = GLib.build_filenamev([getGridgetsDataDir('todos'), `todos-${config.id}.json`]);
    let own = [], fromIsle = null, isle = null, adding = false, draft = '', readable = false;
    const tasks = () => fromIsle ?? own;
    const save = () => { if (readable) saveJsonToFile(file, { tasks: own }); };
    const act = (method, signature, args, locally) => {
        if (fromIsle) { isle.call(method, signature, args); return; }
        locally();
        save();
        ui.refresh();
    };

    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const left = tasks().filter(t => !t.done).length;
        const add = ui.button(ui.icon(adding ? 'window-close-symbolic' : 'list-add-symbolic', { size: 13 }), () => { adding = !adding; draft = ''; ui.refresh(); }, { round: 22 });
        const count = ui.text(left, { size: 13, weight: 600, color: ui.accent, digits: true });
        const children = [ui.heading('Tasks', ui.row([...(left ? [count] : []), add], { gap: 8 }))];
        if (adding) {
            const entry = new St.Entry({ hint_text: 'New task, then Enter', text: draft, can_focus: true, x_expand: true });
            entry.clutter_text.connect('text-changed', () => { draft = entry.text; });
            entry.clutter_text.connect('activate', () => {
                const text = entry.text.trim();
                adding = false;
                draft = '';
                if (text) act('Add', '(s)', [text], () => own.push({ text, done: false }));
                ui.refresh();
            });
            entry.clutter_text.connect('key-press-event', (_a, e) => {
                if (e.get_key_symbol() !== Clutter.KEY_Escape) return Clutter.EVENT_PROPAGATE;
                adding = false;
                draft = '';
                ui.refresh();
                return Clutter.EVENT_STOP;
            });
            children.push(entry);
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { if (adding && !ui.gone() && entry.get_stage()) entry.grab_key_focus(); return GLib.SOURCE_REMOVE; });
        }
        if (tasks().length === 0) {
            if (!adding) children.push(ui.text(width > 180 ? 'Press + to add a task' : 'All clear', { alpha: 0.6, x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.CENTER }));
        } else {
            const lines = [...tasks()].sort((a, b) => a.done - b.done).map(t => row(t, height > 170));
            // Two columns in a wide card once one would not hold them.
            const two = width > 380 * ui.u && lines.length * 28 * ui.u > height - 34 * ui.u;
            const half = two ? Math.ceil(lines.length / 2) : lines.length;
            const parts = [lines.slice(0, half), ...(two ? [lines.slice(half)] : [])].map(l => ui.column(l, { gap: 9, x_expand: true, y_align: Clutter.ActorAlign.START }));
            const both = ui.row(parts, { gap: 20, x_expand: true });
            both.layout_manager.homogeneous = true;
            const list = ui.column([both], { x_expand: true });
            children.push(new St.ScrollView({ child: list, style_class: 'vfade', x_expand: true, y_expand: true, hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.EXTERNAL }));
        }
        ui.body.add_child(ui.column(children, { gap: 9, x_expand: true, y_expand: true }));
    });

    function row(task, wrap) {
        const size = Math.round(17 * ui.u);
        const tick = new St.Button({
            can_focus: true, y_align: Clutter.ActorAlign.CENTER,
            style: `width: ${size - 2}px; height: ${size - 2}px; padding: 0; border-radius: ${size}px; border: 1px solid ${task.done ? ui.accent : ui.ink(0.4)}; background-color: ${task.done ? ui.accent : 'transparent'};`,
            child: task.done ? ui.icon('object-select-symbolic', { size: 11, color: resolveTextOnAccentColor(ui.accent), x_align: Clutter.ActorAlign.CENTER }) : null,
        });
        tick.connect('clicked', () => act('SetDone', '(tb)', [task.id, !task.done], () => { task.done = !task.done; }));
        attachButtonFeedback(tick);
        const label = ui.text('', { size: 13, weight: 500, alpha: task.done ? 0.45 : 1, x_expand: true, wrap });
        const words = GLib.markup_escape_text(task.text, -1);
        label.clutter_text.set_markup(task.done ? `<s>${words}</s>` : words);
        const remove = ui.button(ui.icon('window-close-symbolic', { size: 11, alpha: 0.6 }), () => act('Remove', '(t)', [task.id], () => { own = own.filter(t => t !== task); }), { round: 18, fill: 0, visible: false });
        const line = ui.row([tick, label, remove], { gap: 9, x_expand: true, reactive: true, track_hover: true });
        line.connect('notify::hover', () => { remove.visible = line.hover; });
        return line;
    }

    loadJsonFromFileAsync(file, (saved, error) => {
        if (ui.gone()) return;
        readable = !error;
        own = (saved?.tasks ?? []).filter(t => typeof t?.text === 'string').map(t => ({ text: t.text, done: Boolean(t.done) }));
        isle = followIsle('Todo1', 'Items', items => {
            if (ui.gone()) return;
            fromIsle = Array.isArray(items) ? items.map(i => ({ id: i.id, text: i.title, done: i.done })) : null;
            ui.refresh();
        });
        ui.refresh();
    });
    ui.cleanup(() => isle?.close());
    ui.refresh();
    return ui.node;
}

import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import { createCard } from './cards/kit.js';
import { getGridgetsDataDir, loadJsonFromFileAsync, saveJsonToFile } from '../utils/widgetUtils.js';

const { CENTER } = Clutter.ActorAlign;
const POLL_MS = 1000;
const KEEP = 25;

/** What was copied lately; press one to copy it again. Long entries wrap when there is room, wide cards use two columns. */
export function createClipboardNode(config, w, h, x, y) {
    const file = GLib.build_filenamev([getGridgetsDataDir('clipboard'), `clipboard-${config.id}.json`]);
    const clipboard = St.Clipboard.get_default();
    let entries = [], loaded = false;
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const children = height > 90 ? [ui.heading(width > 170 ? 'Clipboard History' : 'Clipboard')] : [];
        if (entries.length === 0) {
            children.push(ui.text('Nothing copied yet', { alpha: 0.6, x_expand: true, y_expand: true, x_align: CENTER }));
            ui.body.add_child(ui.column(children, { x_expand: true, y_expand: true }));
            return;
        }
        const columns = width > 400 * ui.u ? 2 : 1;
        // Few entries in a big card may take more lines each.
        const lines = Math.max(1, Math.min(3, Math.floor(height / (30 * ui.u) / Math.ceil(entries.length / columns))));
        const lists = [...Array(columns)].map(() => ui.column([], { gap: 5, x_expand: true, y_align: Clutter.ActorAlign.START }));
        entries.forEach((entry, i) => {
            const label = ui.text(entry.replace(/\s+/g, ' ').trim().slice(0, 300), { size: 13, wrap: lines > 1, x_expand: true });
            if (lines > 1) label.clutter_text.get_layout().set_height(-lines);
            const paint = a => `padding: ${Math.round(6 * ui.u)}px ${Math.round(9 * ui.u)}px; border-radius: ${Math.round(9 * ui.u)}px; background-color: ${ui.ink(a)};`;
            const b = new St.Button({ child: label, reactive: true, can_focus: true, track_hover: true, x_expand: true, style: paint(0.07) });
            label.x_align = Clutter.ActorAlign.START;
            if (lines > 1) b.style += ` max-height: ${Math.round(lines * 17 * ui.u)}px;`;
            const height0 = b.style.slice(paint(0.07).length);
            b.connect('notify::hover', () => { b.style = paint(b.hover ? 0.14 : 0.07) + height0; });
            b.connect('clicked', () => clipboard.set_text(St.ClipboardType.CLIPBOARD, entry));
            lists[i % columns].add_child(b);
        });
        const both = ui.row(lists, { gap: 6, x_expand: true });
        both.layout_manager.homogeneous = true;
        children.push(new St.ScrollView({ child: ui.column([both], { x_expand: true }), style_class: 'vfade', x_expand: true, y_expand: true, hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.EXTERNAL }));
        ui.body.add_child(ui.column(children, { gap: 7, x_expand: true, y_expand: true }));
    });
    loadJsonFromFileAsync(file, saved => {
        if (ui.gone()) return;
        if (Array.isArray(saved?.history)) entries = saved.history.filter(e => typeof e === 'string');
        loaded = true;
        ui.refresh();
    });
    const timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, POLL_MS, () => {
        clipboard.get_text(St.ClipboardType.CLIPBOARD, (_c, text) => {
            if (ui.gone() || !loaded || !text?.trim() || entries[0] === text) return;
            entries = [text, ...entries.filter(e => e !== text)].slice(0, KEEP);
            saveJsonToFile(file, { history: entries });
            ui.refresh();
        });
        return GLib.SOURCE_CONTINUE;
    });
    ui.cleanup(() => GLib.Source.remove(timer));
    ui.refresh();
    return ui.node;
}

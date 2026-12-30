import St from 'gi://St';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import { createCard } from './cards/kit.js';
import { getGridgetsDataDir, loadJsonFromFileAsync, saveJsonToFile, saveJsonToFileSync } from '../utils/widgetUtils.js';

const FIRST_NOTE = 'Quick Note\n- [ ] Task 1\n- [x] Task 2\n\n**Click the pen icon to edit**';
const SAVE_MS = 500;
const RULES = [
    [/\*\*(.*?)\*\*/g, '<b>$1</b>'], [/\*(.*?)\*/g, '<i>$1</i>'],
    [/^- \[ \]/gm, '[ ] '], [/^- \[x\]/gm, '[x] '],
    [/^### (.*$)/gm, '<span size="large" weight="bold">$1</span>'],
    [/^## (.*$)/gm, '<span size="x-large" weight="bold">$1</span>'],
    [/^# (.*$)/gm, '<span size="xx-large" weight="bold">$1</span>'],
];
const markup = text => RULES.reduce((t, [from, to]) => t.replace(from, to), GLib.markup_escape_text(text, -1));

/** A note in simple Markdown. Short ones are set large, long ones small and then they scroll. */
export function createNotesNode(config, w, h, x, y) {
    const file = GLib.build_filenamev([getGridgetsDataDir('notes'), `notes-${config.id}.json`]);
    let note = FIRST_NOTE, editing = false, caret = -1, later = 0;
    const saveSoon = () => {
        if (later) GLib.Source.remove(later);
        later = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SAVE_MS, () => { later = 0; saveJsonToFile(file, { notes: note }); return GLib.SOURCE_REMOVE; });
    };
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const pen = ui.button(ui.icon(editing ? 'object-select-symbolic' : 'document-edit-symbolic', { size: 13, alpha: 0.8 }), () => {
            editing = !editing;
            caret = -1;
            ui.refresh();
        }, { round: 24, fill: 0.08 });
        const room = height - 30 * ui.u;
        const heads = (note.match(/^#+ /gm) ?? []).length;
        const px = ui.fit(note, width - 4, room / (1 + heads * 0.12), { wrap: true, min: Math.max(11, 11 * ui.u), max: Math.max(15, 17 * ui.u) });
        let content;
        if (editing) {
            content = new St.Entry({ text: note, can_focus: true, x_expand: true, style: `font-size: ${px}px; color: ${ui.ink(1)}; background-color: transparent; border: none; box-shadow: none; padding: 0;` });
            const { clutter_text: t } = content;
            t.set({ single_line_mode: false, line_wrap: true, activatable: false });
            t.connect('text-changed', () => { note = content.text; saveSoon(); });
            t.connect('cursor-changed', () => { caret = t.cursor_position; });
            t.connect('key-press-event', (_a, e) => {
                if (e.get_key_symbol() !== Clutter.KEY_Escape) return Clutter.EVENT_PROPAGATE;
                editing = false;
                ui.refresh();
                return Clutter.EVENT_STOP;
            });
            const at = caret;
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                if (editing && !ui.gone() && content.get_stage()) { content.grab_key_focus(); t.set_selection(at, at); }
                return GLib.SOURCE_REMOVE;
            });
        } else {
            content = ui.text('', { px, wrap: true, x_expand: true, y_align: Clutter.ActorAlign.START });
            content.clutter_text.ellipsize = 0;
            content.clutter_text.set_markup(markup(note));
        }
        const scroll = new St.ScrollView({ child: ui.column([content], { x_expand: true }), x_expand: true, y_expand: true, hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.EXTERNAL });
        ui.body.add_child(ui.column([ui.heading(width > 105 * ui.u ? 'Quick Notes' : 'Notes', pen), scroll], { gap: 6, x_expand: true, y_expand: true }));
    });
    loadJsonFromFileAsync(file, (saved, error) => {
        if (ui.gone() || editing) return;
        if (typeof saved?.notes === 'string') { note = saved.notes; ui.refresh(); } else if (!error) { saveJsonToFile(file, { notes: note }); }
    });
    ui.cleanup(() => {
        if (!later) return;
        GLib.Source.remove(later);
        saveJsonToFileSync(file, { notes: note });
    });
    ui.refresh();
    return ui.node;
}

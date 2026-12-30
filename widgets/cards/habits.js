import St from 'gi://St';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import { createCard } from './kit.js';
import { attachButtonFeedback } from '../../shell/widgetUIUtils.js';
import { getGridgetsDataDir, loadJsonFromFileAsync, saveJsonToFile } from '../../utils/widgetUtils.js';

const COLORS = ['#30d158', '#0a84ff', '#ff9f0a', '#bf5af2', '#ff375f', '#64d2ff', '#ffd60a'];
const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const KEEP_DAYS = 400;

const dayAt = offset => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset, 12); };
const keyOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Days in a row up to today; today only counts once it is ticked. */
function streak(done) {
    let n = 0;
    for (let i = done.includes(keyOf(dayAt(0))) ? 0 : -1; done.includes(keyOf(dayAt(i))); i--) n++;
    return n;
}

export function createHabitsNode(config, w, h, x, y) {
    const file = GLib.build_filenamev([getGridgetsDataDir('habits'), `habits-${config.id}.json`]);
    let habits = [], adding = false, loaded = false, day = keyOf(dayAt(0));
    const save = () => { if (loaded) saveJsonToFile(file, { habits }); };
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const add = ui.button(ui.icon(adding ? 'window-close-symbolic' : 'list-add-symbolic', { size: 13 }), () => { adding = !adding; ui.refresh(); }, { round: 22 });
        const list = ui.column([], { gap: 6, x_expand: true });
        const children = [ui.heading('Habits', add)];
        if (adding) {
            const entry = new St.Entry({ hint_text: 'New habit, then Enter', can_focus: true, x_expand: true });
            entry.clutter_text.connect('activate', () => {
                const name = entry.text.trim();
                if (name) habits.push({ name, color: COLORS[habits.length % COLORS.length], done: [] });
                adding = false;
                save();
                ui.refresh();
            });
            entry.clutter_text.connect('key-press-event', (_a, e) => {
                if (e.get_key_symbol() !== Clutter.KEY_Escape) return Clutter.EVENT_PROPAGATE;
                adding = false;
                ui.refresh();
                return Clutter.EVENT_STOP;
            });
            children.push(entry);
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { if (adding && !ui.gone() && entry.get_stage()) entry.grab_key_focus(); return GLib.SOURCE_REMOVE; });
        }
        if (habits.length === 0 && !adding) {
            children.push(ui.text('Press + to add a habit', { alpha: 0.6, wrap: true, x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.CENTER }));
        }
        // Too narrow for a name beside seven days: the days go under it.
        const under = width < 230 * ui.u;
        const size = Math.round(Math.min((height > 250 ? 26 : 22) * ui.u, (under ? width : width * 0.6) / 7 - 4));
        const today = (new Date().getDay() + 6) % 7;
        habits.forEach(habit => {
            const count = ui.text('', { size: 11, weight: 600, alpha: 0.6, digits: true, x_expand: true, x_align: Clutter.ActorAlign.END });
            const sync = () => { const n = streak(habit.done); count.text = n > 0 ? `${n}d` : ''; };
            const days = LETTERS.map((letter, i) => {
                const date = keyOf(dayAt(i - today));
                const label = ui.text(letter, { size: 10, weight: 600, x_align: Clutter.ActorAlign.CENTER });
                const b = new St.Button({ child: label, reactive: i <= today, can_focus: i <= today, y_align: Clutter.ActorAlign.CENTER, opacity: i <= today ? 255 : 90 });
                const paint = () => {
                    const on = habit.done.includes(date);
                    b.style = `width: ${size - 2}px; height: ${size - 2}px; padding: 0; border-radius: ${size}px; border: 1px solid ${on ? habit.color : ui.ink(i === today ? 0.6 : 0.2)}; background-color: ${on ? habit.color : 'transparent'};`;
                    label.style = `font-size: ${Math.round(Math.min(10 * ui.u, size * 0.55))}px; font-weight: 600; color: ${on ? '#101014' : ui.ink(0.75)};`;
                };
                b.connect('clicked', () => {
                    habit.done = habit.done.includes(date) ? habit.done.filter(d => d !== date) : [...habit.done, date];
                    paint();
                    sync();
                    save();
                });
                attachButtonFeedback(b);
                paint();
                return b;
            });
            const remove = ui.button(ui.icon('window-close-symbolic', { size: 11, alpha: 0.6 }), () => { habits = habits.filter(o => o !== habit); save(); ui.refresh(); }, { round: 18, fill: 0, visible: false });
            // One fixed place for the streak and the remove button: the days must never move
            // under the pointer.
            const slot = new St.Widget({ layout_manager: new Clutter.BinLayout(), width: Math.round(26 * ui.u) });
            remove.x_expand = true;
            remove.x_align = Clutter.ActorAlign.END;
            slot.add_child(count);
            slot.add_child(remove);
            const title = ui.text(habit.name, { size: 13, weight: 500, x_expand: true });
            const week = ui.row(days, { gap: 4 / ui.u });
            const row = under
                ? ui.column([ui.row([title, slot], { x_expand: true }), week], { gap: 4, x_expand: true, reactive: true, track_hover: true })
                : ui.row([title, slot, week], { gap: 8, x_expand: true, reactive: true, track_hover: true });
            row.connect('notify::hover', () => { remove.visible = row.hover; count.visible = !row.hover; });
            sync();
            list.add_child(row);
        });
        children.push(new St.ScrollView({ child: list, style_class: 'vfade', x_expand: true, y_expand: true, hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.EXTERNAL }));
        ui.body.add_child(ui.column(children, { gap: 8, x_expand: true, y_expand: true }));
    });
    loadJsonFromFileAsync(file, (saved, error) => {
        if (ui.gone() || error) return;
        const oldest = keyOf(dayAt(-KEEP_DAYS));
        habits = (saved?.habits ?? []).map(o => ({ name: `${o.name}`, color: o.color ?? COLORS[0], done: (o.done ?? []).filter(d => d >= oldest) }));
        loaded = true;
        ui.refresh();
    });
    const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60, () => {
        const now = keyOf(dayAt(0));
        if (now !== day && !adding) { day = now; ui.refresh(); }
        return GLib.SOURCE_CONTINUE;
    });
    ui.cleanup(() => GLib.Source.remove(timer));
    ui.refresh();
    return ui.node;
}

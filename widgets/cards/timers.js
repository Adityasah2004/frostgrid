import St from 'gi://St';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import { layDial } from './dial.js';
import { createCard, notify } from './kit.js';
import { getGridgetsDataDir, loadJsonFromFileAsync, saveJsonToFile } from '../../utils/widgetUtils.js';

const { CENTER } = Clutter.ActorAlign;
const two = n => String(n).padStart(2, '0');
const clock = s => s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;

// Kept outside the cards, so a running timer survives the grid being rebuilt.
const timers = new Map();
const watches = new Map();

export function createTimerNode(config, w, h, x, y) {
    const total = Number(config.timerDurationSeconds) || 300;
    if (!timers.has(config.id)) timers.set(config.id, { total, left: total, endsAt: 0 });
    const t = timers.get(config.id);
    const left = () => t.endsAt ? Math.max(0, Math.ceil((t.endsAt - Date.now()) / 1000)) : t.left;
    let label = null, area = null;
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const running = t.endsAt > 0;
        const change = d => () => { t.total = t.left = Math.max(60, Math.min(86400, t.left + d * 60)); ui.refresh(); };
        const go = {
            main: true, icon: running ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic',
            run: () => {
                if (running) { t.left = left(); t.endsAt = 0; } else { if (t.left <= 0) t.left = t.total; t.endsAt = Date.now() + t.left * 1000; }
                ui.refresh();
            },
        };
        const buttons = !running && t.left === t.total
            ? [{ icon: 'list-remove-symbolic', run: change(-1) }, go, { icon: 'list-add-symbolic', run: change(1) }]
            : [{ icon: 'view-refresh-symbolic', run: () => { t.endsAt = 0; t.left = t.total; ui.refresh(); } }, go];
        ({ label, area } = layDial(ui, width, height, { value: () => left() / t.total, time: clock(left()), buttons }));
    }, { padding: 10 });
    const tick = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
        if (!t.endsAt) return GLib.SOURCE_CONTINUE;
        if (left() === 0) {
            t.endsAt = 0;
            t.left = t.total;
            notify('Timer', `${clock(t.total)} is up`);
            ui.refresh();
        } else if (label.text !== clock(left())) {
            label.text = clock(left());
            area?.queue_repaint();
        }
        return GLib.SOURCE_CONTINUE;
    });
    ui.cleanup(() => GLib.Source.remove(tick));
    ui.refresh();
    return ui.node;
}

export function createStopwatchNode(config, w, h, x, y) {
    if (!watches.has(config.id)) watches.set(config.id, { before: 0, since: 0 });
    const s = watches.get(config.id);
    const elapsed = () => s.before + (s.since ? Date.now() - s.since : 0);
    const words = () => `${clock(Math.floor(elapsed() / 1000))}.${Math.floor(elapsed() / 100) % 10}`;
    let label = null, area = null;
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        ({ label, area } = layDial(ui, width, height, {
            value: () => elapsed() / 60000 % 1, time: words(),
            buttons: [
                { icon: 'view-refresh-symbolic', run: () => { s.before = s.since = 0; ui.refresh(); } },
                { main: true, icon: s.since ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic', run: () => { if (s.since) { s.before = elapsed(); s.since = 0; } else { s.since = Date.now(); } ui.refresh(); } },
            ],
        }));
    }, { padding: 10 });
    const tick = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
        if (s.since && ui.node.mapped) { label.text = words(); area?.queue_repaint(); }
        return GLib.SOURCE_CONTINUE;
    });
    ui.cleanup(() => GLib.Source.remove(tick));
    ui.refresh();
    return ui.node;
}

export function createCountdownNode(config, w, h, x, y) {
    const file = GLib.build_filenamev([getGridgetsDataDir('countdown'), `countdown-${config.id}.json`]);
    let goal = null, editing = false, wrong = false;
    const parse = text => {
        const m = text.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        const d = m && new Date(+m[1], m[2] - 1, +m[3]);
        return d && d.getMonth() === m[2] - 1 && d.getDate() === +m[3] ? d : null;
    };
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        if (editing || !goal) {
            if (!editing) {
                ui.body.add_child(ui.column([
                    ui.button(ui.icon('list-add-symbolic', { size: 16 }), () => { editing = true; ui.refresh(); }, { round: 36 }),
                    ui.text('Set a date', { size: 13, weight: 600, alpha: 0.7, x_align: CENTER }),
                ], { gap: 8, x_expand: true, y_expand: true, x_align: CENTER, y_align: CENTER }));
                return;
            }
            const name = new St.Entry({ hint_text: 'What for?', text: goal?.name ?? '', can_focus: true, x_expand: true });
            const date = new St.Entry({ hint_text: 'YYYY-MM-DD', text: goal?.date ?? '', can_focus: true, x_expand: true });
            const done = () => {
                const d = parse(date.text);
                if (!d) { wrong = true; hint.text = 'Date as 2027-01-31'; return; }
                goal = { name: name.text.trim() || 'Countdown', date: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` };
                editing = wrong = false;
                saveJsonToFile(file, goal);
                ui.refresh();
            };
            name.clutter_text.connect('activate', () => date.grab_key_focus());
            date.clutter_text.connect('activate', done);
            const hint = ui.text(wrong ? 'Date as 2027-01-31' : 'Enter to save', { size: 11, alpha: 0.6 });
            ui.body.add_child(ui.column([name, date, hint], { gap: 6, x_expand: true, y_expand: true, y_align: CENTER }));
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { if (editing && !ui.gone() && name.get_stage()) name.grab_key_focus(); return GLib.SOURCE_REMOVE; });
            return;
        }
        const now = new Date();
        const days = Math.round((parse(goal.date) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
        const big = days === 0 ? 'Today' : `${Math.abs(days)}`;
        const edit = ui.button(ui.icon('document-edit-symbolic', { size: 12, alpha: 0.7 }), () => { editing = true; ui.refresh(); }, { round: 22, fill: 0.08 });
        const far = days === 0 ? '' : `day${Math.abs(days) === 1 ? '' : 's'} ${days > 0 ? 'to go' : 'ago'}`;
        const on = parse(goal.date).toLocaleDateString([], { day: 'numeric', month: 'short' });
        const number = (nw, nh, props) => ui.text(big, { px: ui.fit(big, nw, nh, { weight: 600, min: 14, max: 150 }), weight: 600, color: ui.accent, digits: true, ...props });
        if (Math.min(width, height) < 70 && width / height < 2) {
            edit.destroy();
            ui.body.add_child(ui.column([number(width, height - 18, { x_align: CENTER }), ui.text(days === 0 ? goal.name : 'days', { size: 11, alpha: 0.6, x_align: CENTER })], { gap: 0, x_expand: true, y_expand: true, y_align: CENTER }));
            return;
        }
        if (width / height > 2.6) {
            ui.body.add_child(ui.row([number(width * 0.4, height), ui.column([
                ui.text(goal.name, { size: 17, weight: 600 }), ui.text([far, on].filter(Boolean).join(' · '), { size: 13, alpha: 0.6 }),
            ], { gap: 1, x_expand: true, y_align: CENTER }), edit], { gap: 16, x_expand: true, y_expand: true }));
            return;
        }
        ui.body.add_child(ui.column([
            ui.heading(goal.name, edit),
            ui.column([
                number(width, Math.max(24, height - 48 * ui.u)),
                ui.text([far, on].filter(Boolean).join(' · '), { size: 12, alpha: 0.6 }),
            ], { gap: 0, y_expand: true, y_align: Clutter.ActorAlign.END }),
        ], { x_expand: true, y_expand: true }));
    });
    loadJsonFromFileAsync(file, saved => {
        if (ui.gone() || !saved?.date || !parse(saved.date)) return;
        goal = saved;
        ui.refresh();
    });
    const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60, () => { if (!editing) ui.refresh(); return GLib.SOURCE_CONTINUE; });
    ui.cleanup(() => GLib.Source.remove(timer));
    ui.refresh();
    return ui.node;
}

import St from 'gi://St';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Soup from 'gi://Soup?version=3.0';
import { createCard } from './cards/kit.js';
import { paintPixbuf } from './media/picture.js';
import { getGridgetsDataDir, loadJsonFromFileAsync, parseCssColor, saveJsonToFile } from '../utils/widgetUtils.js';

const { CENTER, END } = Clutter.ActorAlign;
const LEVELS = ['#0e4429', '#006d32', '#26a641', '#39d353'];
const REFRESH_SECONDS = 600;
const YEAR_WEEKS = 53;
const MAX_CELL = 24;

const level = n => n >= 10 ? 4 : n >= 6 ? 3 : n >= 3 ? 2 : n >= 1 ? 1 : 0;
const keyOf = date => date.format('%F');

/** Contributions by day. Squares take the height there is, weeks the width; numbers fill what is left of a tall card. */
export function createGithubNode(config, w, h, x, y) {
    const file = GLib.build_filenamev([getGridgetsDataDir('github'), `github-${config.id}.json`]);
    const session = new Soup.Session({ user_agent: 'gridgets', timeout: 20 });
    const cancellable = new Gio.Cancellable();
    let name = typeof config.username === 'string' ? config.username : '';
    let days = new Map(), total = null, status = '', avatar = null, editing = false, draft = '';

    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const face = Math.round(Math.min(30 * ui.u, height * 0.24));
        const picture = new St.Widget({ layout_manager: new Clutter.BinLayout(), width: face, height: face, y_align: CENTER, style: `border-radius: ${face}px; background-color: ${ui.ink(avatar ? 0 : 0.15)};` });
        if (avatar) paintPixbuf(picture, avatar, face, face / 2);
        else picture.add_child(ui.text(name.slice(0, 2) || '?', { px: face * 0.4, x_expand: true, x_align: CENTER }));
        const room = height - face - 8 * ui.u;
        let who;
        if (editing) {
            who = new St.Entry({ text: draft, hint_text: 'GitHub name, then Enter', can_focus: true, x_expand: true, y_align: CENTER, style: `font-size: ${Math.round(13 * ui.u)}px;` });
            who.clutter_text.connect('text-changed', () => { draft = who.text; });
            who.clutter_text.connect('activate', () => finish(draft.trim().replace(/^@/, '')));
            who.clutter_text.connect('key-press-event', (_a, e) => {
                if (e.get_key_symbol() !== Clutter.KEY_Escape) return Clutter.EVENT_PROPAGATE;
                finish(null);
                return Clutter.EVENT_STOP;
            });
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { if (editing && !ui.gone() && who.get_stage()) who.grab_key_focus(); return GLib.SOURCE_REMOVE; });
        } else {
            who = new St.Button({ child: ui.text(name || 'Set your GitHub name', { size: 14, weight: 700 }), can_focus: true, x_expand: true, x_align: Clutter.ActorAlign.START, y_align: CENTER });
            who.connect('clicked', () => { editing = true; draft = name; ui.refresh(); });
        }
        const sum = total === null ? '' : total.toLocaleString();
        const badge = !editing && sum ? [ui.text(width > 270 * ui.u ? `${sum} contributions` : sum, { size: 12, alpha: 0.6, digits: true })] : [];
        const head = ui.row([picture, who, ...badge], { gap: 8, x_expand: true });

        // The squares.
        const months = room > 90 ? 15 * ui.u : 0;
        const names = width > 200 * ui.u && room > 80 ? 30 * ui.u : 0;
        const foot = room > 120 * ui.u ? 22 * ui.u : 0;
        const pitch = Math.max(5, Math.floor(Math.min((room - months - foot) / 7, (width - names) / 11, Math.max(MAX_CELL, (width - names) / YEAR_WEEKS))));
        const gap = Math.max(1, Math.round(pitch * 0.2));
        const weeks = Math.min(YEAR_WEEKS, Math.floor((width - names + gap) / pitch));
        const today = GLib.DateTime.new_now_local();
        const start = today.add_days(6 - today.get_day_of_week() % 7 - weeks * 7 + 1);
        const colors = [ui.ink(0.13), ...LEVELS].map(parseCssColor);
        const grid = ui.draw(cr => {
            for (let i = 0; i < weeks * 7; i++) {
                const date = start.add_days(i);
                if (date.compare(today) > 0) break;
                const c = colors[level(days.get(keyOf(date)) ?? 0)];
                const [cx, cy, s, r] = [Math.floor(i / 7) * pitch, i % 7 * pitch, pitch - gap, Math.max(1, pitch * 0.18)];
                cr.setSourceRGBA(c.r, c.g, c.b, c.a ?? 1);
                cr.newSubPath();
                [[s - r, r, -0.5], [s - r, s - r, 0], [r, s - r, 0.5], [r, r, 1]].forEach(([dx, dy, a]) => cr.arc(cx + dx, cy + dy, r, a * Math.PI, (a + 0.5) * Math.PI));
                cr.closePath();
                cr.fill();
            }
        }, { width: weeks * pitch, height: 7 * pitch });
        const tiny = Math.max(9, Math.min(10.5 * ui.u, pitch * 0.8 + 2));
        const small = (text, props) => ui.text(text, { px: tiny, alpha: 0.55, ...props });
        const matrix = new St.Widget({ layout_manager: new Clutter.FixedLayout(), width: names + weeks * pitch, height: months + 7 * pitch, x_align: CENTER });
        grid.set_position(names, months);
        matrix.add_child(grid);
        if (months) {
            let last = -1, free = 0;
            for (let week = 0; week < weeks; week++) {
                const date = start.add_days(week * 7);
                if (date.get_month() === last) continue;
                last = date.get_month();
                const label = small(date.format('%b'));
                const at = names + week * pitch;
                const wide = ui.widthOf(label.text, tiny);
                // The first month is often only a week or two long: no room for its name.
                if (at < free || at + wide > names + weeks * pitch || (week === 0 && start.add_days(21).get_month() !== last)) { label.destroy(); continue; }
                free = at + wide + 4;
                label.set_position(at, 0);
                matrix.add_child(label);
            }
        }
        if (names) [[1, 'Mon'], [3, 'Wed'], [5, 'Fri']].forEach(([row, text]) => {
            const label = small(text);
            label.set_position(0, months + row * pitch + (pitch - gap - tiny * 1.3) / 2);
            matrix.add_child(label);
        });

        const parts = [head, matrix];
        const left = room - months - 7 * pitch - foot;
        const facts = left > 62 * ui.u ? numbers() : [];
        if (facts.length) {
            const box = ([value, words]) => ui.column([ui.text(value, { size: 20, weight: 600, digits: true }), ui.text(words, { size: 11, alpha: 0.6 })], { gap: 0, x_expand: true });
            const columns = Math.max(1, Math.min(4, Math.floor(width / (92 * ui.u))));
            const lines = Math.max(1, Math.min(Math.ceil(facts.length / columns), Math.floor(left / (50 * ui.u))));
            const rows = [...Array(lines).keys()].map(i => {
                const row = ui.row(facts.slice(i * columns, (i + 1) * columns).map(box), { gap: 10, x_expand: true });
                row.layout_manager.homogeneous = true;
                return row;
            });
            parts.push(ui.column(rows, { gap: 8, x_expand: true, y_expand: true, y_align: CENTER }));
        } else {
            matrix.set({ y_expand: true, y_align: CENTER });
        }
        if (foot) {
            const square = Math.round(9 * ui.u);
            const legend = width > 230 * ui.u ? [ui.row([ui.text('Less', { size: 11, alpha: 0.6 }), ...[ui.ink(0.13), ...LEVELS].map(c => new St.Widget({ width: square, height: square, y_align: CENTER, style: `border-radius: 2px; background-color: ${c};` })), ui.text('More', { size: 11, alpha: 0.6 })], { gap: 3, x_align: END })] : [];
            parts.push(ui.row([ui.text(status, { size: 11, alpha: 0.6, x_expand: true }), ...legend], { x_expand: true }));
        }
        ui.body.add_child(ui.column(parts, { gap: 8, x_expand: true, y_expand: true }));
    });

    const numbers = () => {
        if (days.size === 0) return [];
        const now = GLib.DateTime.new_now_local();
        const on = back => days.get(keyOf(now.add_days(-back))) ?? 0;
        const sum = n => [...Array(n).keys()].reduce((all, i) => all + on(i), 0);
        let streak = 0;
        for (let i = on(0) ? 0 : 1; on(i); i++) streak++;
        return [[on(0), 'today'], [sum(7), 'last 7 days'], [sum(30), 'last 30 days'], [streak, 'days in a row']];
    };
    const save = () => saveJsonToFile(file, { username: name });
    const finish = next => {
        editing = false;
        if (next && next !== name) {
            [name, days, total, avatar] = [next, new Map(), null, null];
            config.username = name;
            save();
            load();
        }
        ui.refresh();
    };
    const ask = (url, wanted, then) => {
        const request = Soup.Message.new('GET', url);
        session.send_and_read_async(request, GLib.PRIORITY_DEFAULT, cancellable, (s, res) => {
            let bytes = null;
            try { bytes = s.send_and_read_finish(res); } catch { /* offline or cancelled */ }
            if (!ui.gone() && wanted === name) then(request.status_code === 200 ? bytes : null);
        });
    };
    const load = () => {
        if (!name) return;
        const who = encodeURIComponent(name);
        if (!avatar) ask(`https://github.com/${who}.png?size=128`, name, bytes => {
            if (!bytes) return;
            GdkPixbuf.Pixbuf.new_from_stream_async(Gio.MemoryInputStream.new_from_bytes(bytes), cancellable, (_s, res) => {
                try { avatar = GdkPixbuf.Pixbuf.new_from_stream_finish(res); } catch { return; }
                ui.refresh();
            });
        });
        ask(`https://github-contributions-api.jogruber.de/v4/${who}`, name, bytes => {
            try {
                const data = JSON.parse(new TextDecoder().decode(bytes.get_data()));
                days = new Map(data.contributions.map(d => [d.date, d.count ?? 0]));
                total = Object.entries(data.total ?? {}).sort(([a], [b]) => a - b).at(-1)?.[1] ?? 0;
                status = `Synced ${GLib.DateTime.new_now_local().format('%H:%M')}`;
            } catch {
                status = 'Could not load';
            }
            ui.refresh();
        });
    };
    const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, REFRESH_SECONDS, () => { load(); return GLib.SOURCE_CONTINUE; });
    ui.cleanup(() => { GLib.Source.remove(timer); cancellable.cancel(); session.abort(); });
    ui.refresh();
    loadJsonFromFileAsync(file, (saved, error) => {
        if (ui.gone()) return;
        if (typeof saved?.username === 'string' && saved.username) config.username = name = saved.username;
        else if (!error && name) save();
        ui.refresh();
        load();
    });
    return ui.node;
}

import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import { createCard, everyMinute } from './cards/kit.js';
import { attachButtonFeedback } from '../shell/widgetUIUtils.js';
import { getMood, loadDatesAsync, saveMood, toDateString, todayDateString } from '../utils/moodStore.js';

const { CENTER } = Clutter.ActorAlign;
const DAYS = 28;
const MOODS = [
    [1, 'face-sad-symbolic', '#F43F5E'], [2, 'face-worried-symbolic', '#F97316'], [3, 'face-plain-symbolic', '#EAB308'],
    [4, 'face-smile-symbolic', '#22C55E'], [5, 'face-laugh-symbolic', '#3B82F6'],
];

const greeting = hour => hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

/** Five faces and the last four weeks: side by side when wide, under each other when tall, only the faces when small. */
export function createMoodNode(config, w, h, x, y) {
    let days = [], shown = '';
    const now = () => GLib.DateTime.new_now_local();
    const stamp = () => `${todayDateString()} ${greeting(now().get_hour())}`;
    const load = () => {
        days = [...Array(DAYS).keys()].map(i => toDateString(now().add_days(i - DAYS + 1)));
        loadDatesAsync(days, () => { if (!ui.gone()) ui.refresh(); });
    };
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        shown = stamp();
        const wide = width / height > 1.35 && width > 240;
        const tall = !wide && height > 170;
        const part = wide ? Math.floor((width - 20) * 0.54) : width;
        const mood = getMood(todayDateString());
        const face = Math.floor(Math.min((part - 12) / 5 - 4, 40 * ui.u, height * 0.42));
        const faces = ui.row(MOODS.map(([level, icon, color]) => {
            const on = level === mood;
            const b = new St.Button({
                child: ui.icon(icon, { size: face * 0.72 / ui.u, color: on ? color : ui.ink(0.55), x_align: CENTER }), can_focus: true, x_expand: true, y_align: CENTER, x_align: CENTER,
                style: `width: ${face}px; height: ${face}px; padding: 0; border-radius: ${face}px; background-color: ${ui.ink(on ? 0.16 : 0)};`,
            });
            b.connect('clicked', () => { saveMood(todayDateString(), level); ui.refresh(); });
            attachButtonFeedback(b);
            return b;
        }), { gap: 0, x_expand: true });
        faces.style += ` padding: ${Math.round(4 * ui.u)}px; border-radius: ${face}px; background-color: ${ui.ink(0.07)};`;
        const hello = greeting(now().get_hour());
        const words = ui.column([
            ui.text(hello, { px: ui.fit('Good afternoon', part, height * 0.3, { min: 12, max: 26 }), weight: 500 }),
            ...(height > 96 ? [ui.text(now().format('%a, %b %-d'), { size: 12, alpha: 0.6 })] : []),
        ], { gap: 1 });
        const history = (hw, hh) => {
            const title = 20 * ui.u;
            const pitch = Math.floor(Math.min(hw / 7, (hh - title) / 4, 34));
            const dot = Math.max(5, Math.round(pitch * 0.68));
            const lines = [0, 1, 2, 3].map(line => ui.row(days.slice(line * 7, line * 7 + 7).map(day => {
                const slot = new St.Widget({ layout_manager: new Clutter.BinLayout(), width: pitch, height: pitch });
                const color = MOODS.find(m => m[0] === getMood(day))?.[2] ?? ui.ink(0.15);
                slot.add_child(new St.Widget({ width: dot, height: dot, x_expand: true, y_expand: true, x_align: CENTER, y_align: CENTER, style: `border-radius: ${dot}px; background-color: ${color};${day === days.at(-1) ? ` border: 2px solid ${ui.ink(0.9)};` : ''}` }));
                return slot;
            }), { gap: 0 }));
            return ui.column([ui.text('Past 28 days', { size: 12, alpha: 0.6 }), ui.column(lines, { gap: 0 })], { gap: 3, x_align: CENTER, y_align: CENTER });
        };
        const left = ui.column([words, new St.Widget({ y_expand: true }), faces], { gap: 4, y_expand: true, ...(wide ? { width: part } : { x_expand: true }) });
        if (wide) {
            const right = history(width - part - 20, height);
            right.set({ x_expand: true, y_expand: true });
            ui.body.add_child(ui.row([left, right], { gap: 20 / ui.u, x_expand: true, y_expand: true }));
        } else if (tall) {
            left.y_expand = false;
            const under = history(width, height - 66 * ui.u - face);
            ui.body.add_child(ui.column([left, under], { gap: 14, x_expand: true, y_expand: true, y_align: CENTER }));
        } else {
            ui.body.add_child(left);
        }
    }, { padding: 12 });
    everyMinute(ui, () => {
        if (stamp() === shown) return;
        if (days.at(-1) !== todayDateString()) load();
        else ui.refresh();
    });
    load();
    ui.refresh();
    return ui.node;
}

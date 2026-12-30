import St from 'gi://St';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { createCard } from './kit.js';
import { followIsle } from '../../utils/isleClient.js';

const DAYS_AHEAD = 7;
const MINUTE = 60000;
const midnight = (days = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days); };

function inWords(start, end, now) {
    const minutes = Math.ceil((start - now) / MINUTE);
    if (minutes <= 0) return end > now ? 'now' : '';
    if (minutes < 60) return `in ${minutes} min`;
    if (minutes < 24 * 60) return `in ${Math.floor(minutes / 60)} h${minutes % 60 && minutes < 600 ? ` ${minutes % 60} min` : ''}`;
    const days = Math.round((new Date(start).setHours(0, 0, 0, 0) - midnight()) / 864e5);
    return days === 1 ? 'tomorrow' : `in ${days} days`;
}

export function createUpNextNode(config, w, h, x, y) {
    const lists = { gnome: [], isle: [], reminders: [] };
    const use24 = config.globalUse24h;
    const clock = d => d.toLocaleTimeString([], use24 ? { hour: '2-digit', minute: '2-digit', hour12: false } : { hour: 'numeric', minute: '2-digit', hour12: true });
    const when = e => {
        const day = e.start < midnight(1) ? '' : e.start < midnight(2) ? 'Tomorrow' : e.start.toLocaleDateString([], { weekday: 'short' });
        return [day, e.allDay ? (day ? '' : 'All day') : clock(e.start)].filter(Boolean).join(' ');
    };
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const now = Date.now();
        const events = Object.values(lists).flat().filter(e => e.end > now).sort((a, b) => a.allDay - b.allDay || a.start - b.start);
        // An all-day event only leads when nothing timed is coming.
        const [first, ...rest] = events;
        const today = new Date();
        const children = [ui.heading(width > 125 * ui.u ? 'Up next' : 'Next', ui.text(today.toLocaleDateString([], { weekday: 'short', day: 'numeric' }), { size: 12, weight: 600, color: ui.accent }))];
        if (!first) {
            children.push(ui.column([
                ui.text('Nothing coming up', { px: height > 90 ? ui.fit('Nothing coming up', width, height * 0.42, { wrap: true, weight: 600, min: 13, max: 26 }) : 15 * ui.u, weight: 600, wrap: height > 90 }),
                ui.text('Your week is clear', { size: 12, alpha: 0.6 }),
            ], { y_expand: true, y_align: Clutter.ActorAlign.CENTER, gap: 2 }));
        } else {
            const line = (e, big) => {
                const bar = new St.Widget({ style: `width: 4px; border-radius: 2px; background-color: ${ui.accent};`, y_expand: true });
                const narrow = width < 200;
                const words = big || narrow ? inWords(e.start, e.end, now) : '';
                return ui.row([bar, ui.column([
                    ui.text(e.title, { size: big && !narrow ? 15 : 13, wrap: narrow && height > 200, weight: big ? 600 : 500, x_expand: true }),
                    ui.text((narrow && words && !e.allDay ? [words] : [when(e), words]).filter(Boolean).join(' · '), { size: 12, alpha: 0.6 }),
                ], { gap: 1, x_expand: true })], { x_expand: true, y_expand: false });
            };
            const room = Math.max(1, Math.floor((height - 22 * ui.u) / (40 * ui.u)));
            // A wide card lists the later ones beside the next one.
            if (width > 360 * ui.u && rest.length) {
                const pair = ui.row([ui.column([line(first, true)], { x_expand: true, y_align: Clutter.ActorAlign.START }), ui.column(rest.slice(0, room).map(e => line(e, false)), { gap: 7, x_expand: true, y_align: Clutter.ActorAlign.START })], { gap: 16, x_expand: true });
                pair.layout_manager.homogeneous = true;
                children.push(pair);
            } else {
                children.push(ui.column([line(first, true), ...rest.slice(0, room - 1).map(e => line(e, false))], { gap: 7, x_expand: true, y_expand: false }));
            }
        }
        ui.body.add_child(ui.column(children, { gap: 8, x_expand: true, y_expand: true }));
    });

    // The top bar's own feed, only listened to: GNOME's calendar service holds one date
    // range for all its users, so asking for another would empty the top bar's calendar.
    const source = Main.panel.statusArea.dateMenu?._eventSource ?? null;
    const readGnome = () => {
        const from = source?._curRequestBegin, to = source?._curRequestEnd;
        if (from > Date.now() || to < Date.now()) return; // another month is being looked at
        lists.gnome = (source?.getEvents(new Date(), midnight(DAYS_AHEAD)) ?? []).map(e => ({
            title: e.summary || 'Busy', start: e.date, end: e.end,
            allDay: e.date.getHours() + e.date.getMinutes() === 0 && (e.end - e.date) % 864e5 === 0 && e.end > e.date,
        }));
        ui.refresh();
    };
    const changed = source?.connect('changed', readGnome);
    const isle = followIsle('Calendar1', 'Events', events => {
        const from = midnight(), to = midnight(DAYS_AHEAD);
        lists.isle = (events ?? []).map(e => {
            const start = new Date(`${e.date}T${e.start ?? '00:00'}:00`);
            const end = e.end ? new Date(`${e.date}T${e.end}:00`) : new Date(+start + (e.start ? 60 * MINUTE : 864e5));
            return { title: e.title, start, end, allDay: !e.start };
        }).filter(e => e.end > from && e.start < to);
        ui.refresh();
    });
    const reminders = followIsle('Reminders1', 'Items', items => {
        lists.reminders = (items ?? []).map(r => ({ title: r.text, start: new Date(r.due_ms), end: new Date(r.due_ms + MINUTE), allDay: false }));
        ui.refresh();
    });
    const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 30, () => {
        if (ui.node.mapped) ui.refresh();
        return GLib.SOURCE_CONTINUE;
    });
    ui.cleanup(() => { GLib.Source.remove(timer); isle.close(); reminders.close(); if (changed) source.disconnect(changed); });
    readGnome();
    ui.refresh();
    return ui.node;
}

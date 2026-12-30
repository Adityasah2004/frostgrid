import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import { createCard, everyMinute, spacer } from '../cards/kit.js';
import { formatTimeParts } from '../../shell/widgetUIUtils.js';
import { resolveUse24h } from '../../utils/widgetUtils.js';

const { CENTER, END } = Clutter.ActorAlign;
const CITIES = [
    { name: 'London', timezone: 'Europe/London' },
    { name: 'New York', timezone: 'America/New_York' },
    { name: 'Moscow', timezone: 'Europe/Moscow' },
];

function offsetWords(now) {
    const minutes = Math.round(now.get_utc_offset() / 6e7);
    if (minutes === 0) return 'GMT';
    const rest = Math.abs(minutes) % 60;
    return `GMT ${minutes > 0 ? '+' : '−'}${Math.floor(Math.abs(minutes) / 60)}${rest ? `:${String(rest).padStart(2, '0')}` : ''}`;
}

/** Three cities: in a row when wide, as a list when tall, else the first one large over the others. */
export function createWorldTimeNode(config, w, h, x, y) {
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const is24h = resolveUse24h(config);
        const cities = CITIES.map((fallback, i) => config.cities?.[i]?.name ? config.cities[i] : fallback).map(city => {
            const zone = city.timezone ? GLib.TimeZone.new_identifier(city.timezone) : null;
            const now = GLib.DateTime.new_now(zone ?? GLib.TimeZone.new_local());
            return { name: city.name, offset: offsetWords(now), ...formatTimeParts(now, is24h) };
        });
        const clock = (c, px, props = {}) => ui.row([
            ui.text(c.time, { px, weight: 300, digits: true }), ...(c.ampm ? [ui.text(c.ampm, { px: Math.max(9, px * 0.36), alpha: 0.6, y_align: END, translation_y: -px * 0.12 })] : []),
        ], { gap: 3, ...props });
        const ampm = is24h ? 1 : 0.76;

        if (Math.min(width, height) < 56) {
            const [{ name, time }] = cities;
            const line = (text, share, props) => ui.text(text, { px: ui.fit(text, width, height * share, { min: 8, max: 24, weight: props.weight }), x_align: CENTER, ...props });
            ui.body.add_child(ui.column([line(name, 0.4, { weight: 600, alpha: 0.6 }), line(time, 0.6, { weight: 400, digits: true })], { gap: 0, x_expand: true, y_expand: true, y_align: CENTER }));
            return;
        }
        if (width / height > 2.2) {
            const each = (width - 32) / 3;
            const px = ui.fit('00:00', each * ampm, height - 38 * ui.u, { weight: 300, max: 90 });
            const row = ui.row(cities.map(c => ui.column([ui.text(c.name, { size: 13, weight: 600 }), clock(c, px), ui.text(c.offset, { size: 11, alpha: 0.6 })], { gap: 1, x_expand: true, y_align: CENTER })), { gap: 16 / ui.u, x_expand: true, y_expand: true });
            row.layout_manager.homogeneous = true;
            ui.body.add_child(row);
            return;
        }
        if (height / width > 1.4 || height < 100) {
            const count = Math.max(1, Math.min(3, Math.floor(height / 52)));
            const each = height / count;
            const px = ui.fit('00:00', width * ampm, each - 40 * ui.u, { weight: 300, min: 18, max: 80 });
            ui.body.add_child(ui.column(cities.slice(0, count).map(c => ui.column([
                ui.row([ui.text(c.name, { size: 12, weight: 600, x_expand: true }), ...(width > 150 ? [ui.text(c.offset, { size: 11, alpha: 0.6 })] : [])], { x_expand: true }), clock(c, px),
                ...(each > 95 && width <= 150 ? [ui.text(c.offset, { size: 11, alpha: 0.6 })] : []),
            ], { gap: 0, y_expand: true, y_align: CENTER, x_expand: true })), { gap: 0, x_expand: true, y_expand: true }));
            return;
        }
        const [first, ...others] = cities;
        const px = ui.fit('00:00', width * ampm, height * 0.5 - 16 * ui.u, { weight: 300, max: 130 });
        const small = Math.min(px * 0.6, ui.fit('00:00', (width - 14) / 2 * ampm, height * 0.32 - 14 * ui.u, { weight: 300, min: 11, max: 60 }));
        const pair = ui.row(others.map(c => ui.column([ui.text(c.name, { px: Math.min(12 * ui.u, ui.fit(c.name, (width - 14) / 2, 40, { min: 9 })), alpha: 0.6 }), clock(c, small), ...(height > 170 ? [ui.text(c.offset, { size: 11, alpha: 0.6 })] : [])], { gap: 0, x_expand: true })), { gap: 14 / ui.u, x_expand: true });
        pair.layout_manager.homogeneous = true;
        ui.body.add_child(ui.column([
            ui.row([ui.text(first.name, { size: 13, weight: 600, x_expand: true }), ui.text(first.offset, { size: 11, alpha: 0.6 })], { x_expand: true }), clock(first, px), spacer(), pair,
        ], { gap: 0, x_expand: true, y_expand: true }));
    });
    everyMinute(ui, () => ui.refresh());
    ui.refresh();
    return ui.node;
}

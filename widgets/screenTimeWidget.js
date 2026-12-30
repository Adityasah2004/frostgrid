import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import { createCard, pill } from './cards/kit.js';
import { parseCssColor, resolveDesktopAppInfo } from '../utils/widgetUtils.js';
import { screenTimeEngine } from '../utils/screenTimeEngine.js';
import { toDateString } from '../utils/moodStore.js';

const { CENTER, END } = Clutter.ActorAlign;
const STEP = 300; // the scale ends on a multiple of five minutes

const parse = date => { const [y, m, d] = date.split('-').map(Number); return GLib.DateTime.new_local(y, m, d, 12, 0, 0); };
const lasting = seconds => {
    const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60)];
    return hours > 0 ? `${hours}h ${String(minutes).padStart(2, '0')}m` : `${minutes}m`;
};

/** Hours of the day as bars, and the apps used most: beside them when wide, under them when tall. */
export function createScreenTimeNode(config, w, h, x, y) {
    const today = () => screenTimeEngine.getTodayDate();
    let date = today(), follows = true, snapshot = null, drawn = '';
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        if (!snapshot) return;
        const { totalSeconds, apps, hours } = snapshot;
        const go = by => () => { date = toDateString(parse(date).add_days(by)); follows = date === today(); load(); };
        const arrow = (icon, by, on = true) => ui.button(ui.icon(icon, { size: 11 }), on ? go(by) : () => {}, { round: 22, opacity: on ? 255 : 90, reactive: on });
        const beside = width > 230 && width / height > 1.15;
        const under = !beside && height > 190;
        const side = beside ? Math.floor(Math.min(width * 0.36, 230)) : 0;
        const main = width - side - (beside ? 14 : 0);
        const total = lasting(totalSeconds);
        const head = ui.row([
            ui.text(total, { px: ui.fit('00h 00m', main - 62 * ui.u, Math.min(height * 0.26, 54), { weight: 300, min: 16, max: 48 }), weight: 300, digits: true, x_expand: true }),
            ui.column([
                ...(height > 110 ? [ui.text(follows ? 'Today' : parse(date).format('%-d %b'), { size: 11, weight: 600, alpha: 0.65, x_align: END })] : []),
                ui.row([arrow('go-previous-symbolic', -1), arrow('go-next-symbolic', 1, date !== today())], { gap: 4 }),
            ], { gap: 3, y_align: CENTER }),
        ], { x_expand: true });

        const top = Math.max(STEP, Math.ceil(Math.max(0, ...hours) / STEP) * STEP);
        const chart = ui.draw((cr, a, b) => {
            const ink = parseCssColor(ui.ink(1)), accent = parseCssColor(ui.accent);
            cr.setLineWidth(1);
            cr.setSourceRGBA(ink.r, ink.g, ink.b, 0.14);
            for (const part of [0, 0.5, 1]) { const at = Math.round((b - 1) * part) + 0.5; cr.moveTo(0, at); cr.lineTo(a, at); }
            cr.stroke();
            cr.setSourceRGBA(accent.r, accent.g, accent.b, 1);
            const each = a / 24, thick = Math.max(3, Math.min(14, each * 0.62));
            hours.forEach((seconds, hour) => {
                if (seconds <= 0) return;
                const tall = Math.max(thick, seconds / top * b);
                pill(cr, (hour + 0.5) * each - thick / 2, b - tall, thick, tall);
                cr.fill();
            });
        }, { x_expand: true, y_expand: true });
        const small = (text, props = {}) => ui.text(text, { size: 10, alpha: 0.6, digits: true, ...props });
        const roomy = height > 120;
        const scale = ui.column([small(lasting(top), { y_align: Clutter.ActorAlign.START }), new St.Widget({ y_expand: true }), small('0', { y_align: END })], { gap: 0, y_expand: true, width: ui.widthOf(lasting(top), 10 * ui.u) });
        const graph = ui.column([
            ui.row([chart, ...(roomy ? [scale] : [])], { gap: 5, x_expand: true, y_expand: true }),
            ...(roomy ? [ui.row([small('00', { x_expand: true }), small('12', { x_expand: true, x_align: CENTER }), small('24', { x_expand: true, x_align: END }), new St.Widget({ width: scale.width })], { gap: 5, x_expand: true })] : []),
        ], { gap: 3, x_expand: true, y_expand: true });

        const list = (room, wide) => {
            const each = Math.round(28 * ui.u);
            const rows = apps.slice(0, Math.max(1, Math.floor(room / each))).map(app => {
                const info = resolveDesktopAppInfo(app.key);
                return ui.row([
                    ui.icon(info?.get_icon() ?? 'application-x-executable-symbolic', { size: 20 }),
                    ...(wide ? [ui.text(info?.get_name() ?? app.key.replace(/\.desktop$/, ''), { size: 12, x_expand: true })] : []),
                    ui.text(lasting(app.seconds), { size: 12, weight: wide ? 600 : 500, alpha: 0.75, digits: true }),
                ], { gap: 8, x_expand: true, height: each });
            });
            return ui.column(rows.length ? rows : [ui.text('No activity yet', { size: 12, alpha: 0.6, wrap: true, x_expand: true, x_align: CENTER })], { gap: 0, x_expand: true, y_align: CENTER });
        };
        if (beside) {
            const pad = Math.round(10 * ui.u);
            const panel = list(height - pad * 2, side - pad * 2 > 130 * ui.u);
            panel.y_expand = true;
            const frame = ui.column([panel], { width: side, y_expand: true });
            frame.style = `padding: ${pad}px; border-radius: ${Math.round(12 * ui.u)}px; background-color: ${ui.ink(0.06)};`;
            ui.body.add_child(ui.row([ui.column([head, graph], { gap: 8, x_expand: true, y_expand: true }), frame], { gap: 14 / ui.u, x_expand: true, y_expand: true }));
            return;
        }
        const room = under ? Math.min(height * 0.5, Math.max(1, apps.length) * 28 * ui.u) : 0;
        ui.body.add_child(ui.column([head, graph, ...(under ? [list(room, true)] : [])], { gap: 10, x_expand: true, y_expand: true }));
    });

    const show = next => {
        if (ui.gone() || next.date !== date) return;
        snapshot = next;
        const key = JSON.stringify([date, follows, Math.floor(next.totalSeconds / 60), next.apps.slice(0, 12).map(a => [a.key, Math.floor(a.seconds / 60)])]);
        if (key === drawn) return;
        drawn = key;
        ui.refresh();
    };
    const load = () => { if (follows) show(screenTimeEngine.getTodaySnapshot()); else screenTimeEngine.loadDayAsync(date, show); };
    const tick = () => {
        if (!follows) return;
        date = today();
        load();
    };
    screenTimeEngine.addListener(tick);
    ui.cleanup(() => screenTimeEngine.removeListener(tick));
    ui.refresh();
    load();
    return ui.node;
}

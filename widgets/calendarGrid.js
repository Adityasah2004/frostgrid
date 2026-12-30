import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import { createCard, everyMinute } from './cards/kit.js';
import { resolveTextOnAccentColor } from '../utils/widgetUtils.js';

const { CENTER } = Clutter.ActorAlign;
const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** The month. A wide card adds today in large; a tall one goes on with the months after. */
export function createCalendarGridNode(config, w, h, x, y) {
    let shown = '';
    const today = () => GLib.DateTime.new_now_local().format('%F');
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        shown = today();
        const now = GLib.DateTime.new_now_local();
        const month = (add, mw, mh) => {
            const first = GLib.DateTime.new_local(now.get_year(), now.get_month(), 1, 12, 0, 0).add_months(add);
            const days = first.add_months(1).add_days(-1).get_day_of_month();
            const skip = first.get_day_of_week() % 7;
            const lines = Math.ceil((skip + days) / 7);
            const cw = Math.floor(mw / 7);
            const title = Math.max(12, Math.min(26, Math.min(mw / 11, mh / 9)));
            const ch = Math.floor(Math.min(cw * 1.1, (mh - title * 1.6) / (lines + 0.8)));
            const px = Math.max(8, Math.min(26, Math.min(cw * 0.6, ch * 0.66)));
            const cell = (text, { alpha = 1, now: on = false, weight = 400, high = ch } = {}) => {
                const size = Math.min(cw, ch, Math.round(px * 1.9));
                const slot = new St.Widget({ layout_manager: new Clutter.BinLayout(), width: cw, height: high });
                if (on) slot.add_child(new St.Widget({ width: size, height: size, x_expand: true, y_expand: true, x_align: CENTER, y_align: CENTER, style: `border-radius: ${size}px; background-color: ${ui.accent};` }));
                const label = ui.text(text, { px, weight: on ? 700 : weight, alpha, color: on ? resolveTextOnAccentColor(ui.accent) : null, digits: true, x_expand: true, y_expand: true, x_align: CENTER });
                slot.add_child(label);
                return slot;
            };
            const rows = [ui.row(LETTERS.map(l => cell(l, { alpha: 0.45, weight: 600, high: Math.round(ch * 0.8) })), { gap: 0 })];
            for (let line = 0; line < lines; line++) {
                rows.push(ui.row(LETTERS.map((_l, column) => {
                    const day = line * 7 + column - skip + 1;
                    const real = day >= 1 && day <= days;
                    return cell(real ? day : '', { alpha: column % 6 === 0 ? 0.55 : 1, now: real && add === 0 && day === now.get_day_of_month() });
                }), { gap: 0 }));
            }
            const name = ui.text(first.format(mw > 190 ? '%B %Y' : '%b %Y'), { px: title, weight: 700, color: add === 0 ? ui.accent : null });
            name.translation_x = Math.max(0, Math.round((cw - px * 0.75) / 2));
            return ui.column([name, ui.column(rows, { gap: 0 })], { gap: title * 0.3 / ui.u, x_align: CENTER, y_align: CENTER, x_expand: true, y_expand: true });
        };

        if (width / height > 1.9) {
            const gridWidth = Math.min(width * 0.62, height * 1.55);
            const rest = width - gridWidth - 20;
            const px = ui.fit('28', rest, height * 0.6, { weight: 300, max: 180 });
            const line = ui.fit('Wednesday', rest, height * 0.2, { weight: 600, min: 11, max: 30 });
            ui.body.add_child(ui.row([ui.column([
                ui.text(now.format('%A'), { px: line, weight: 600, color: ui.accent, x_align: CENTER }), ui.text(now.get_day_of_month(), { px, weight: 300, x_align: CENTER }),
            ], { gap: 0, x_expand: true, y_align: CENTER, x_align: CENTER }), month(0, gridWidth, height)], { gap: 20 / ui.u, x_expand: true, y_expand: true }));
            return;
        }
        const count = Math.max(1, Math.min(3, Math.floor(height / (width * 1.02))));
        const each = (height - (count - 1) * 14) / count;
        ui.body.add_child(ui.column([...Array(count).keys()].map(i => month(i, width, each)), { gap: 14 / ui.u, x_expand: true, y_expand: true }));
    }, { padding: 12 });
    everyMinute(ui, () => { if (today() !== shown) ui.refresh(); });
    ui.refresh();
    return ui.node;
}

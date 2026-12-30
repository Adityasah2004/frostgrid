import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import { createCard, everyMinute } from './cards/kit.js';

const { CENTER } = Clutter.ActorAlign;

/** Today's date. The number takes whatever room the words leave; beside them when the card is wide. */
export function createCalendarNode(config, w, h, x, y) {
    let shown = '';
    const today = () => GLib.DateTime.new_now_local().format('%F');
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        shown = today();
        const now = GLib.DateTime.new_now_local();
        const [weekday, month, day] = [now.format('%A'), now.format('%B'), `${now.get_day_of_month()}`];
        const number = (nw, nh) => ui.text(day, { px: ui.fit('28', nw, nh, { weight: 300, max: 260 }), weight: 300, digits: true, x_align: CENTER });
        if (width / height > 1.6) {
            const big = number(width * 0.4, height);
            const room = width - ui.widthOf(day, ui.fit('28', width * 0.4, height, { weight: 300, max: 260 }), { weight: 300 }) - 20 * 1.1;
            const px = ui.fit('Wednesday', room, height * 0.36, { weight: 600, min: 11, max: 40 });
            ui.body.add_child(ui.row([big, ui.column([
                ui.text(weekday, { px, weight: 600, color: ui.accent }), ui.text(`${month}${height > 90 ? ` ${now.get_year()}` : ''}`, { px: Math.max(11, Math.min(px * 0.85, ui.fit(`September ${now.get_year()}`, room, 60, { max: 40 }))), alpha: 0.65 }),
            ], { gap: 2, y_align: CENTER })], { gap: 20 / ui.u, x_expand: true, y_expand: true, x_align: CENTER }));
            return;
        }
        const px = ui.fit('Wednesday', width, height * 0.16, { weight: 600, min: 11, max: 34 });
        ui.body.add_child(ui.column([
            ui.text(weekday, { px, weight: 600, color: ui.accent, x_align: CENTER }), number(width, height - px * 3.2),
            ui.text(month, { px, alpha: 0.65, x_align: CENTER }),
        ], { gap: 0, x_expand: true, y_expand: true, y_align: CENTER }));
    });
    everyMinute(ui, () => { if (today() !== shown) ui.refresh(); });
    ui.refresh();
    return ui.node;
}

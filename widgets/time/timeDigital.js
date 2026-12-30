import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import { createCard, everyMinute } from '../cards/kit.js';
import { formatTimeParts } from '../../shell/widgetUIUtils.js';
import { resolveUse24h } from '../../utils/widgetUtils.js';

const { CENTER, START } = Clutter.ActorAlign;

/** Time and date: beside each other in a wide card, hours over minutes in a tall one. */
export function createDigitalTimeNode(config, w, h, x, y) {
    const is24h = resolveUse24h(config);
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const now = GLib.DateTime.new_now_local();
        const { time, ampm } = formatTimeParts(now, is24h);
        const thin = { weight: 300 };
        const digits = (text, px, props = {}) => ui.text(text, { px, ...thin, digits: true, ...props });
        const middle = { x_expand: true, y_expand: true, x_align: CENTER, y_align: CENTER };

        if (width / height > 2.6) {
            const px = ui.fit('00:00', width * 0.5, height, { ...thin, max: 160 });
            const side = Math.max(12, Math.min(px * 0.36, height * 0.3));
            const left = ui.row([digits(time, px), ...(ampm ? [ui.text(ampm, { px: Math.max(11, px * 0.3), alpha: 0.6 })] : [])], { gap: 6 });
            const date = width - ui.widthOf(time, px, thin) - (ampm ? 6 + ui.widthOf(ampm, Math.max(11, px * 0.3)) : 0) - 28;
            const small = ui.fit(now.format('%B %-d'), date, height * 0.45, { max: side, min: 11 });
            ui.body.add_child(ui.row([left, ui.column([
                ui.text(now.format('%A'), { px: small, weight: 600 }), ui.text(now.format('%B %-d'), { px: small, alpha: 0.6 }),
            ], { gap: 1, y_align: CENTER })], { gap: 24 / ui.u, ...middle }));
            return;
        }
        if (height / width > 1.5) {
            const [hours, minutes] = time.split(':');
            const px = ui.fit('00', width, (height - 60 * ui.u) / 2, { ...thin, max: 190 });
            const date = now.format('%a, %b %-d');
            ui.body.add_child(ui.column([
                digits(hours.padStart(2, '0'), px, { x_align: CENTER }), digits(minutes, px, { x_align: CENTER, color: ui.accent }),
                ...(ampm ? [ui.text(ampm, { size: 13, alpha: 0.6, x_align: CENTER })] : []),
                ui.text(date, { px: ui.fit(date, width, 40, { max: 22 * ui.u }), alpha: 0.6, x_align: CENTER }),
            ], { gap: 0, ...middle }));
            return;
        }
        const half = ampm ? 0.8 : 1;
        const px = ui.fit('00:00', width * half, height * 0.66, { ...thin, max: 170 });
        const date = width > 220 ? now.format('%A, %B %-d') : width > 90 ? now.format('%a, %b %-d') : now.format('%b %-d');
        const under = ui.fit(date, width, height * 0.3, { min: 9, max: Math.max(12, px * 0.42) });
        ui.body.add_child(ui.column([
            ui.row([digits(time, px), ...(ampm ? [ui.text(ampm, { px: Math.max(8, px * 0.3), alpha: 0.6, y_align: START, translation_y: px * 0.18 })] : [])], { gap: 3, x_align: CENTER }),
            ui.text(date, { px: under, alpha: 0.6, x_align: CENTER }),
        ], { gap: 1, ...middle }));
    }, { padding: Math.min(w, h) < 90 ? 6 : 12 });
    everyMinute(ui, () => ui.refresh());
    ui.refresh();
    return ui.node;
}

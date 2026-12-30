import St from 'gi://St';
import Clutter from 'gi://Clutter';
import { ring } from './kit.js';

const { CENTER } = Clutter.ActorAlign;

/**
 * A running time with its progress ring and buttons, arranged for the card's shape:
 * everything inside the ring in a square, the buttons under it in a tall card, and in a wide
 * one the time large beside a ring that holds the main button. Too small for a ring, it goes.
 * The button marked `main` is the big one. Returns the label and the ring, which may be null.
 */
export function layDial(ui, width, height, { value, time, caption = '', dots = null, buttons }) {
    const longest = time.replace(/\d/g, '0');
    const label = px => ui.text(time, { px, weight: 300, digits: true, x_align: CENTER });
    const press = (b, px) => ui.button(ui.icon(b.icon, { size: px * 0.46 / ui.u, alpha: b.main ? 1 : 0.8 }), b.run, { round: px / ui.u, fill: b.main ? 0.16 : 0.1 });
    const row = (list, px, gap = 6) => ui.row(list.map(b => press(b, b.main ? px : px * 0.86)), { gap: gap / ui.u, x_align: CENTER });
    const main = buttons.find(b => b.main);
    const middle = { x_expand: true, y_expand: true, x_align: CENTER, y_align: CENTER };
    const face = (size, child) => {
        const thick = Math.max(4, size * 0.055);
        const box = new St.Widget({ layout_manager: new Clutter.BinLayout(), width: size, height: size, x_align: CENTER, y_align: CENTER });
        const area = ui.draw((cr, a, b) => ring(cr, a / 2, b / 2, a / 2 - thick / 2 - 1, thick, value(), ui.accent), { x_expand: true, y_expand: true });
        box.add_child(area);
        child.set(middle);
        box.add_child(child);
        return { box, area };
    };
    const words = size => [
        ...(caption && size > 100 ? [ui.text(caption, { px: Math.max(11, size * 0.075), alpha: 0.6, x_align: CENTER })] : []),
    ];

    if (Math.min(width, height) < 80 && width / height < 1.6) {
        const px = Math.min(26, height * 0.45);
        const text = label(ui.fit(longest, width, height - px - 2, { weight: 300, max: 40 }));
        ui.body.add_child(ui.column([text, row([main], px)], { gap: 2 / ui.u, ...middle }));
        return { label: text, area: null };
    }
    if (width / height > 1.6) {
        const size = Math.floor(Math.min(height, width * 0.4));
        const { box, area } = face(size, press(main, size * 0.52));
        const rest = width - size - 18;
        const others = buttons.filter(b => !b.main);
        const px = Math.max(22, Math.min(40, height * 0.24));
        const aside = rest > 260 ? others.length * (px + 6) + 12 : 0;
        const under = !aside && others.length > 0 && height > 90;
        const text = label(ui.fit(longest, rest - aside, height * (under ? 0.46 : caption ? 0.62 : 0.85), { weight: 300, max: 120 }));
        text.x_align = Clutter.ActorAlign.START;
        const lines = ui.column([
            ...(caption && height > 70 ? [ui.text(caption, { size: 13, alpha: 0.6 })] : []), text,
            ...(dots ? [dots] : []), ...(under ? [ui.row(others.map(b => press(b, px)), { gap: 6 / ui.u })] : []),
        ], { gap: 4, x_expand: true, y_align: CENTER });
        ui.body.add_child(ui.row([box, lines, ...(aside ? [ui.row(others.map(b => press(b, px)), { gap: 6 / ui.u, y_align: CENTER })] : [])], { gap: 18 / ui.u, x_expand: true, y_expand: true }));
        return { label: text, area };
    }
    if (height / width > 1.4) {
        const px = Math.max(26, Math.min(56, width * 0.27));
        const size = Math.floor(Math.min(width, height - px - 16));
        const text = label(ui.fit(longest, size * 0.74, size * 0.4, { weight: 300 }));
        const { box, area } = face(size, ui.column([...words(size), text, ...(dots ? [dots] : [])], { gap: 3 }));
        ui.body.add_child(ui.column([box, row(buttons, px, 10)], { gap: 16 / ui.u, ...middle }));
        return { label: text, area };
    }
    const size = Math.floor(Math.min(width, height));
    const text = label(ui.fit(longest, size * 0.68, size * 0.3, { weight: 300 }));
    const px = Math.max(22, size * 0.22);
    const { box, area } = face(size, ui.column([...words(size), text, ...(dots ? [dots] : []), row(buttons, px, size * 0.05)], { gap: size * 0.025 / ui.u }));
    box.set({ x_expand: true, y_expand: true });
    ui.body.add_child(box);
    return { label: text, area };
}

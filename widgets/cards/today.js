import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import Clutter from 'gi://Clutter';
import { createCard } from './kit.js';

export function createTodayNode(config, w, h, x, y) {
    const session = new Soup.Session({ user_agent: 'gridgets', timeout: 15 });
    const cancellable = new Gio.Cancellable();
    let events = [], at = 0, day = '', failed = false, triedAt = 0;
    const turn = by => () => { at = (at + by + events.length) % events.length; ui.refresh(); };
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const e = events[at];
        const arrows = events.length > 1 ? ui.row([
            ui.button(ui.icon('go-previous-symbolic', { size: 11 }), turn(-1), { round: 22 }), ui.button(ui.icon('go-next-symbolic', { size: 11 }), turn(1), { round: 22 }),
        ], { gap: 4 }) : null;
        // The story is set as large as it fits, with the year beside it in a flat card.
        const story = ({ year, text }) => {
            const flat = width / height > 2.6;
            const number = ui.text(year, { size: flat ? 24 : 22, weight: 600, color: ui.accent, digits: true });
            const [tw, th] = [width - (flat ? ui.widthOf(year, 24 * ui.u, { weight: 600 }) + 14 : 0), height - (flat ? 28 : 60) * ui.u];
            const px = ui.fit(text, tw, th, { wrap: true, min: Math.max(11, 11.5 * ui.u), max: 26 });
            const words = ui.text(text, { px, wrap: true, x_expand: true, y_expand: true, y_align: Clutter.ActorAlign.START });
            return flat ? [ui.row([number, words], { gap: 14 / ui.u, x_expand: true, y_expand: true })] : [number, words];
        };
        ui.body.add_child(ui.column([
            ui.heading(width > 150 * ui.u ? 'On this day' : 'Today', arrows),
            ...(e ? story(e)
                : [ui.text(failed ? 'Could not reach Wikipedia' : 'Loading…', { alpha: 0.6, y_expand: true })]),
        ], { gap: 4, x_expand: true, y_expand: true }));
    });
    const load = () => {
        const now = GLib.DateTime.new_now_local().format('%m/%d');
        if (now === day || (failed && Date.now() - triedAt < 9e5)) return;
        triedAt = Date.now();
        const request = Soup.Message.new('GET', `https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/${now}`);
        session.send_and_read_async(request, GLib.PRIORITY_DEFAULT, cancellable, (s, res) => {
            try {
                const text = new TextDecoder().decode(s.send_and_read_finish(res).get_data());
                if (request.status_code !== 200) throw new Error(`HTTP ${request.status_code}`);
                events = JSON.parse(text).selected ?? [];
                [day, at, failed] = [now, 0, false];
            } catch {
                if (cancellable.is_cancelled()) return;
                failed = true;
            }
            ui.refresh();
        });
    };
    const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 60, () => {
        load();
        if (events.length > 1 && ui.node.mapped && !ui.node.hover) turn(1)();
        return GLib.SOURCE_CONTINUE;
    });
    ui.cleanup(() => { cancellable.cancel(); session.abort(); GLib.Source.remove(timer); });
    ui.refresh();
    load();
    return ui.node;
}

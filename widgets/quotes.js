import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import Soup from 'gi://Soup?version=3.0';
import { createCard } from './cards/kit.js';

const { CENTER, END } = Clutter.ActorAlign;
const ROTATE_SECONDS = 30;
const RETRY_SECONDS = 300;
const QUOTES_URL = 'https://raw.githubusercontent.com/rebatnaath/gridgets/main/github/quotesData.json';

/** A quote set as large as the card allows. */
export function createQuotesNode(config, w, h, x, y) {
    const session = new Soup.Session({ timeout: 15 });
    const cancellable = new Gio.Cancellable();
    let quotes = [], quote = null, askedAt = 0, failed = false;
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        if (!quote) {
            ui.body.add_child(ui.text(failed ? 'No quotes right now' : 'Loading…', { alpha: 0.6, x_expand: true, y_expand: true, x_align: CENTER }));
            return;
        }
        const by = `— ${quote.author}`;
        const wide = width / height > 3;
        const small = Math.max(11, Math.min(13 * ui.u, 20));
        const [tw, th] = wide ? [width * 0.74, height] : [width, height - small * 1.9];
        const px = ui.fit(quote.text, tw, th, { wrap: true, weight: 500, min: 11, max: 44 });
        const text = ui.text(quote.text, { px, weight: 500, wrap: true, x_expand: true, y_expand: true });
        text.clutter_text.line_wrap_mode = Pango.WrapMode.WORD;
        const author = ui.text(by, { px: small, alpha: 0.6, x_align: END });
        ui.body.add_child(wide ? ui.row([text, author], { gap: 16, x_expand: true, y_expand: true }) : ui.column([text, author], { gap: 4, x_expand: true, y_expand: true }));
    });
    const next = () => {
        if (quotes.length === 0) return;
        quote = quotes[Math.floor(Math.random() * quotes.length)];
        ui.refresh();
    };
    const load = () => {
        askedAt = GLib.get_monotonic_time() / 1e6;
        const request = Soup.Message.new('GET', QUOTES_URL);
        session.send_and_read_async(request, GLib.PRIORITY_DEFAULT, cancellable, (s, res) => {
            try {
                const text = new TextDecoder().decode(s.send_and_read_finish(res).get_data());
                if (request.status_code !== 200) throw new Error(`HTTP ${request.status_code}`);
                quotes = JSON.parse(text).filter(q => q?.text);
                next();
            } catch {
                if (cancellable.is_cancelled()) return;
                failed = true;
                ui.refresh();
            }
        });
    };
    const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, ROTATE_SECONDS, () => {
        if (quotes.length === 0) { if (GLib.get_monotonic_time() / 1e6 - askedAt > RETRY_SECONDS) load(); } else if (ui.node.mapped) { next(); }
        return GLib.SOURCE_CONTINUE;
    });
    ui.cleanup(() => { GLib.Source.remove(timer); cancellable.cancel(); session.abort(); });
    ui.refresh();
    load();
    return ui.node;
}

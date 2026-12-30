import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import { createCard } from './cards/kit.js';
import { subscribeToFeed } from '../utils/rssEngine.js';

const { ScrollDirection, ActorAlign } = Clutter;
const TURN_SECONDS = 8;
const COOLDOWN_MS = 250;

const hostOf = url => url.match(/^https?:\/\/(?:www\.|feeds?\.|rss\.)*([^/:]+)/i)?.[1] ?? 'Feed';

function ago(iso) {
    const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60000);
    if (Number.isNaN(minutes)) return '';
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    return minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${Math.floor(minutes / 1440)}d ago`;
}

/** One story at a time, set as large as it fits; a card with room for more lists several. */
export function createRssHeadlinesNode(config, w, h, x, y) {
    const hasFeed = typeof config.feedUrl === 'string' && config.feedUrl.startsWith('http');
    let stories = [], at = 0, page = 1, content = null;
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        content = null;
        page = 1;
        if (stories.length === 0) {
            ui.body.add_child(ui.text(hasFeed ? 'Waiting for news…' : 'No feed set', { alpha: 0.6, wrap: true, x_expand: true, y_expand: true, x_align: ActorAlign.CENTER }));
            return;
        }
        const head = height > 84 ? [ui.heading(hostOf(config.feedUrl), width > 150 ? ui.text(ago(stories[at].dateIso), { size: 11, alpha: 0.6 }) : null)] : [];
        const room = height - (head.length ? 24 * ui.u : 0);
        const columns = width > 520 ? 2 : 1;
        const each = 58 * ui.u;
        const rows = Math.floor(room / each);
        if (rows >= 3 || (columns === 2 && rows >= 2)) {
            page = Math.min(stories.length, rows * columns);
            const shown = [...Array(page).keys()].map(i => stories[(at + i) % stories.length]);
            const story = s => {
                const title = ui.text(s.title, { size: 13, weight: 600, wrap: true, x_expand: true });
                const line = ui.column([title, ui.text(ago(s.dateIso), { size: 11, alpha: 0.55 })], { gap: 1, x_expand: true, y_align: ActorAlign.START });
                title.style += ` max-height: ${Math.round(35 * ui.u)}px;`;
                line.height = Math.round(each - 8 * ui.u);
                return line;
            };
            content = ui.row([...Array(columns).keys()].map(c => ui.column(shown.filter((_s, i) => Math.floor(i / rows) === c).map(story), { gap: 8, x_expand: true })), { gap: 20, x_expand: true, y_expand: true });
            content.layout_manager.homogeneous = true;
        } else {
            const { title, summary } = stories[at];
            const lead = summary && room > 70 ? 0.56 : 1;
            const px = ui.fit(title, width, room * lead, { wrap: true, weight: 700, min: 12, max: 28 });
            const label = ui.text(title, { px, weight: 700, wrap: true, x_expand: true });
            const parts = [label];
            if (lead < 1) parts.push(ui.text(summary, { px: Math.max(11, Math.min(px * 0.75, ui.fit(summary, width, room * 0.4, { wrap: true, min: 11, max: 20 }))), alpha: 0.65, wrap: true, x_expand: true, y_expand: true, y_align: ActorAlign.START }));
            content = ui.column(parts, { gap: 6, x_expand: true, y_expand: true, ...(lead < 1 ? {} : { y_align: ActorAlign.CENTER }) });
        }
        ui.body.add_child(ui.column([...head, content], { gap: 8, x_expand: true, y_expand: true }));
    });
    const turn = step => {
        if (stories.length <= page) return;
        at = (at + step * page % stories.length + stories.length) % stories.length;
        ui.refresh();
        if (!content?.mapped) return;
        content.opacity = 0;
        content.ease({ opacity: 255, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
    };
    let gathered = 0, quietUntil = 0;
    ui.node.connect('scroll-event', (_a, event) => {
        if (stories.length <= page) return Clutter.EVENT_PROPAGATE;
        const way = event.get_scroll_direction();
        gathered = way === ScrollDirection.SMOOTH ? gathered + event.get_scroll_delta()[1] : way === ScrollDirection.DOWN ? 1 : way === ScrollDirection.UP ? -1 : 0;
        if (Math.abs(gathered) < 1 || Date.now() < quietUntil) return Clutter.EVENT_STOP;
        quietUntil = Date.now() + COOLDOWN_MS;
        turn(Math.sign(gathered));
        gathered = 0;
        return Clutter.EVENT_STOP;
    });
    const release = hasFeed ? subscribeToFeed(config.feedUrl, Math.max(5, config.refreshMinutes || 15) * 60, items => {
        if (ui.gone()) return;
        stories = Array.isArray(items) ? items : [];
        at = 0;
        ui.refresh();
    }) : null;
    const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TURN_SECONDS, () => { if (ui.node.mapped && !ui.node.hover) turn(1); return GLib.SOURCE_CONTINUE; });
    ui.cleanup(() => { GLib.Source.remove(timer); release?.(); });
    ui.refresh();
    return ui.node;
}

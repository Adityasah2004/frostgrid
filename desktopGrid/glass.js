import St from 'gi://St';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GdkPixbuf from 'gi://GdkPixbuf';
import { cssColorToRgba, resolveWidgetBackgroundColor } from '../utils/widgetUtils.js';
import { isActorDestroyed } from '../utils/actorLifecycle.js';

// A small, heavily blurred copy of the wallpaper is made once per wallpaper, and each
// card shows the part of it that lies behind the card. Nothing is blurred while drawing.
const COPY_WIDTH = 640;
const SOFT_WIDTH = 40;
const SATURATION = 1.5;
export const TINT_ALPHA = 0.58;
const TINT_ALPHA_UNBLURRED = 0.8;
const EDGE_ALPHA = 0.12;
const EDGE_ALPHA_HOVER = 0.26;
const CACHE_DIR = GLib.build_filenamev([GLib.get_user_cache_dir(), 'gridgets', 'glass']);

const finish = (start, end) => new Promise((resolve, reject) => start((source, res) => {
    try { resolve(end(source, res)); } catch (e) { reject(e); }
}));

async function makeBlurredCopy(file, stretch, width, height, target) {
    const stream = await finish(cb => file.read_async(GLib.PRIORITY_DEFAULT, null, cb), (s, r) => s.read_finish(r));
    const h = Math.round(COPY_WIDTH * height / width);
    let img = await finish(cb => GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, -1, h, true, null, cb),
        (_s, r) => GdkPixbuf.Pixbuf.new_from_stream_finish(r));
    const { BILINEAR, HYPER } = GdkPixbuf.InterpType;
    if (!stretch) {
        // Cropped the way GNOME's "zoom" does it: fill the screen, centred.
        const k = Math.max(COPY_WIDTH / img.width, h / img.height);
        const w2 = Math.max(COPY_WIDTH, Math.round(img.width * k));
        const h2 = Math.max(h, Math.round(img.height * k));
        if (w2 !== img.width || h2 !== img.height) img = img.scale_simple(w2, h2, BILINEAR);
        img = img.new_subpixbuf(Math.floor((w2 - COPY_WIDTH) / 2), Math.floor((h2 - h) / 2), COPY_WIDTH, h);
    }
    // Shrinking to a thumbnail and doubling back up gives a smooth, wide blur.
    img = img.scale_simple(SOFT_WIDTH, Math.max(2, Math.round(SOFT_WIDTH * height / width)), HYPER);
    while (img.width * 2 < COPY_WIDTH) img = img.scale_simple(img.width * 2, img.height * 2, BILINEAR);
    img = img.scale_simple(COPY_WIDTH, h, BILINEAR);
    const vivid = img.copy();
    img.saturate_and_pixelate(vivid, SATURATION, false);
    GLib.mkdir_with_parents(CACHE_DIR, 0o755);
    vivid.savev(target, 'png', [], []);
}

export class Glass {
    constructor(interfaceSettings) {
        this._interface = interfaceSettings;
        this._background = new Gio.Settings({ schema_id: 'org.gnome.desktop.background' });
        this._cards = new Set();
        this._copies = new Map();
        this._generation = 0;
        this._ids = [
            [this._background, this._background.connect('changed', (_s, key) => {
                if (key.startsWith('picture-')) this._reload();
            })],
            [this._interface, this._interface.connect('changed::color-scheme', () => this._reload())],
        ];
    }

    destroy() {
        this._ids.forEach(([o, id]) => o.disconnect(id));
        this._ids = [];
        this._generation++;
        this._cards.clear();
    }

    _reload() {
        this._generation++;
        this._copies.clear();
        this._cards.forEach(card => this._load(card));
    }

    _copyFor(width, height) {
        const key = `${width}x${height}`;
        if (!this._copies.has(key)) this._copies.set(key, this._prepare(width, height).catch(() => null));
        return this._copies.get(key);
    }

    async _prepare(width, height) {
        const dark = this._interface.get_string('color-scheme') === 'prefer-dark';
        const uri = this._background.get_string(dark ? 'picture-uri-dark' : 'picture-uri') || this._background.get_string('picture-uri');
        const mode = this._background.get_string('picture-options');
        if (!uri || !['zoom', 'stretched', 'spanned'].includes(mode)) return null;
        const file = Gio.File.new_for_uri(uri);
        const info = await finish(cb => file.query_info_async('time::modified', 0, GLib.PRIORITY_DEFAULT, null, cb), (s, r) => s.query_info_finish(r));
        const id = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1,
            `2|${uri}|${info.get_attribute_uint64('time::modified')}|${mode}|${width}x${height}`, -1);
        const target = GLib.build_filenamev([CACHE_DIR, `${id}.png`]);
        if (!GLib.file_test(target, GLib.FileTest.EXISTS))
            await makeBlurredCopy(file, mode === 'stretched', width, height, target);
        return target;
    }

    /** Puts frosted glass behind a card. `monitor` is the monitor's geometry. */
    attach(node, config, grid, monitor) {
        const radius = config.appliedBorderRadius;
        const fill = { x_expand: true, y_expand: true, reactive: false };
        const picture = new St.Widget(fill);
        const tint = new St.Widget(fill);
        node.insert_child_at_index(picture, 0);
        node.insert_child_at_index(tint, 1);
        const card = { node, picture, tint, grid, monitor, radius, copy: null, color: config.glassColor, alpha: config.cardAlpha };
        this._cards.add(card);
        const place = () => this._place(card);
        node.connect('notify::x', place);
        node.connect('notify::y', place);
        node.connect('notify::size', place);
        node.connect('destroy', () => this._cards.delete(card));
        this._paintTint(card);
        this._load(card);
    }

    _paintTint(card) {
        card.tint.style = `border-radius: ${card.radius}px; background-color: ${cssColorToRgba(card.color, card.alpha ?? (card.copy ? TINT_ALPHA : TINT_ALPHA_UNBLURRED))};`;
    }

    /** Shows a style while its slider is being dragged; saving it makes the card again. */
    preview(node, { cardAlpha, cardRadius }) {
        const card = [...this._cards].find(c => c.node === node);
        if (!card) return;
        card.alpha = cardAlpha ?? card.alpha;
        card.radius = cardRadius ?? card.radius;
        this._paintTint(card);
        this._place(card);
    }

    async _load(card) {
        const generation = this._generation;
        const copy = await this._copyFor(card.monitor.width, card.monitor.height);
        if (generation !== this._generation || !this._cards.has(card) || isActorDestroyed(card.node)) return;
        card.copy = copy;
        this._paintTint(card);
        this._place(card);
    }

    _place(card) {
        if (isActorDestroyed(card.node)) return;
        if (!card.copy) {
            card.picture.style = null;
            return;
        }
        const s = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const px = v => `${Math.round(v / s)}px`;
        card.picture.style = `border-radius: ${card.radius}px; background-image: url("file://${card.copy}"); `
            + `background-size: ${px(card.monitor.width)} ${px(card.monitor.height)}; `
            + `background-position: ${px(card.monitor.x - card.grid.x - card.node.x)} ${px(card.monitor.y - card.grid.y - card.node.y)};`;
    }
}

/** Without glass, a card's own transparency goes straight into its background. */
export function applyCardAlpha(config) {
    if (config.cardAlpha === undefined) return;
    config.globalBackgroundColor = config.bgColor = cssColorToRgba(resolveWidgetBackgroundColor(config), config.cardAlpha);
}

/** Moves a card's background colour into the glass tint and leaves the card itself clear. */
export function clearCardBackground(config) {
    config.glassColor = resolveWidgetBackgroundColor(config);
    config.globalBackgroundColor = config.bgColor = cssColorToRgba(config.glassColor, 0);
}

/** The thin light line around every card. Brightens under the pointer; `bare` cards show it only then. */
export function addEdge(node, radius, bare = false) {
    const style = alpha => `border-radius: ${radius}px; border: 1px solid rgba(255,255,255,${alpha});`;
    const quiet = new St.Widget({ x_expand: true, y_expand: true, reactive: false, visible: !bare, style: style(EDGE_ALPHA) });
    const bright = new St.Widget({ x_expand: true, y_expand: true, reactive: false, opacity: 0, style: style(EDGE_ALPHA_HOVER) });
    node.add_child(quiet);
    node.add_child(bright);
    node.setEdgeRadius = r => {
        radius = r;
        quiet.style = style(EDGE_ALPHA);
        bright.style = style(EDGE_ALPHA_HOVER);
    };
    return bright;
}

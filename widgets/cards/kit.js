import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GnomeDesktop from 'gi://GnomeDesktop';
import Pango from 'gi://Pango';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import { createWidgetContainer, registerWidgetCleanup, attachButtonFeedback, onResize } from '../../shell/widgetUIUtils.js';
import { cssColorToRgba, parseCssColor, resolveExplicitFontFamily, resolveWidgetForegroundColor } from '../../utils/widgetUtils.js';
import { isActorDestroyed } from '../../utils/actorLifecycle.js';

const { ActorAlign, Orientation } = Clutter;
export const GREEN = '#30d158';
export const RED = '#ff453a';
export const YELLOW = '#ffd60a';

/** Returns `px => [width, height]` for a text. Works before the text is on screen, which asking a label does not. */
function measurer(node, text, { family = '', weight = 400, wrapAt = 0 } = {}) {
    const layout = Pango.Layout.new(node.get_pango_context());
    const font = Pango.FontDescription.from_string(family.replace(/['"]/g, '') || St.ThemeContext.get_for_stage(global.stage).get_font().get_family());
    font.set_weight(weight);
    layout.set_wrap(Pango.WrapMode.WORD);
    if (wrapAt) layout.set_width(Math.max(1, Math.floor(wrapAt)) * Pango.SCALE);
    // Digits of one width, as clocks have: these are wider.
    const attributes = new Pango.AttrList();
    attributes.insert(Pango.attr_font_features_new('tnum=1'));
    layout.set_attributes(attributes);
    layout.set_text(`${text}`, -1);
    return px => {
        font.set_absolute_size(Math.round(px) * Pango.SCALE);
        layout.set_font_description(font);
        return layout.get_pixel_size();
    };
}

/** The largest text size, in pixels, at which `text` fits the box. With `wrap` it may take several lines. */
export function fitText(node, text, width, height, { min = 10, max = 200, wrap = false, ...options } = {}) {
    const measure = measurer(node, text, { ...options, wrapAt: wrap ? width * 0.97 : 0 });
    const fits = px => {
        const [w, h] = measure(px);
        return w <= width * 0.98 && h <= height;
    };
    let low = Math.floor(min), high = Math.max(low, Math.floor(max));
    while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (fits(middle)) low = middle;
        else high = middle - 1;
    }
    return low;
}

/** Text size for a card: never too small to read, and growing slower than the card so that room is left for content. */
export function textScale(width, height, grow = 1.9) {
    const s = Math.min(width, height) / 142;
    return Math.max(0.85, Math.min(grow, s > 1 ? s ** 0.75 : s));
}

/** Calls `fn` at each new minute, and at once after sleep or a change of time zone. */
export function everyMinute(ui, fn) {
    const clock = new GnomeDesktop.WallClock({ time_only: true });
    const id = clock.connect('notify::clock', () => { if (!ui.gone()) fn(); });
    ui.cleanup(() => { clock.disconnect(id); clock.run_dispose(); });
}

/**
 * A card whose contents are laid out again for every size: `render(ui, width, height)`
 * fills `ui.body`. Text grows with the card up to `grow`; past that the card has room to
 * show more instead. Call `ui.refresh()` when the data behind it changes.
 */
export function createCard(config, width, height, x, y, render, { padding = 14, grow = 1.9 } = {}) {
    const node = createWidgetContainer(config, width, height, x, y);
    const color = resolveWidgetForegroundColor(config);
    const accent = config.globalAccentColor || '#3584e4';
    const family = resolveExplicitFontFamily(config);
    const body = new St.Widget({ layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true });
    node.add_child(body);

    const ui = {
        node, body, accent, u: 1,
        ink: (alpha = 1) => cssColorToRgba(color, alpha),
        cleanup: fn => registerWidgetCleanup(node, fn),
        gone: () => isActorDestroyed(node),
        text(text, { size = 13, weight = 400, alpha = 1, wrap = false, color: own = null, digits = false, px = null, ...props } = {}) {
            const label = new St.Label({ text: `${text}`, y_align: ActorAlign.CENTER, ...props });
            label.style = `${family ? `font-family: ${family};` : ''} font-size: ${Math.round(px ?? size * ui.u)}px; font-weight: ${weight}; color: ${own ?? ui.ink(alpha)};${digits ? ' font-feature-settings: "tnum";' : ''}`;
            label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            if (wrap) {
                label.clutter_text.line_wrap = true;
                label.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
            }
            return label;
        },
        /** Pixels for `text` to fill a box; use as `px` in `text()`. */
        fit: (text, w, h, options) => fitText(node, text, w, h, { family, ...options }),
        /** How wide `text` is at a size in pixels. */
        widthOf: (text, px, options) => measurer(node, text, { family, ...options })(px)[0] + 2,
        icon: (name, { size = 16, alpha = 1, color: own = null, ...props } = {}) => new St.Icon({
            ...(typeof name === 'string' ? { icon_name: name } : { gicon: name }),
            icon_size: Math.round(size * ui.u), style: `color: ${own ?? ui.ink(alpha)};`, y_align: ActorAlign.CENTER, ...props,
        }),
        row: (children, { gap = 8, ...props } = {}) => box(Orientation.HORIZONTAL, children, gap * ui.u, props),
        column: (children, { gap = 4, ...props } = {}) => box(Orientation.VERTICAL, children, gap * ui.u, props),
        button(child, onClick, { round = 28, fill = 0.1, background = null, ...props } = {}) {
            const size = Math.round(round * ui.u);
            const paint = a => `width: ${size}px; height: ${size}px; border-radius: ${size}px; padding: 0; background-color: ${background ?? ui.ink(a)};`;
            child.x_align = child.y_align = ActorAlign.CENTER;
            const b = new St.Button({ child, reactive: true, can_focus: true, track_hover: true, x_align: ActorAlign.CENTER, y_align: ActorAlign.CENTER, style: paint(fill), ...props });
            b.connect('notify::hover', () => { b.style = paint(b.hover ? fill + 0.08 : fill); });
            b.connect('clicked', onClick);
            attachButtonFeedback(b);
            return b;
        },
        /** A button with a word on it. */
        wordButton(word, onClick, { fill = 0.1, color: own = null, background = null, size = 13, ...props } = {}) {
            const label = ui.text(word, { size, weight: 600, color: own, x_align: ActorAlign.CENTER });
            const paint = a => `padding: ${Math.round(6 * ui.u)}px ${Math.round(10 * ui.u)}px; border-radius: ${Math.round(10 * ui.u)}px; background-color: ${background ?? ui.ink(a)};`;
            const b = new St.Button({ child: label, reactive: true, can_focus: true, track_hover: true, y_align: ActorAlign.CENTER, style: paint(fill), ...props });
            b.connect('notify::hover', () => { b.style = paint(b.hover ? fill + 0.08 : fill); });
            b.connect('clicked', onClick);
            attachButtonFeedback(b);
            return b;
        },
        heading: (text, tail = null) => ui.row([
            ui.text(text, { size: 12, weight: 600, alpha: 0.6, x_expand: true }), ...(tail ? [tail] : []),
        ], { x_expand: true }),
        draw(paint, props = {}) {
            const area = new St.DrawingArea(props);
            area.connect('repaint', () => {
                const cr = area.get_context();
                paint(cr, ...area.get_surface_size());
                cr.$dispose();
            });
            return area;
        },
        refresh() {
            if (ui.gone()) return;
            ui.u = textScale(node.width, node.height, grow);
            const pad = Math.round(padding * Math.min(ui.u, 1.2));
            body.destroy_all_children();
            body.style = `padding: ${pad}px;`;
            render(ui, node.width - pad * 2, node.height - pad * 2);
        },
    };
    onResize(node, () => ui.refresh());
    return ui;
}

function box(orientation, children, gap, props) {
    const b = new St.BoxLayout({ orientation, style: `spacing: ${Math.round(gap)}px;`, ...props });
    children.forEach(c => b.add_child(c));
    return b;
}

export const spacer = () => new St.Widget({ x_expand: true, y_expand: true });

/** A progress ring starting at twelve o'clock. */
export function ring(cr, cx, cy, radius, thickness, value, color, track = 0.18) {
    const { r, g, b } = parseCssColor(color);
    cr.setLineWidth(thickness);
    cr.setSourceRGBA(r, g, b, track);
    cr.arc(cx, cy, radius, 0, Math.PI * 2);
    cr.stroke();
    const v = Math.max(0, Math.min(1, value));
    if (v <= 0) return;
    cr.setLineCap(1);
    cr.setSourceRGBA(r, g, b, 1);
    cr.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * v);
    cr.stroke();
}

export function pill(cr, x, y, w, h) {
    const r = Math.min(h / 2, w / 2);
    cr.newSubPath();
    cr.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
    cr.arc(x + r, y + r, r, Math.PI / 2, Math.PI * 1.5);
    cr.closePath();
}

export function notify(title, body, icon = 'alarm-symbolic') {
    const source = new MessageTray.Source({ title, iconName: icon });
    Main.messageTray.add(source);
    source.addNotification(new MessageTray.Notification({ source, title, body, iconName: icon, urgency: MessageTray.Urgency.CRITICAL }));
    global.display.get_sound_player().play_from_theme('alarm-clock-elapsed', title, null);
}

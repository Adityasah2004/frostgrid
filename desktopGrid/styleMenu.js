import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import { Slider } from 'resource:///org/gnome/shell/ui/slider.js';
import { DEFAULT_CORNER_RADIUS_PX, isBare, isDarkBackgroundColor } from '../utils/widgetUtils.js';
import { TINT_ALPHA } from './glass.js';

const CARD_COLORS = ['#1c1c1e', '#f2f2f7', '#7a1f2b', '#7a4a12', '#1f5a3a', '#12566a', '#1f3f8a', '#4b2a85', '#7d2a5c'];
const TEXT_COLORS = ['#ffffff', '#1c1c1e', '#ff453a', '#ff9f0a', '#ffd60a', '#30d158', '#40c8e0', '#409cff', '#bf5af2'];
const ACCENTS = ['#ff453a', '#ff9f0a', '#ffd60a', '#30d158', '#40c8e0', '#409cff', '#bf5af2', '#ff6482', '#ffffff'];
const MAX_RADIUS = 40;
const SAVE_MS = 350;
// A thin light tint over a dark wallpaper only looks grey.
const LIGHT_ALPHA = 0.88;
const FREE_OF_COLOR = ['image', 'slideshow'];
export const STYLE_KEYS = ['overrideColors', 'bgColor', 'fgColor', 'accentColor', 'cardAlpha', 'cardRadius'];

function swatches(label, colors, current, onPick) {
    const item = new PopupMenu.PopupBaseMenuItem({ activate: false, hover: false, can_focus: false });
    const box = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, style: 'spacing: 6px;', x_expand: true });
    const row = new St.BoxLayout({ style: 'spacing: 6px;' });
    box.add_child(new St.Label({ text: label, style: 'font-size: 0.9em;' }));
    box.add_child(row);
    const dots = [];
    const paint = picked => dots.forEach(({ dot, color }) => {
        dot.style = `width: 22px; height: 22px; padding: 0; border-radius: 22px; background-color: ${color}; border: 2px solid ${color === picked ? '#409cff' : 'rgba(128,128,128,0.45)'};`;
    });
    for (const color of colors) {
        const dot = new St.Button({ can_focus: true, accessible_name: `${label} ${color}` });
        dot.connect('clicked', () => { paint(color); onPick(color); });
        dots.push({ dot, color });
        row.add_child(dot);
    }
    paint(current);
    item.add_child(box);
    return item;
}

function sliderRow(label, value, onChange, onDone) {
    const item = new PopupMenu.PopupBaseMenuItem({ activate: false, hover: false, can_focus: false });
    const slider = new Slider(value);
    slider.accessible_name = label;
    let timer = 0, dragging = false;
    const done = () => {
        if (timer) GLib.Source.remove(timer);
        timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SAVE_MS, () => {
            timer = 0;
            if (dragging) return GLib.SOURCE_REMOVE;
            onDone(slider.value);
            return GLib.SOURCE_REMOVE;
        });
    };
    slider.connect('drag-begin', () => { dragging = true; });
    slider.connect('drag-end', () => { dragging = false; done(); });
    slider.connect('notify::value', () => { onChange(slider.value); done(); });
    slider.connect('destroy', () => {
        if (!timer) return;
        GLib.Source.remove(timer);
        onDone(slider.value);
    });
    item.add_child(new St.Label({ text: label, y_align: Clutter.ActorAlign.CENTER, style: 'min-width: 92px; font-size: 0.9em;' }));
    item.add_child(slider);
    return item;
}

/** The card's own colours, transparency and corners. */
export function addStyleMenu(menu, grid, widget) {
    const style = new PopupMenu.PopupSubMenuMenuItem('Style');
    const set = change => grid.styleCard(widget.id, change);
    const reset = () => style.menu.addAction('Reset Style', () => set(Object.fromEntries(STYLE_KEYS.map(k => [k, undefined]))));
    if (isBare(widget)) {
        style.menu.addMenuItem(swatches('Text', TEXT_COLORS, widget.overrideColors ? widget.fgColor : TEXT_COLORS[0],
            fgColor => set({ overrideColors: true, fgColor })));
        reset();
        menu.addMenuItem(style);
        return;
    }
    const tinted = !FREE_OF_COLOR.includes(widget.type);
    if (tinted) {
        style.menu.addMenuItem(swatches('Card', CARD_COLORS, widget.overrideColors ? widget.bgColor : null,
            color => set({ overrideColors: true, bgColor: color, ...(isDarkBackgroundColor(color) ? { fgColor: '#ffffff' } : { fgColor: '#1c1c1e', cardAlpha: widget.cardAlpha ?? LIGHT_ALPHA }) })));
        style.menu.addMenuItem(swatches('Accent', ACCENTS, widget.accentColor, accentColor => set({ accentColor })));
        const alpha = v => Math.round((1 - v) * 100) / 100;
        style.menu.addMenuItem(sliderRow('Transparency', 1 - (widget.cardAlpha ?? TINT_ALPHA),
            v => grid.previewStyle(widget.id, { cardAlpha: alpha(v) }), v => set({ cardAlpha: alpha(v) })));
    }
    const radius = v => Math.round(v * MAX_RADIUS);
    style.menu.addMenuItem(sliderRow('Corners', (widget.cardRadius ?? DEFAULT_CORNER_RADIUS_PX) / MAX_RADIUS,
        v => grid.previewStyle(widget.id, { cardRadius: radius(v) }), v => set({ cardRadius: radius(v) })));
    if (tinted) {
        style.menu.addAction('Use on All Cards', () => {
            const now = grid.activeWidgets().find(w => w.id === widget.id) ?? widget;
            grid.styleCard(null, Object.fromEntries(STYLE_KEYS.map(k => [k, now[k]])));
        });
    }
    reset();
    menu.addMenuItem(style);
}

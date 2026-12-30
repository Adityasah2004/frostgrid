import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import { createCard, everyMinute } from './kit.js';
import { resolveUse24h } from '../../utils/widgetUtils.js';
import { formatTimeParts } from '../../shell/widgetUIUtils.js';
import { loadFonts } from '../../utils/fonts.js';

// After the Mond skin for Rainmeter: weekday, date and time straight on the wallpaper.
// The skin's own font, Anurati, is used if it is installed. Frostgrid Display and Quicksand come with the extension.
const DAY_FONT = 'Anurati, Frostgrid Display, Quicksand';
const PLAIN_FONT = 'Quicksand';
const TEXT_FONT = 'Quicksand';
const PROBE = 100;
// All in heights of a weekday capital, as in the skin.
const DAY_SPACING = 0.5;
const TEXT_SIZE = 0.45;
const TEXT_SPACING = 0.045;
const GAP = 0.36;
const LINES = 3.05;

/** Height of a capital and width of the longest weekday, so the size stays put all week. */
function measureDays(node) {
    loadFonts(node);
    const monday = GLib.DateTime.new_local(2024, 1, 1, 12, 0, 0);
    const names = Array.from({ length: 7 }, (_, i) => weekday(monday.add_days(i)));
    // Both display fonts only have the letters A to Z.
    const family = names.every(name => /^[A-Z ]+$/.test(name)) ? DAY_FONT : PLAIN_FONT;
    const layout = Pango.Layout.new(node.get_pango_context());
    const font = Pango.FontDescription.from_string(family);
    font.set_absolute_size(PROBE * Pango.SCALE);
    layout.set_font_description(font);
    const ink = text => { layout.set_text(text, -1); return layout.get_pixel_extents()[0]; };
    const cap = ink('S').height;
    const widths = names.map(day => ink(day).width + (Array.from(day).length - 1) * cap * DAY_SPACING);
    return { family, cap, width: Math.max(...widths) };
}

const weekday = now => now.format('%A').toUpperCase();

export function createMondNode(config, w, h, x, y) {
    const color = (config.overrideColors && config.fgColor) || '#ffffff';
    const is24h = resolveUse24h(config);
    let labels = null, days = null;

    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        days ??= measureDays(ui.node);
        const cap = Math.min(width * days.cap / days.width, height / LINES);
        const line = (font, size, spacing, weight) => {
            const label = ui.text('', { x_align: Clutter.ActorAlign.CENTER });
            const blur = Math.max(2, Math.round(cap * 0.16));
            label.style = `font-family: ${font}; font-size: ${size.toFixed(1)}px; font-weight: ${weight}; letter-spacing: ${spacing.toFixed(1)}px; color: ${color}; text-shadow: 0 1px ${blur}px rgba(0,0,0,0.6);`;
            label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            return label;
        };
        labels = [
            line(days.family, PROBE * cap / days.cap, cap * DAY_SPACING, 400),
            line(TEXT_FONT, cap * TEXT_SIZE, cap * TEXT_SPACING, 700),
            line(TEXT_FONT, cap * TEXT_SIZE * 0.94, cap * TEXT_SPACING, 700),
        ];
        const column = ui.column(labels, { x_expand: true, y_expand: true, y_align: Clutter.ActorAlign.CENTER });
        column.style = `spacing: ${Math.round(cap * GAP)}px;`;
        ui.body.add_child(column);
        tick();
    }, { padding: 10 });

    function tick() {
        if (!labels || ui.gone()) return;
        const now = GLib.DateTime.new_now_local();
        const { time, ampm } = formatTimeParts(now, is24h);
        labels[0].text = weekday(now);
        labels[1].text = now.format('%d  %B, %Y.').toUpperCase();
        labels[2].text = `- ${[time, ampm].filter(Boolean).join(' ')} -`;
    }

    everyMinute(ui, tick);
    ui.cleanup(() => { labels = null; });
    ui.refresh();
    return ui.node;
}

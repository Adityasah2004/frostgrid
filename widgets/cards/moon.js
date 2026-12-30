// Moon picture from Grid Desktop (github.com/pelach/grid-desktop, GPL-3.0).
import St from 'gi://St';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import { createCard } from './kit.js';

const MONTH = 29.530588853;
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const NAMES = ['New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous', 'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent'];

export function createMoonNode(config, w, h, x, y) {
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const age = ((Date.now() - NEW_MOON) / 864e5 % MONTH + MONTH) % MONTH;
        const phase = age / MONTH;
        const lit = (1 - Math.cos(phase * 2 * Math.PI)) / 2;
        // Quarters and full and new last about a day either side.
        const near = Math.round(phase * 4);
        const exact = Math.abs(phase - near / 4) * MONTH < 1;
        const name = NAMES[exact ? (near % 4) * 2 : Math.floor(phase * 4) * 2 + 1];
        const date = part => {
            const days = ((part - phase) * MONTH + MONTH) % MONTH;
            return new Date(Date.now() + days * 864e5).toLocaleDateString([], { day: 'numeric', month: 'short' });
        };
        const wide = width / height > 1.5;
        const size = Math.floor(wide ? Math.min(height, width * 0.38) : height < 80 ? Math.min(width, height) : Math.min(width, height - (height / width > 1.5 ? 130 : 42) * ui.u));
        const moon = new St.Widget({ layout_manager: new Clutter.BinLayout(), width: size, height: size, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER,
            style: `background-image: url("file://${config.extensionPath}/assets/moon/moon.png"); background-size: contain;` });
        moon.add_child(ui.draw(cr => {
            const c = size / 2, r = size * 0.47;
            const side = phase < 0.5 ? 1 : -1; // the dark limb: left while waxing, right while waning
            cr.moveTo(c, c - r);
            for (let i = 0; i <= 48; i++) {
                const a = -Math.PI / 2 + Math.PI * i / 48;
                cr.lineTo(c - side * r * Math.cos(a), c + r * Math.sin(a));
            }
            for (let i = 48; i >= 0; i--) {
                const a = -Math.PI / 2 + Math.PI * i / 48;
                cr.lineTo(c + side * r * (1 - 2 * lit) * Math.cos(a), c + r * Math.sin(a));
            }
            cr.closePath();
            cr.setSourceRGBA(0.03, 0.03, 0.06, 0.86);
            cr.fill();
        }, { x_expand: true, y_expand: true }));
        const align = wide ? {} : { x_align: Clutter.ActorAlign.CENTER };
        if (!wide && height < 80) {
            // Too small for words: the moon alone.
            moon.set({ x_expand: true, y_expand: true });
            ui.body.add_child(moon);
            return;
        }
        const title = [ui.text(name, { size: wide ? 15 : 12, weight: 600, ...align }), ui.text(`${Math.round(lit * 100)}% lit`, { size: 12, alpha: 0.6, ...align })];
        if (!wide) {
            const line = (label, value) => ui.row([ui.text(label, { size: 12, alpha: 0.6, x_expand: true }), ui.text(value, { size: 12, weight: 600 })], { x_expand: true });
            const more = height - size > 120 * ui.u ? [ui.column([line('Full', date(0.5)), line('New', date(1))], { gap: 4, x_expand: true })] : [];
            if (more.length) title.forEach(t => { t.x_expand = true; });
            ui.body.add_child(more.length ? ui.column([moon, ui.column(title, { gap: 0 }), ...more], { gap: 12, x_expand: true, y_expand: true, y_align: Clutter.ActorAlign.CENTER }) : ui.column([moon, ui.column(title, { gap: 0 })], { gap: 5, x_expand: true, y_expand: true, y_align: Clutter.ActorAlign.CENTER }));
            return;
        }
        const line = (label, value) => ui.row([ui.text(label, { size: 12, alpha: 0.6, x_expand: true }), ui.text(value, { size: 12, weight: 600 })], { x_expand: true });
        if (width / height > 3.4) {
            ui.body.add_child(ui.row([moon, ui.column(title, { gap: 0, x_expand: true, y_align: Clutter.ActorAlign.CENTER }),
                ui.column([line('Full moon', date(0.5)), line('New moon', date(1))], { gap: 4, width: Math.round(150 * ui.u), y_align: Clutter.ActorAlign.CENTER })], { gap: 14, x_expand: true, y_expand: true }));
            return;
        }
        ui.body.add_child(ui.row([moon, ui.column([
            ui.column(title, { gap: 0 }), ...(height > 80 ? [line('Full moon', date(0.5)), line('New moon', date(1))] : []),
        ], { gap: 6, x_expand: true, y_expand: true, y_align: Clutter.ActorAlign.CENTER })], { gap: 14, x_expand: true, y_expand: true }));
    });
    const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1800, () => { ui.refresh(); return GLib.SOURCE_CONTINUE; });
    ui.cleanup(() => GLib.Source.remove(timer));
    ui.refresh();
    return ui.node;
}

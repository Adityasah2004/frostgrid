import St from 'gi://St';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import { createCard } from './kit.js';

// Six small steps a second, like a mechanical watch: every redraw of the desktop has a cost,
// and a hand moved on each frame kept the processor busy. On battery it steps once a second.
const SWEEP_MS = 1000 / 6;
const STEP_MS = 1000;

/** Calls `onChange(onBattery)` now and whenever the charger comes or goes. */
function followPower(onChange) {
    const bus = Gio.DBus.system;
    const [name, path, props] = ['org.freedesktop.UPower', '/org/freedesktop/UPower', 'org.freedesktop.DBus.Properties'];
    const cancellable = new Gio.Cancellable();
    const id = bus.signal_subscribe(name, props, 'PropertiesChanged', path, name, 0, (_c, _s, _p, _i, _n, params) => {
        const { OnBattery } = params.recursiveUnpack()[1];
        if (OnBattery !== undefined) onChange(OnBattery);
    });
    bus.call(name, path, props, 'Get', new GLib.Variant('(ss)', [name, 'OnBattery']), null, 0, 3000, cancellable, (_b, res) => {
        try { onChange(bus.call_finish(res).recursiveUnpack()[0]); } catch { /* a desktop without UPower: mains */ }
    });
    return () => { cancellable.cancel(); bus.signal_unsubscribe(id); };
}

export function createAnalogClockNode(config, w, h, x, y) {
    let hands = null, shown = '';
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const size = Math.floor(Math.min(width, height));
        const face = new St.Widget({ width: size, height: size, x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER });
        const R = size / 2;
        const ink = parse(ui.ink(1));
        face.add_child(ui.draw(cr => {
            cr.setLineCap(1);
            for (let i = 0; i < 60; i++) {
                const hour = i % 5 === 0;
                if (!hour && size < 110) continue;
                const a = i * Math.PI / 30;
                const len = hour ? R * 0.1 : R * 0.045;
                cr.setLineWidth(hour ? Math.max(1.5, R * 0.03) : Math.max(1, R * 0.012));
                cr.setSourceRGBA(...ink, hour ? 0.9 : 0.35);
                cr.moveTo(R + Math.sin(a) * (R - 2), R - Math.cos(a) * (R - 2));
                cr.lineTo(R + Math.sin(a) * (R - 2 - len), R - Math.cos(a) * (R - 2 - len));
                cr.stroke();
            }
        }, { width: size, height: size }));
        if (size >= 130) {
            for (let n = 1; n <= 12; n++) {
                const label = ui.text(n, { size: size * 0.085 / ui.u, weight: 600 });
                face.add_child(label);
                const [nw, nh] = [ui.widthOf(n, size * 0.085, { weight: 600 }) - 2, size * 0.085 * 1.25];
                const a = n * Math.PI / 6;
                label.set_position(Math.round(R + Math.sin(a) * R * 0.74 - nw / 2), Math.round(R - Math.cos(a) * R * 0.74 - nh / 2));
            }
        }
        // Each hand is painted once, upright, then only turned.
        const hand = (length, tail, thick, color) => {
            const a = ui.draw(cr => {
                cr.setLineCap(1);
                cr.setLineWidth(thick);
                cr.setSourceRGBA(...color, 1);
                cr.moveTo(R, R + tail);
                cr.lineTo(R, R - length);
                cr.stroke();
            }, { width: size, height: size });
            a.set_pivot_point(0.5, 0.5);
            face.add_child(a);
            return a;
        };
        const accent = parse(ui.accent);
        hands = [hand(R * 0.48, 0, Math.max(3, R * 0.075), ink), hand(R * 0.76, 0, Math.max(2.5, R * 0.055), ink), hand(R * 0.86, R * 0.16, Math.max(1.2, R * 0.022), accent)];
        face.add_child(ui.draw(cr => {
            cr.setSourceRGBA(...accent, 1);
            cr.arc(R, R, Math.max(2.5, R * 0.055), 0, Math.PI * 2);
            cr.fill();
        }, { width: size, height: size }));
        // Room beside or under the face goes to the date.
        const now = GLib.DateTime.new_now_local();
        shown = now.format('%F');
        const wide = width - size > 76, tall = height - size > 44;
        if (wide || tall) {
            const [bw, bh] = wide ? [width - size - 18, height] : [width, Math.min(height - size - 14, 130)];
            const align = { x_align: Clutter.ActorAlign.CENTER };
            const line = (text, share, max, style) => ui.text(text, { px: ui.fit(text, bw, bh * share, { min: 11, max, weight: style.weight }), ...align, ...style });
            const words = ui.column([
                line(now.format(bw > 110 ? '%A' : '%a'), 0.26, 30, { weight: 600, color: ui.accent }), ...(bh > 60 ? [line(now.format('%-d'), 0.44, 90, { weight: 300 })] : []),
                line(now.format(bh > 60 ? '%B' : '%-d %b'), 0.24, 24, { weight: 400, alpha: 0.65 }),
            ], { gap: 0, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER, x_expand: true });
            face.set({ x_expand: false, y_expand: false });
            const all = { x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER };
            ui.body.add_child(wide ? ui.row([face, words], { gap: 18 / ui.u, ...all }) : ui.column([face, words], { gap: 14 / ui.u, ...all }));
        } else {
            ui.body.add_child(face);
        }
        turn();
    }, { padding: 12 });

    function turn() {
        if (!hands) return;
        const now = GLib.DateTime.new_now_local();
        if (shown !== now.format('%F')) { ui.refresh(); return; }
        const s = onBattery ? now.get_second() : now.get_seconds();
        const m = now.get_minute() + s / 60;
        hands[2].rotation_angle_z = s * 6;
        hands[1].rotation_angle_z = m * 6;
        hands[0].rotation_angle_z = (now.get_hour() % 12 + m / 60) * 30;
    }
    // Ticks only while the card can be seen.
    let timer = 0, onBattery = false;
    const stop = () => { if (timer) GLib.Source.remove(timer); timer = 0; };
    const sync = () => {
        stop();
        if (!ui.node.mapped) return;
        turn();
        timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, onBattery ? STEP_MS : SWEEP_MS, () => { turn(); return GLib.SOURCE_CONTINUE; });
    };
    ui.node.connect('notify::mapped', sync);
    const unfollow = followPower(value => { onBattery = value; sync(); });
    ui.cleanup(() => { stop(); unfollow(); hands = null; });
    ui.refresh();
    return ui.node;
}

const parse = css => css.startsWith('#')
    ? [1, 3, 5].map(i => parseInt(css.slice(i, i + 2), 16) / 255)
    : css.match(/[\d.]+/g).slice(0, 3).map(v => v / 255);

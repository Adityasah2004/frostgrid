import St from 'gi://St';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import { createCard, ring, GREEN, RED, YELLOW } from './kit.js';

const UPOWER = 'org.freedesktop.UPower';
const DEVICE = 'org.freedesktop.UPower.Device';
const PROPS = 'org.freedesktop.DBus.Properties';
// UPower device kinds worth a ring; line power and unknown ones are left out.
const ICONS = {
    2: 'computer-symbolic', 3: 'uninterruptible-power-supply-symbolic', 5: 'input-mouse-symbolic', 6: 'input-keyboard-symbolic',
    8: 'phone-symbolic', 9: 'multimedia-player-symbolic', 10: 'tablet-symbolic', 12: 'input-gaming-symbolic', 13: 'input-tablet-symbolic',
    17: 'audio-headset-symbolic', 18: 'audio-speakers-symbolic', 19: 'audio-headphones-symbolic', 28: 'bluetooth-active-symbolic',
};
const PLUGGED = [1, 4, 5];

function followBatteries(onChange) {
    const bus = Gio.DBus.system;
    const cancellable = new Gio.Cancellable();
    const devices = new Map();
    const report = () => onChange([...devices.values()].filter(d => d.IsPresent !== false && ICONS[d.Type])
        .sort((a, b) => (b.PowerSupply ? 1 : 0) - (a.PowerSupply ? 1 : 0)));
    const call = (path, iface, method, args, then) => bus.call(UPOWER, path, iface, method, args, null, 0, 3000, cancellable, (_b, res) => {
        let reply;
        try { reply = bus.call_finish(res).recursiveUnpack(); } catch { return; }
        then(...reply);
    });
    const load = path => call(path, PROPS, 'GetAll', new GLib.Variant('(s)', [DEVICE]), props => { devices.set(path, props); report(); });
    const root = '/org/freedesktop/UPower';
    const ids = [
        bus.signal_subscribe(UPOWER, UPOWER, null, root, null, 0, (_c, _s, _p, _i, name, params) => {
            const [path] = params.recursiveUnpack();
            if (name === 'DeviceAdded') load(path);
            else if (name === 'DeviceRemoved' && devices.delete(path)) report();
        }),
        bus.signal_subscribe(UPOWER, PROPS, 'PropertiesChanged', null, DEVICE, 0, (_c, _s, path, _i, _n, params) => {
            if (!devices.has(path)) return;
            Object.assign(devices.get(path), params.recursiveUnpack()[1]);
            report();
        }),
    ];
    call(root, UPOWER, 'EnumerateDevices', null, paths => paths.forEach(load));
    return () => { cancellable.cancel(); ids.forEach(id => bus.signal_unsubscribe(id)); };
}

const nameOf = d => d.PowerSupply ? 'Laptop' : d.Model || 'Device';

export function createBatteryNode(config, w, h, x, y) {
    let devices = [];
    let shown = '';
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        if (devices.length === 0) {
            ui.body.add_child(ui.text('No batteries', { alpha: 0.6, x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.CENTER }));
            return;
        }
        // Largest ring that fits every device; a lone device gets the whole card.
        const label = 18 * ui.u;
        const fit = count => {
            let best = { size: 0, cols: 1 };
            for (let cols = 1; cols <= count; cols++) {
                if (cols > 1 && width / cols < 52 * ui.u) break; // the percentages would be cut
                const rows = Math.ceil(count / cols);
                const size = Math.floor(Math.min((width - (cols - 1) * 14) / cols, (height - (rows - 1) * 8) / rows - label));
                if (size > best.size) best = { size, cols };
            }
            return best;
        };
        // A card too small for all of them shows the first ones.
        let count = devices.length;
        while (count > 1 && fit(count).size < 26) count--;
        const best = fit(count);
        const size = Math.max(24, Math.min(best.size, 170));
        const names = (width / (best.cols)) > 96 * ui.u && size > 60;
        const lines = [];
        devices.slice(0, count).forEach((d, i) => {
            if (i % (best.cols) === 0) lines.push([]);
            lines.at(-1).push(cell(ui, d, names && height > size + 40 * ui.u ? size - 14 * ui.u : size, names && height > size + 40 * ui.u));
        });
        ui.body.add_child(ui.column(lines.map(l => ui.row(l, { gap: 14 / ui.u, x_align: Clutter.ActorAlign.CENTER, x_expand: true })), {
            gap: 8 / ui.u, x_expand: true, y_expand: true, y_align: Clutter.ActorAlign.CENTER,
        }));
    });
    function cell(ui, d, size, named) {
        const color = d.Percentage <= 10 ? RED : d.Percentage <= 20 ? YELLOW : GREEN;
        const thick = Math.max(4, size * 0.1);
        const plugged = PLUGGED.includes(d.State);
        const face = new St.Widget({ layout_manager: new Clutter.BinLayout(), width: size, height: size, x_align: Clutter.ActorAlign.CENTER });
        face.add_child(ui.draw((cr, a, b) => ring(cr, a / 2, b / 2, a / 2 - thick / 2 - 1, thick, d.Percentage / 100, color), { x_expand: true, y_expand: true }));
        face.add_child(ui.icon(ICONS[d.Type], { size: size * 0.34 / ui.u, x_expand: true, x_align: Clutter.ActorAlign.CENTER }));
        const percent = ui.text(`${Math.round(d.Percentage)}%`, { size: size > 80 ? 15 : 13, weight: 600, digits: true });
        const under = ui.row([...(plugged ? [ui.icon('thunderbolt-symbolic', { size: 11, color: GREEN })] : []), percent], { gap: 3, x_align: Clutter.ActorAlign.CENTER });
        const name = named ? [ui.text(nameOf(d), { size: 11, alpha: 0.6, x_align: Clutter.ActorAlign.CENTER })] : [];
        return ui.column([face, under, ...name], { gap: 1 });
    }
    const stop = followBatteries(list => {
        const key = JSON.stringify(list.map(d => [d.Type, d.Model, Math.round(d.Percentage), PLUGGED.includes(d.State)]));
        devices = list;
        if (key === shown) return;
        shown = key;
        ui.refresh();
    });
    ui.cleanup(stop);
    ui.refresh();
    return ui.node;
}

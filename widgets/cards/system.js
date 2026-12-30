import St from 'gi://St';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import { createCard, pill, ring, RED } from './kit.js';
import { cpuRamEngine } from '../../utils/systemMonitorEngine.js';
import { parseCssColor } from '../../utils/widgetUtils.js';

const size = bytes => {
    const gb = bytes / 1e9;
    return gb >= 1000 ? `${(gb / 1000).toFixed(1)} TB` : gb >= 10 ? `${Math.round(gb)} GB` : `${gb.toFixed(1)} GB`;
};

function askSpace(file, cancellable, then) {
    file.query_filesystem_info_async('filesystem::size,filesystem::free', GLib.PRIORITY_LOW, cancellable, (f, res) => {
        try {
            const info = f.query_filesystem_info_finish(res);
            then({ total: info.get_attribute_uint64('filesystem::size'), free: info.get_attribute_uint64('filesystem::free') });
        } catch { then(null); }
    });
}

export function createStorageNode(config, w, h, x, y) {
    const monitor = Gio.VolumeMonitor.get();
    const cancellable = new Gio.Cancellable();
    let disks = [];
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const bar = (d, thick) => ui.draw((cr, a, b) => {
            const used = 1 - d.free / d.total;
            const c = parseCssColor(used > 0.9 ? RED : ui.accent);
            const ink = parseCssColor(ui.ink(1));
            pill(cr, 0, 0, a, b);
            cr.setSourceRGBA(ink.r, ink.g, ink.b, 0.12);
            cr.fill();
            pill(cr, 0, 0, Math.max(b, a * used), b);
            cr.setSourceRGBA(c.r, c.g, c.b, 1);
            cr.fill();
        }, { x_expand: true, height: Math.round(thick * ui.u) });
        const [first, ...rest] = disks;
        if (!first) return;
        const room = Math.max(0, Math.floor((height - 78 * ui.u) / (36 * ui.u)));
        ui.body.add_child(ui.column([
            ...(height > 90 ? [ui.heading('Storage', ui.icon('drive-harddisk-symbolic', { size: 14, alpha: 0.6 }))] : []),
            ui.column([
                ui.row([ui.text(size(first.free), { px: ui.fit('888 GB', width - 40 * ui.u, height * (rest.length && room ? 0.2 : 0.34), { weight: 600, min: 18, max: 64 }), weight: 600, digits: true }), ui.text(width > 230 * ui.u ? `free of ${size(first.total)}` : 'free', { size: 13, alpha: 0.6, y_align: Clutter.ActorAlign.END })], { gap: 5 }),
                bar(first, 9), ...(width > 230 * ui.u ? [] : [ui.text(`of ${size(first.total)}`, { size: 12, alpha: 0.6 })]),
            ], { gap: 5, x_expand: true, y_expand: true, y_align: Clutter.ActorAlign.CENTER }),
            ...rest.slice(0, room).map(d => ui.column([
                ui.row([ui.text(d.name, { size: 12, weight: 500, x_expand: true }), ui.text(`${size(d.free)} free`, { size: 12, alpha: 0.6 })], { x_expand: true }), bar(d, 5),
            ], { gap: 4, x_expand: true })),
        ], { gap: 8, x_expand: true, y_expand: true }));
    });
    const load = () => {
        const places = [{ name: 'This laptop', file: Gio.File.new_for_path('/') },
            ...monitor.get_mounts().filter(m => !m.is_shadowed() && m.get_root().is_native()).map(m => ({ name: m.get_name(), file: m.get_root() }))];
        const found = [];
        let waiting = places.length;
        places.forEach((p, i) => askSpace(p.file, cancellable, space => {
            if (space?.total) found[i] = { name: p.name, ...space };
            if (--waiting || ui.gone()) return;
            disks = found.filter(Boolean);
            ui.refresh();
        }));
    };
    const ids = ['mount-added', 'mount-removed'].map(s => monitor.connect(s, load));
    const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 120, () => { load(); return GLib.SOURCE_CONTINUE; });
    ui.cleanup(() => { cancellable.cancel(); ids.forEach(id => monitor.disconnect(id)); GLib.Source.remove(timer); });
    ui.refresh();
    load();
    return ui.node;
}

const RINGS = [['Processor', '#ff375f'], ['Memory', '#30d158'], ['Disk', '#0a84ff']];

export function createRingsNode(config, w, h, x, y) {
    const cancellable = new Gio.Cancellable();
    const values = [0, 0, 0];
    let area = null, labels = [];
    const percent = v => `${Math.round(v * 100)}%`;
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const wide = width / height > 1.45, tall = height / width > 1.45;
        const big = !wide && !tall && height > 250;
        const d = Math.floor(big ? height - 56 * ui.u : Math.min(width, height, wide ? width * 0.5 : height));
        const thick = d * 0.105;
        area = ui.draw(cr => RINGS.forEach(([, color], i) => ring(cr, d / 2, d / 2, d / 2 - thick / 2 - 1 - i * thick * 1.22, thick, values[i], color)),
            { width: d, height: d, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER, x_expand: !wide, y_expand: !tall && !big });
        labels = [];
        if (!wide && !tall && !big) { ui.body.add_child(area); return; }
        labels = values.map(v => ui.text(percent(v), { size: height < 90 ? 14 : 18, weight: 600, digits: true }));
        const across = big || (wide && height < 112 * ui.u && width - d > 210 * ui.u);
        const flat = tall || (wide && !across && height < 112 * ui.u);
        const legend = RINGS.map(([name, color], i) => {
            const title = ui.text(name, { size: 11, weight: 600, color, x_expand: flat });
            return flat ? ui.row([title, labels[i]], { x_expand: true }) : ui.column([title, labels[i]], { gap: 0, x_expand: across });
        });
        if (tall || big) {
            const words = tall ? ui.column(legend, { gap: 6, x_expand: true }) : ui.row(legend, { gap: 12, x_expand: true });
            ui.body.add_child(ui.column([area, words], { gap: 14, x_expand: true, y_expand: true, y_align: Clutter.ActorAlign.CENTER }));
            return;
        }
        ui.body.add_child(ui.row([area, (across ? ui.row(legend, { gap: 12, y_align: Clutter.ActorAlign.CENTER, x_expand: true }) : ui.column(legend, { gap: flat ? 2 : 4, y_align: Clutter.ActorAlign.CENTER, x_expand: true }))], { gap: 18, x_expand: true, y_expand: true }));
    }, { padding: 12 });
    const show = () => {
        if (ui.gone()) return;
        area?.queue_repaint();
        labels.forEach((l, i) => { l.text = percent(values[i]); });
    };
    const disk = () => askSpace(Gio.File.new_for_path('/'), cancellable, s => { if (s?.total) { values[2] = 1 - s.free / s.total; show(); } });
    const release = cpuRamEngine.subscribe(data => { values[0] = data.cpuProgress; values[1] = data.ramProgress; show(); });
    const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 120, () => { disk(); return GLib.SOURCE_CONTINUE; });
    ui.cleanup(() => { release(); cancellable.cancel(); GLib.Source.remove(timer); area = null; labels = []; });
    ui.refresh();
    disk();
    return ui.node;
}

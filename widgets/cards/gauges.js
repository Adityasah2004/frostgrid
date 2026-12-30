import St from 'gi://St';
import Clutter from 'gi://Clutter';
import { createCard } from './kit.js';
import { drawSparkline, SPARK_SAMPLE_CAPACITY } from '../../shell/widgetUIUtils.js';
import { cpuRamEngine, networkEngine } from '../../utils/systemMonitorEngine.js';
import { parseCssColor } from '../../utils/widgetUtils.js';

export function formatBytesPerSecond(speed) {
    if (speed < 1024) return `${Math.round(speed)} B/s`;
    const kb = speed / 1024;
    return kb < 1000 ? `${kb.toFixed(kb < 10 ? 1 : 0)} KB/s` : `${(kb / 1024).toFixed(1)} MB/s`;
}

/** Two readings side by side, each over the trace of its last minute or so. */
function createPair(config, w, h, x, y, names, engine, read, words, peak, longest) {
    const samples = [[], []];
    let labels = [], units = [], traces = [];
    const show = () => samples.forEach((s, i) => {
        const [value, unit] = words(s.at(-1) ?? 0);
        labels[i].text = value;
        units[i].text = unit;
        traces[i].queue_repaint();
    });
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        labels = [];
        units = [];
        const compact = height < 76;
        const colors = [parseCssColor(ui.accent), parseCssColor(ui.ink(1))];
        traces = colors.map((c, i) => ui.draw((cr, a, b) => drawSparkline(cr, a, b, samples[i], peak(samples[i]), c.r, c.g, c.b, compact ? 0.55 : 0.9),
            { x_expand: true, y_expand: true, ...(compact ? { height: Math.round(height * 0.4), y_align: Clutter.ActorAlign.END } : {}) }));
        // Numbers as large as the longest reading allows, leaving half the card to the traces.
        const each = (width - 14 * ui.u) / 2;
        const px = ui.fit(longest, each * 1.15, compact ? height * 0.5 : height * 0.36, { weight: 600, min: 13, max: 54 });
        const small = Math.max(10, Math.min(px * 0.6, 20));
        const cells = names.map((name, i) => {
            labels.push(ui.text('', { px, weight: 600, digits: true }));
            units.push(ui.text('', { px: small, alpha: 0.6, y_align: Clutter.ActorAlign.END }));
            const text = ui.column([ui.text(name, { px: Math.min(small, ui.fit('Memory', each, 40, { weight: 500, min: 9 })), weight: 500, alpha: 0.65 }), ui.row([labels[i], units[i]], { gap: 3 })], { gap: 0, x_expand: true });
            if (!compact) return ui.column([text, traces[i]], { gap: 6, x_expand: true, y_expand: true });
            const cell = new St.Widget({ layout_manager: new Clutter.BinLayout(), x_expand: true, y_expand: true });
            cell.add_child(traces[i]);
            cell.add_child(text);
            return cell;
        });
        const row = ui.row(cells, { gap: 14, x_expand: true, y_expand: true });
        row.layout_manager.homogeneous = true;
        ui.body.add_child(row);
        show();
    }, { padding: 12 });
    ui.refresh();
    ui.cleanup(engine.subscribe(data => {
        if (ui.gone()) return;
        read(data).forEach((v, i) => {
            samples[i].push(v);
            if (samples[i].length > SPARK_SAMPLE_CAPACITY) samples[i].shift();
        });
        show();
    }));
    return ui.node;
}

export const createCpuRamNode = (config, w, h, x, y) => createPair(config, w, h, x, y, ['CPU', 'Memory'], cpuRamEngine,
    d => [d.cpuProgress, d.ramProgress], v => [`${Math.round(v * 100)}`, '%'], () => 1, '100 %');

export const createNetworkSpeedNode = (config, w, h, x, y) => createPair(config, w, h, x, y, ['Down', 'Up'], networkEngine,
    d => [d.downloadSpeed, d.uploadSpeed], v => formatBytesPerSecond(v).split(' '), s => Math.max(1024, ...s), '88.8 KB/s');

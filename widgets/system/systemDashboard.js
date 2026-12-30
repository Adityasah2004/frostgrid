import Clutter from 'gi://Clutter';
import { createCard } from '../cards/kit.js';
import { formatBytesPerSecond } from '../cards/gauges.js';
import { drawSparkline, SPARK_SAMPLE_CAPACITY } from '../../shell/widgetUIUtils.js';
import { cpuRamEngine, networkEngine } from '../../utils/systemMonitorEngine.js';
import { parseCssColor } from '../../utils/widgetUtils.js';

const { CENTER } = Clutter.ActorAlign;

/** Processor, memory and network: beside each other in a wide card, under each other otherwise, as many as fit. */
export function createSystemDashboardNode(config, w, h, x, y) {
    const samples = { cpu: [], ram: [], down: [], up: [] };
    let shown = [];
    const percent = v => `${Math.round(v * 100)}%`;
    const last = key => samples[key].at(-1) ?? 0;
    const sync = keys => shown.filter(s => keys.includes(s.key)).forEach(s => {
        if (s.label) s.label.text = s.words(last(s.key));
        s.trace?.queue_repaint();
    });
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        shown = [];
        const trace = (key, color, peak) => {
            const c = parseCssColor(color);
            const area = ui.draw((cr, a, b) => drawSparkline(cr, a, b, samples[key], peak(samples[key]), c.r, c.g, c.b, 0.9), { x_expand: true, y_expand: true });
            shown.push({ key, trace: area });
            return area;
        };
        const value = (key, words, props) => {
            const label = ui.text(words(last(key)), { weight: 600, digits: true, ...props });
            shown.push({ key, label, words });
            return label;
        };
        const panel = (children, props = {}) => {
            const p = ui.column(children, { gap: 4, x_expand: true, y_expand: true, ...props });
            p.style += ` padding: ${Math.round(9 * ui.u)}px ${Math.round(11 * ui.u)}px; border-radius: ${Math.round(12 * ui.u)}px; background-color: ${ui.ink(0.06)};`;
            return p;
        };
        const wide = width / height > 1.7 && width > 330 * ui.u;
        const count = wide ? 3 : Math.max(1, Math.min(3, Math.floor((height + 8) / 58)));
        const each = wide ? height : (height - (count - 1) * 8) / count;
        const charts = each > 74 * ui.u;
        const load = (name, key, color) => panel([
            ui.row([ui.text(name, { size: 12, weight: 500, alpha: 0.65, x_expand: true }), value(key, percent, { size: 15 })], { x_expand: true, ...(charts ? {} : { y_expand: true }) }),
            ...(charts ? [trace(key, color, () => 1)] : []),
        ]);
        const flow = (name, key, color) => ui.column([
            ui.text(name, { size: 11, weight: 500, alpha: 0.65 }), value(key, formatBytesPerSecond, { size: 14 }), ...(each > 100 * ui.u ? [trace(key, color, s => Math.max(1024, ...s))] : []),
        ], { gap: 1, x_expand: true, y_expand: true, ...(each > 100 * ui.u ? {} : { y_align: CENTER }) });
        const net = () => {
            const both = ui.row([flow('Down', 'down', ui.accent), flow('Up', 'up', ui.ink(1))], { gap: 10, x_expand: true, y_expand: true });
            both.layout_manager.homogeneous = true;
            return panel([both]);
        };
        const cpu = () => load(width < 110 * ui.u ? 'CPU' : 'Processor', 'cpu', ui.accent);
        const panels = [cpu, () => load('Memory', 'ram', ui.ink(1)), net];
        // Two places: the network says more than memory does.
        const picked = (count === 3 ? panels : count === 2 ? [cpu, net] : [cpu]).map(make => make());
        const box = wide ? ui.row(picked, { gap: 8, x_expand: true, y_expand: true }) : ui.column(picked, { gap: 8, x_expand: true, y_expand: true });
        box.layout_manager.homogeneous = true;
        ui.body.add_child(box);
    }, { padding: 10 });
    const take = pairs => {
        if (ui.gone()) return;
        for (const [key, v] of pairs) {
            samples[key].push(v);
            if (samples[key].length > SPARK_SAMPLE_CAPACITY) samples[key].shift();
        }
        sync(pairs.map(([key]) => key));
    };
    ui.refresh();
    ui.cleanup(cpuRamEngine.subscribe(d => take([['cpu', d.cpuProgress], ['ram', d.ramProgress]])));
    ui.cleanup(networkEngine.subscribe(d => take([['down', d.downloadSpeed], ['up', d.uploadSpeed]])));
    ui.cleanup(() => { shown = []; });
    return ui.node;
}

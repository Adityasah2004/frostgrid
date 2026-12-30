import St from 'gi://St';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';
import { createCard, pill } from './kit.js';
import { parseCssColor } from '../../utils/widgetUtils.js';

/** A thick slider with its icon inside, as in a phone's control centre. */
function slider(ui, icon, height, fill, get, set) {
    const bar = new St.Widget({ layout_manager: new Clutter.BinLayout(), x_expand: true, height, reactive: true, y_align: Clutter.ActorAlign.CENTER });
    const { r, g, b } = parseCssColor(fill);
    const ink = parseCssColor(ui.ink(1));
    const area = ui.draw((cr, w, h) => {
        pill(cr, 0, 0, w, h);
        cr.setSourceRGBA(ink.r, ink.g, ink.b, 0.12);
        cr.fillPreserve();
        cr.clip();
        const v = Math.max(0, Math.min(1, get()));
        cr.rectangle(0, 0, v <= 0 ? 0 : h * 0.5 + v * (w - h * 0.5), h);
        cr.setSourceRGBA(r, g, b, 1);
        cr.fill();
    }, { x_expand: true, y_expand: true });
    bar.add_child(area);
    icon.x_expand = true;
    icon.translation_x = Math.round(height * 0.3);
    icon.x_align = Clutter.ActorAlign.START;
    bar.add_child(icon);
    const to = event => {
        const [x] = event.get_coords();
        const [left] = bar.get_transformed_position();
        set(Math.max(0, Math.min(1, (x - left - height * 0.5) / (bar.width - height * 0.5))));
        bar.sync();
    };
    const tone = () => { icon.style = `color: ${get() > 0.08 ? 'rgba(16,16,20,0.85)' : ui.ink(0.8)};`; };
    let grab = null;
    bar.sync = () => { tone(); area.queue_repaint(); };
    bar.connect('button-press-event', (_a, e) => {
        if (e.get_button() !== 1 || grab) return Clutter.EVENT_PROPAGATE;
        grab = global.stage.grab(bar);
        to(e);
        return Clutter.EVENT_STOP;
    });
    bar.connect('motion-event', (_a, e) => { if (!grab) return Clutter.EVENT_PROPAGATE; to(e); return Clutter.EVENT_STOP; });
    const drop = () => { grab?.dismiss(); grab = null; };
    bar.connect('button-release-event', () => { drop(); return Clutter.EVENT_STOP; });
    bar.connect('destroy', drop);
    bar.connect('scroll-event', (_a, e) => {
        const step = { [Clutter.ScrollDirection.UP]: 0.05, [Clutter.ScrollDirection.DOWN]: -0.05 }[e.get_scroll_direction()];
        if (step) { set(Math.max(0, Math.min(1, get() + step))); bar.sync(); }
        return Clutter.EVENT_STOP;
    });
    tone();
    return bar;
}

export function createControlsNode(config, w, h, x, y) {
    const mixer = Volume.getMixerControl();
    const max = mixer.get_vol_max_norm();
    const level = s => !s || s.is_muted ? 0 : Math.min(1, s.volume / max);
    const setLevel = (s, v) => {
        if (!s) return;
        s.volume = Math.round(v * max);
        if (s.is_muted !== (v === 0)) s.change_is_muted(v === 0);
        s.push_volume();
    };
    const scale = () => Main.brightnessManager?.globalScale ?? null;
    let bars = [], watched = [], again = 0;

    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const count = scale() ? 2 : 1;
        const beside = count === 2 && width / height > 4; // both in one line
        const thick = Math.round(Math.min(beside ? 48 : 40 * ui.u, (height - 8) / (beside ? 1 : 2)));
        const icon = name => ui.icon(name, { size: 15 });
        const speaker = () => slider(ui, icon('audio-volume-high-symbolic'), thick, '#ffffff', () => level(mixer.get_default_sink()), v => setLevel(mixer.get_default_sink(), v));
        bars = [speaker()];
        if (scale()) bars.push(slider(ui, icon('display-brightness-symbolic'), thick, '#ffd60a', () => scale()?.value ?? 0, v => { if (scale()) scale().value = v; }));
        const rows = beside ? [ui.row([...bars], { gap: 12, x_expand: true })] : [...bars];
        // Room to spare goes to the apps that are playing something.
        let room = height - rows.length * (thick + 8);
        const apps = (mixer.get_sink_inputs() ?? []).filter(s => !s.is_event_stream);
        if (room > 60 * ui.u) {
            rows.push(ui.text('Apps', { size: 12, weight: 600, alpha: 0.6 }));
            room -= 26 * ui.u;
            if (apps.length === 0) rows.push(ui.text('Nothing is making sound', { size: 12, alpha: 0.5, wrap: true }));
            for (const s of apps) {
                if (room < 30 * ui.u) break;
                room -= 34 * ui.u;
                const bar = slider(ui, ui.icon(s.get_gicon() ?? 'audio-x-generic-symbolic', { size: 13 }), Math.round(24 * ui.u), ui.accent, () => level(s), v => setLevel(s, v));
                bars.push(bar);
                rows.push(ui.row([...(width > 150 * ui.u ? [ui.text(s.get_name() || 'App', { size: 12, width: Math.round(width * 0.3) })] : []), bar], { x_expand: true }));
            }
        }
        ui.body.add_child(ui.column(rows, { gap: 8 / ui.u, x_expand: true, y_expand: true, y_align: Clutter.ActorAlign.CENTER }));
    });

    const sync = () => bars.forEach(b => b.sync());
    const rewatch = () => {
        watched.forEach(([o, id]) => o.disconnect(id));
        watched = [mixer.get_default_sink(), ...(mixer.get_sink_inputs() ?? [])].filter(Boolean)
            .flatMap(s => ['notify::volume', 'notify::is-muted'].map(sig => [s, s.connect(sig, sync)]));
        const light = scale();
        if (light) watched.push([light, light.connect('notify::value', sync)]);
    };
    // Streams come and go in bursts.
    const rebuild = () => {
        if (again) return;
        again = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => { again = 0; rewatch(); ui.refresh(); return GLib.SOURCE_REMOVE; });
    };
    const ids = ['default-sink-changed', 'stream-added', 'stream-removed', 'state-changed'].map(s => [mixer, mixer.connect(s, rebuild)]);
    if (Main.brightnessManager) ids.push([Main.brightnessManager, Main.brightnessManager.connect('changed', rebuild)]);
    ui.cleanup(() => {
        if (again) GLib.Source.remove(again);
        [...ids, ...watched].forEach(([o, id]) => o.disconnect(id));
        bars = watched = [];
    });
    rewatch();
    ui.refresh();
    return ui.node;
}

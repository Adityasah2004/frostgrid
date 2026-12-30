// Lyrics lookup and matching adapted from Grid Desktop (github.com/pelach/grid-desktop, GPL-3.0).
import St from 'gi://St';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import { createCard } from './kit.js';
import { beginMusicPolling } from '../music/index.js';
import { fetchMusicDataForConfig } from '../music/playbackState.js';
import { extractTrackMetadata, unpackVariantValue } from '../music/mpris.js';
import { loadJsonFromFileAsync, saveJsonToFile } from '../../utils/widgetUtils.js';

const CACHE = GLib.build_filenamev([GLib.get_user_cache_dir(), 'gridgets', 'lyrics']);

function parseSynced(text) {
    const lines = [];
    for (const line of (text ?? '').split('\n')) {
        const words = line.replace(/\[[^\]]*\]/g, '').trim();
        for (const [, min, sec] of line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)) lines.push({ at: min * 60 + +sec, words: words || '♪' });
    }
    return lines.sort((a, b) => a.at - b.at);
}

export function createLyricsNode(config, w, h, x, y) {
    const session = new Soup.Session({ user_agent: 'gridgets', timeout: 15 });
    const cancellable = new Gio.Cancellable();
    let track = null, lines = [], synced = false, message = 'Nothing playing', playing = false;
    let base = 0, since = 0, active = -1, labels = [], column = null, view = 0;

    const position = () => base + (playing ? (GLib.get_monotonic_time() - since) / 1e6 : 0);
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        labels = [];
        column = null;
        active = -1;
        view = height;
        if (lines.length === 0) {
            ui.body.add_child(ui.column([
                ui.icon('audio-x-generic-symbolic', { size: 22, alpha: 0.5, x_align: Clutter.ActorAlign.CENTER }),
                ui.text(message, { size: 14, weight: 600, alpha: 0.7, x_align: Clutter.ActorAlign.CENTER }),
                ...(track ? [ui.text(track.title, { size: 12, alpha: 0.5, x_align: Clutter.ActorAlign.CENTER })] : []),
            ], { gap: 6, x_expand: true, y_expand: true, y_align: Clutter.ActorAlign.CENTER }));
            return;
        }
        labels = lines.map(l => ui.text(l.words, { size: 16, weight: 600, wrap: true, x_expand: true, opacity: synced ? 80 : 210 }));
        labels.forEach(l => { l.clutter_text.ellipsize = Pango.EllipsizeMode.NONE; });
        column = ui.column(labels, { gap: 8, width });
        const clip = new St.ScrollView({ x_expand: true, y_expand: true, style_class: 'vfade', hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.EXTERNAL, child: column });
        ui.body.add_child(clip);
        column.adjust = clip.vadjustment;
        follow();
    });

    function follow() {
        if (!synced || !column || !ui.node.mapped) return;
        const now = position() + 0.15;
        let i = -1;
        while (i + 1 < lines.length && lines[i + 1].at <= now) i++;
        if (i === active) return;
        const box = labels[Math.max(i, 0)].get_allocation_box();
        if (box.y2 <= 0 && i > 0) return; // not laid out yet; the next tick gets it
        labels.forEach((l, k) => l.ease({ opacity: k === i ? 255 : Math.max(50, 130 - Math.abs(k - i) * 25), duration: 250, mode: Clutter.AnimationMode.EASE_OUT_QUAD }));
        active = i;
        column.adjust.ease(Math.max(0, (box.y1 + box.y2) / 2 - view / 2), { duration: 420, mode: Clutter.AnimationMode.EASE_OUT_CUBIC });
    }

    function show(found, wanted) {
        if (ui.gone() || track?.key !== wanted) return;
        const timed = parseSynced(found?.synced);
        synced = timed.length > 0;
        lines = synced ? timed : (found?.plain ?? '').split('\n').map(s => s.trim()).filter(Boolean).map(words => ({ at: 0, words }));
        message = 'No lyrics for this one';
        ui.refresh();
    }

    function load({ key, title, artist, album, length }) {
        const file = GLib.build_filenamev([CACHE, `${GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, key, -1)}.json`]);
        loadJsonFromFileAsync(file, saved => {
            if (saved || ui.gone()) return void show(saved, key);
            const q = Object.entries({ artist_name: artist, track_name: title, album_name: album, duration: length > 0 ? Math.round(length) : '' })
                .filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
            const request = Soup.Message.new('GET', `https://lrclib.net/api/get?${q}`);
            session.send_and_read_async(request, GLib.PRIORITY_DEFAULT, cancellable, (s, res) => {
                try {
                    const text = new TextDecoder().decode(s.send_and_read_finish(res).get_data());
                    if (request.status_code !== 200) return void show(null, key);
                    const json = JSON.parse(text);
                    const found = { synced: json.syncedLyrics, plain: json.plainLyrics };
                    saveJsonToFile(file, found);
                    show(found, key);
                } catch {
                    if (!cancellable.is_cancelled()) show(null, key);
                }
            });
        });
    }

    const onMusic = ({ properties }) => {
        if (ui.gone()) return;
        const status = properties && unpackVariantValue(properties.PlaybackStatus);
        const meta = properties && status !== 'Stopped' ? extractTrackMetadata(properties) : null;
        if (!meta?.title || meta.title === 'Unknown Title') {
            playing = false;
            if (track || message !== 'Nothing playing') {
                track = null;
                lines = [];
                message = 'Nothing playing';
                ui.refresh();
            }
            return;
        }
        const at = Number(unpackVariantValue(properties.Position) ?? 0) / 1e6;
        const drift = Math.abs(at - position());
        if (drift > 1.5 || (status === 'Playing') !== playing) {
            base = at;
            since = GLib.get_monotonic_time();
        }
        playing = status === 'Playing';
        const key = `${meta.artist}|${meta.title}`.toLowerCase();
        if (track?.key === key) return;
        track = { key, title: meta.title, artist: meta.artist, album: meta.album, length: meta.lengthMicro / 1e6 };
        base = at;
        since = GLib.get_monotonic_time();
        lines = [];
        message = 'Finding lyrics…';
        ui.refresh();
        load(track);
    };
    const poll = () => fetchMusicDataForConfig(config, onMusic);
    const release = beginMusicPolling(config, poll);
    const timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => { follow(); return GLib.SOURCE_CONTINUE; });
    ui.cleanup(() => { release(); GLib.Source.remove(timer); cancellable.cancel(); session.abort(); });
    ui.refresh();
    poll();
    return ui.node;
}

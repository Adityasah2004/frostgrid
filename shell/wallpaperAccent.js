import Gio from 'gi://Gio';
import { extractDominantColor } from '../widgets/music/artwork.js';
import { isDarkBackgroundColor, parseCssColor, readGlobalSettings } from '../utils/widgetUtils.js';

/** The same hue, made strong and light (or dark) enough to read on a card. */
function readable(color, onDark) {
    const { r, g, b } = parseCssColor(color);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (d < 0.04) return onDark ? '#d0d0d6' : '#55555c'; // a grey wallpaper has no hue to take
    const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
    const l = (max + min) / 2;
    const s = Math.max(0.55, Math.min(0.85, d / (1 - Math.abs(2 * l - 1))));
    const light = onDark ? 0.7 : 0.42;
    const a = s * Math.min(light, 1 - light);
    const channel = n => { const k = (n + h / 30) % 12; return Math.round((light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0'); };
    return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** Keeps `wallpaper-accent` in step with the wallpaper while the setting is on. */
export class WallpaperAccent {
    constructor(settings, interfaceSettings) {
        this._settings = settings;
        this._interface = interfaceSettings;
        this._background = new Gio.Settings({ schema_id: 'org.gnome.desktop.background' });
        const update = () => { this._update().catch(e => console.error('Gridgets: no colour from the wallpaper:', e)); };
        this._ids = [
            [this._background, this._background.connect('changed', (_s, key) => { if (key.startsWith('picture-uri')) update(); })],
            [interfaceSettings, interfaceSettings.connect('changed::color-scheme', update)],
            ...['wallpaper-colors', 'global-background-color', 'follow-system-theme'].map(k => [settings, settings.connect(`changed::${k}`, update)]),
        ];
        update();
    }

    destroy() {
        this._ids.forEach(([o, id]) => o.disconnect(id));
        this._ids = null;
    }

    async _update() {
        if (!this._settings.get_boolean('wallpaper-colors')) return;
        const dark = this._interface.get_string('color-scheme') === 'prefer-dark';
        const uri = this._background.get_string(dark ? 'picture-uri-dark' : 'picture-uri') || this._background.get_string('picture-uri');
        const path = uri ? Gio.File.new_for_uri(uri).get_path() : null;
        this._wanted = path;
        const color = path ? await extractDominantColor(path, true) : null;
        if (!this._ids || this._wanted !== path) return;
        const onDark = isDarkBackgroundColor(readGlobalSettings(this._settings, this._interface).globalBgColor);
        const accent = color ? readable(color, onDark) : '';
        if (accent !== this._settings.get_string('wallpaper-accent')) this._settings.set_string('wallpaper-accent', accent);
    }
}

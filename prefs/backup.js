import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import { CARD_DATA_FOLDERS } from '../utils/widgetUtils.js';
import { currentLayouts } from '../utils/layouts.js';

const FORMAT = 'gridgets-backup';
// Not taken along: what only means something on this computer right now.
const LEFT_OUT = ['open-edit-widget-id', 'wallpaper-accent', 'layout-switched-at', 'restored-at', 'global-monitor'];
const SAFE_ID = /^[\w-]{1,80}$/;
const SAFE_FILE = /^[a-z]+-[\w-]{1,80}\.json$/;
const MAX_CELLS = 200;

const folderOf = name => GLib.build_filenamev([GLib.get_user_data_dir(), 'gridgets', name]);
const readText = path => new TextDecoder().decode(GLib.file_get_contents(path)[1]);

function* cardFiles() {
    for (const folder of CARD_DATA_FOLDERS) {
        const dir = Gio.File.new_for_path(folderOf(folder));
        if (!dir.query_exists(null)) continue;
        for (const info of dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null))
            if (SAFE_FILE.test(info.get_name())) yield [folder, info.get_name()];
    }
}

/** Everything needed to have the same desktop again: cards, layouts, settings, and what was written in the cards. */
export function makeBackup(settings) {
    const keys = settings.settings_schema.list_keys().filter(k => !LEFT_OUT.includes(k));
    const values = Object.fromEntries(keys.map(k => [k, settings.get_value(k).print(true)]));
    values.layouts = new GLib.Variant('s', JSON.stringify(currentLayouts(settings))).print(true);
    const cards = {};
    for (const [folder, name] of cardFiles()) {
        try { cards[`${folder}/${name}`] = JSON.parse(readText(GLib.build_filenamev([folderOf(folder), name]))); } catch { /* unreadable card data is left out */ }
    }
    return JSON.stringify({ format: FORMAT, version: 1, settings: values, cards }, null, 2);
}

function checkCards(widgets) {
    if (!Array.isArray(widgets)) throw new Error('the list of cards is damaged');
    for (const w of widgets) {
        const sized = w && ['x', 'y', 'width', 'height'].every(k => Number.isInteger(w[k]) && w[k] >= 0 && w[k] <= MAX_CELLS);
        if (!sized || typeof w.type !== 'string' || typeof w.id !== 'string' || !SAFE_ID.test(w.id)) throw new Error('a card in it is damaged');
    }
}

/** Checks all of a backup before anything is changed, so a bad file changes nothing. */
export function readBackup(settings, text) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('it is not a Gridgets backup'); }
    if (data?.format !== FORMAT || data.version !== 1 || typeof data.settings !== 'object') throw new Error('it is not a Gridgets backup');
    const schema = settings.settings_schema;
    const values = new Map();
    for (const [key, printed] of Object.entries(data.settings)) {
        if (LEFT_OUT.includes(key) || !schema.has_key(key)) continue;
        let value;
        try { value = GLib.Variant.parse(schema.get_key(key).get_value_type(), printed, null, null); } catch { throw new Error(`the setting “${key}” is damaged`); }
        values.set(key, value);
    }
    if (!values.has('widgets')) throw new Error('there are no cards in it');
    let layouts;
    try {
        checkCards(JSON.parse(values.get('widgets').unpack()));
        layouts = JSON.parse(values.get('layouts')?.unpack() ?? '[]');
    } catch (e) { throw e instanceof SyntaxError ? new Error('the list of cards is damaged') : e; }
    if (!Array.isArray(layouts)) throw new Error('its layouts are damaged');
    for (const l of layouts) {
        if (typeof l?.id !== 'string' || typeof l.name !== 'string') throw new Error('its layouts are damaged');
        checkCards(l.widgets);
    }
    const cards = Object.entries(data.cards ?? {}).filter(([path]) => {
        const [folder, name, ...more] = path.split('/');
        return more.length === 0 && CARD_DATA_FOLDERS.includes(folder) && SAFE_FILE.test(name ?? '');
    });
    return { values, cards };
}

/** Applies a checked backup, after putting a copy of the present state in the data folder. Returns that copy's path. */
export function applyBackup(settings, { values, cards }) {
    const dir = folderOf('backups');
    GLib.mkdir_with_parents(dir, 0o700);
    const safety = GLib.build_filenamev([dir, `before-import-${GLib.DateTime.new_now_local().format('%Y-%m-%d-%H%M%S')}.json`]);
    GLib.file_set_contents(safety, makeBackup(settings));
    for (const [path, content] of cards) {
        const [folder, name] = path.split('/');
        GLib.mkdir_with_parents(folderOf(folder), 0o700);
        GLib.file_set_contents(GLib.build_filenamev([folderOf(folder), name]), JSON.stringify(content, null, 2));
    }
    // Cards go last: they are made again when the list changes, and read their files and settings then.
    const last = ['layouts', 'active-layout', 'widgets'];
    settings.set_int64('layout-switched-at', Math.floor(Date.now() / 1000));
    for (const key of [...[...values.keys()].filter(k => !last.includes(k)), ...last])
        if (values.has(key)) settings.set_value(key, values.get(key));
    settings.set_int64('restored-at', GLib.get_real_time());
    return safety;
}

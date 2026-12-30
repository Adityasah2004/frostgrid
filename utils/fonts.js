import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const FOLDER = Gio.File.new_for_uri(import.meta.url).get_parent().get_parent().resolve_relative_path('assets/fonts');
const FILES = ['FrostgridDisplay.ttf', 'Quicksand.ttf'];
const ready = new WeakSet();

/** Makes the fonts in assets/fonts usable by an actor. Nothing has to be installed. */
export function loadFonts(node) {
    const map = node.get_pango_context().get_font_map();
    if (!map || ready.has(map)) return;
    ready.add(map);
    for (const name of FILES) {
        const file = FOLDER.get_child(name);
        try {
            if (map.add_font_file) map.add_font_file(file.get_path());
            else install(file, name);
        } catch (e) {
            console.warn(`Frostgrid: could not load ${name}: ${e.message}`);
        }
    }
}

// Pango before 1.56 cannot read a font from a file, so it goes in the user's font folder.
function install(file, name) {
    const folder = Gio.File.new_for_path(GLib.build_filenamev([GLib.get_user_data_dir(), 'fonts', 'frostgrid']));
    const target = folder.get_child(name);
    if (target.query_exists(null)) return;
    if (!folder.query_exists(null)) folder.make_directory_with_parents(null);
    file.copy(target, Gio.FileCopyFlags.NONE, null, null);
}

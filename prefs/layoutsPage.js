import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import { activeLayoutId, createLayout, deleteLayout, getLayouts, parseTime, switchLayout, updateLayout } from '../utils/layouts.js';
import { applyBackup, makeBackup, readBackup } from './backup.js';

const two = n => String(n).padStart(2, '0');

function layoutRow(settings, layout, active, only) {
    const row = new Adw.ExpanderRow({ title: GLib.markup_escape_text(layout.name, -1), subtitle: [active ? 'On the desktop now' : '', layout.from ? `Starts at ${layout.from}` : ''].filter(Boolean).join(' · ') });
    if (!active) {
        const use = new Gtk.Button({ label: 'Use', valign: Gtk.Align.CENTER });
        use.connect('clicked', () => switchLayout(settings, layout.id));
        row.add_suffix(use);
    }
    const name = new Adw.EntryRow({ title: 'Name', text: layout.name, show_apply_button: true });
    name.connect('apply', () => { if (name.text.trim()) updateLayout(settings, layout.id, { name: name.text.trim() }); });
    row.add_row(name);

    const timed = new Adw.SwitchRow({ title: 'Start by Itself', subtitle: 'Every day at a set time. You can still switch by hand.', active: Boolean(layout.from) });
    timed.connect('notify::active', () => updateLayout(settings, layout.id, { from: timed.active ? '09:00' : '' }));
    row.add_row(timed);
    if (layout.from) {
        const time = new Adw.EntryRow({ title: 'Starts at (24-hour, like 18:30)', text: layout.from, show_apply_button: true });
        time.connect('apply', () => {
            const minutes = parseTime(time.text);
            if (minutes === null) time.add_css_class('error');
            else updateLayout(settings, layout.id, { from: `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}` });
        });
        time.connect('changed', () => time.remove_css_class('error'));
        row.add_row(time);
    }
    if (!active || only) {
        const remove = new Adw.ButtonRow({ title: only ? 'Stop Using Layouts' : 'Delete Layout', height_request: 46, css_classes: only ? [] : ['destructive-action'] });
        remove.connect('activated', () => {
            if (only) { deleteLayout(settings, layout.id); return; }
            const dialog = new Adw.AlertDialog({ heading: `Delete “${layout.name}”?`, body: 'Its arrangement of cards is removed for good.' });
            dialog.add_response('cancel', 'Cancel');
            dialog.add_response('delete', 'Delete');
            dialog.set_response_appearance('delete', Adw.ResponseAppearance.DESTRUCTIVE);
            dialog.connect('response', (_d, answer) => { if (answer === 'delete') deleteLayout(settings, layout.id); });
            dialog.present(row);
        });
        row.add_row(remove);
    }
    return row;
}

const finish = (begin, end) => new Promise((resolve, reject) => begin((o, res) => { try { resolve(end(o, res)); } catch (e) { reject(e); } }));

async function runFile(window, work) {
    try {
        await work();
    } catch (e) {
        if (e.matches?.(Gtk.DialogError, Gtk.DialogError.DISMISSED) || e.matches?.(Gtk.DialogError, Gtk.DialogError.CANCELLED)) return;
        window.add_toast(new Adw.Toast({ title: GLib.markup_escape_text(`Could not do that: ${e.message}`, -1), timeout: 6 }));
    }
}

export function buildLayoutsPage(window, settings) {
    const page = new Adw.PreferencesPage({ title: 'Layouts', icon_name: 'view-grid-symbolic' });
    const list = new Adw.PreferencesGroup({ title: 'Layouts', description: 'Different sets of cards to switch between. Changes on the desktop stay in the layout that is showing.' });
    const add = new Adw.EntryRow({ title: 'New layout from the cards on screen', show_apply_button: true });
    add.connect('apply', () => {
        const name = add.text.trim();
        if (!name) return;
        add.text = '';
        createLayout(settings, name.slice(0, 40));
    });
    list.add(add);
    page.add(list);

    let rows = [], idle = 0;
    const fill = () => {
        const open = rows.filter(r => r.expanded).map(r => r.layoutId);
        rows.forEach(r => list.remove(r));
        const layouts = getLayouts(settings);
        rows = layouts.map(l => {
            const row = layoutRow(settings, l, l.id === activeLayoutId(settings), layouts.length === 1);
            row.layoutId = l.id;
            row.expanded = open.includes(l.id);
            list.add(row);
            return row;
        });
    };
    const later = () => { if (!idle) idle = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => { idle = 0; fill(); return GLib.SOURCE_REMOVE; }); };
    const ids = ['layouts', 'active-layout'].map(k => settings.connect(`changed::${k}`, later));
    page.connect('unrealize', () => {
        ids.splice(0).forEach(id => settings.disconnect(id));
        if (idle) GLib.Source.remove(idle);
        idle = 0;
    });
    fill();

    const backup = new Adw.PreferencesGroup({ title: 'Backup', description: 'One file with your cards, layouts, colors, and what you wrote in notes, habits and countdowns.' });
    const row = (title, subtitle, label, onClick) => {
        const r = new Adw.ActionRow({ title, subtitle });
        const b = new Gtk.Button({ label, valign: Gtk.Align.CENTER });
        b.connect('clicked', onClick);
        r.add_suffix(b);
        r.activatable_widget = b;
        backup.add(r);
    };
    row('Save a Backup', 'Notes are stored as plain text, so keep the file private.', 'Save…', () => runFile(window, async () => {
        const dialog = new Gtk.FileDialog({ title: 'Save Backup', initial_name: `gridgets-${GLib.DateTime.new_now_local().format('%Y-%m-%d')}.json` });
        const file = await finish(cb => dialog.save(window, null, cb), (d, res) => d.save_finish(res));
        file.replace_contents(new TextEncoder().encode(makeBackup(settings)), null, false, Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        window.add_toast(new Adw.Toast({ title: 'Backup saved' }));
    }));
    row('Restore a Backup', 'Replaces what you have now. A copy of that is kept first.', 'Restore…', () => runFile(window, async () => {
        const dialog = new Gtk.FileDialog({ title: 'Restore Backup' });
        const file = await finish(cb => dialog.open(window, null, cb), (d, res) => d.open_finish(res));
        const safety = applyBackup(settings, readBackup(settings, new TextDecoder().decode(file.load_contents(null)[1])));
        window.add_toast(new Adw.Toast({ title: GLib.markup_escape_text(`Restored. The old setup is in ${safety.replace(GLib.get_home_dir(), '~')}`, -1), timeout: 8 }));
    }));
    page.add(backup);
    return page;
}

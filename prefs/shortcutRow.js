import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gtk from 'gi://Gtk';

/** A row showing a shortcut; press it, then the new keys. Backspace turns the shortcut off. */
export function createShortcutRow(title, subtitle, settings, key) {
    const row = new Adw.ActionRow({ title, subtitle });
    const label = new Gtk.Label({ valign: Gtk.Align.CENTER });
    const button = new Gtk.Button({ child: label, valign: Gtk.Align.CENTER });
    row.add_suffix(button);
    row.activatable_widget = button;
    let listening = false;
    const show = () => {
        const [ok, value, mods] = Gtk.accelerator_parse(settings.get_strv(key)[0] ?? '');
        label.label = listening ? 'Press keys…' : ok && value ? Gtk.accelerator_get_label(value, mods) : 'Off';
    };
    const stop = () => {
        if (!listening) return;
        listening = false;
        button.get_root()?.get_surface()?.restore_system_shortcuts();
        show();
    };
    button.connect('clicked', () => {
        listening = true;
        // Lets keys the desktop already uses reach this window.
        button.get_root()?.get_surface()?.inhibit_system_shortcuts(null);
        show();
    });
    const keys = new Gtk.EventControllerKey({ propagation_phase: Gtk.PropagationPhase.CAPTURE });
    keys.connect('key-pressed', (_c, value, _code, state) => {
        if (!listening) return Gdk.EVENT_PROPAGATE;
        const mods = state & Gtk.accelerator_get_default_mod_mask();
        if (value === Gdk.KEY_Escape && !mods) stop();
        else if (value === Gdk.KEY_BackSpace && !mods) { settings.set_strv(key, []); stop(); }
        else {
            const plain = Gdk.keyval_to_lower(value);
            const alone = plain >= Gdk.KEY_F1 && plain <= Gdk.KEY_F35;
            const strong = mods & ~Gdk.ModifierType.SHIFT_MASK;
            if (Gtk.accelerator_valid(plain, mods) && (strong || alone)) { settings.set_strv(key, [Gtk.accelerator_name(plain, mods)]); stop(); }
        }
        return Gdk.EVENT_STOP;
    });
    button.add_controller(keys);
    const focus = new Gtk.EventControllerFocus();
    focus.connect('leave', stop);
    button.add_controller(focus);
    const id = settings.connect(`changed::${key}`, show);
    row.connect('destroy', () => settings.disconnect(id));
    show();
    return row;
}

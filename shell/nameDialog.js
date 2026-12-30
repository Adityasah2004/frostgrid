import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Dialog from 'resource:///org/gnome/shell/ui/dialog.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

export function askName(title, description, onName) {
    const dialog = new ModalDialog.ModalDialog();
    const entry = new St.Entry({ hint_text: 'Work, Chill, Gaming…', can_focus: true, x_expand: true, style: 'min-width: 280px;' });
    const save = () => {
        const name = entry.text.trim().slice(0, 40);
        if (!name) return;
        dialog.close();
        onName(name);
    };
    dialog.contentLayout.add_child(new Dialog.MessageDialogContent({ title, description }));
    dialog.contentLayout.add_child(entry);
    dialog.setButtons([
        { label: 'Cancel', action: () => dialog.close(), key: Clutter.KEY_Escape },
        { label: 'Save', action: save },
    ]);
    entry.clutter_text.connect('activate', save);
    dialog.setInitialKeyFocus(entry.clutter_text);
    dialog.open();
}

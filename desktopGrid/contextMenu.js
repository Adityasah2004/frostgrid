import St from 'gi://St';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import { addStyleMenu } from './styleMenu.js';
import { askName } from '../shell/nameDialog.js';
import { history } from '../utils/history.js';
import { activeLayoutId, createLayout, getLayouts, switchLayout } from '../utils/layouts.js';
import { FITS, fitOf } from '../utils/imageFit.js';
import { TURNS } from '../utils/stacks.js';
import { supportsSizePresets, SIZE_PRESET_TIERS } from '../utils/widgetUtils.js';

export function createPopupMenuAt(grid, event) {
    if (grid._contextMenuCloseIdleId) {
        GLib.Source.remove(grid._contextMenuCloseIdleId);
        grid._contextMenuCloseIdleId = null;
    }
    if (grid.contextMenu) {
        removeContextMenu(grid);
    }

    const [stageX, stageY] = event.get_coords();
    const dummyActor = new St.Widget({ x: stageX, y: stageY, width: 1, height: 1 });
    Main.uiGroup.add_child(dummyActor);
    grid._contextMenuDummyActor = dummyActor;

    grid.contextMenu = new PopupMenu.PopupMenu(dummyActor, 0.0, St.Side.TOP);
    const openedMenu = grid.contextMenu;
    openedMenu.connect('open-state-changed', (_menu, isOpen) => {
        if (isOpen || grid.contextMenu !== openedMenu)
            return;
        const closedMenu = openedMenu;
        grid._contextMenuCloseIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            grid._contextMenuCloseIdleId = null;
            if (grid.contextMenu === closedMenu)
                removeContextMenu(grid);
            return GLib.SOURCE_REMOVE;
        });
    });

    if (!grid._menuManager) {
        grid._menuManager = new PopupMenu.PopupMenuManager(grid);
    }
    grid._menuManager.addMenu(grid.contextMenu);

    return grid.contextMenu;
}

export function removeContextMenu(grid) {
    if (grid.contextMenu) {
        const menu = grid.contextMenu;
        grid.contextMenu = null;
        if (grid._menuManager) {
            grid._menuManager.removeMenu(menu);
        }
        menu.destroy();
    }
    if (grid._contextMenuDummyActor) {
        const parent = grid._contextMenuDummyActor.get_parent();
        if (parent) parent.remove_child(grid._contextMenuDummyActor);
        grid._contextMenuDummyActor = null;
    }
}

export function openPreferences(grid, targetWidgetId = null) {
    if (targetWidgetId) {
        grid.settings.set_string('open-edit-widget-id', targetWidgetId);
    }
    const extension = Extension.lookupByUUID(grid.metadata.uuid);
    if (!extension) return;
    extension.openPreferences();
}

/** Opens a GNOME Settings panel through GIO's app launcher instead of a raw fork/exec. */
export function launchSettingsPanel(panelName = null) {
    const args = panelName ? ['gnome-control-center', panelName] : ['gnome-control-center'];
    try {
        const appInfo = Gio.AppInfo.create_from_commandline(
            args, 'GNOME Settings', Gio.AppInfoCreateFlags.SUPPORT_STARTUP_NOTIFICATION);
        appInfo.launch([], null);
    } catch (e) {
        console.error('Failed to launch GNOME Settings:', e);
    }
}

function addSwitch(menu, grid, label, key) {
    const item = new PopupMenu.PopupSwitchMenuItem(label, grid.settings.get_boolean(key));
    item.connect('toggled', (_item, on) => grid.settings.set_boolean(key, on));
    menu.addMenuItem(item);
}

/** A submenu of which one row is ticked. */
function addChoice(menu, label, choices, current, onPick) {
    const item = new PopupMenu.PopupSubMenuMenuItem(label);
    for (const [value, name] of choices) {
        item.menu.addAction(name, () => onPick(value)).setOrnament(value === current ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
    }
    menu.addMenuItem(item);
}

function addHistory(menu) {
    if (history.canUndo) menu.addAction('Undo', () => history.undo());
    if (history.canRedo) menu.addAction('Redo', () => history.redo());
}

function addLayoutsMenu(menu, grid) {
    const { settings } = grid;
    const item = new PopupMenu.PopupSubMenuMenuItem('Layouts');
    const active = activeLayoutId(settings);
    for (const layout of getLayouts(settings)) {
        const row = item.menu.addAction(layout.from ? `${layout.name}  ·  from ${layout.from}` : layout.name, () => switchLayout(settings, layout.id));
        row.setOrnament(layout.id === active ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
    }
    if (getLayouts(settings).length > 0) item.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
    item.menu.addAction('New Layout…', () => askName('New Layout', 'Starts with the cards on screen now. What you change next stays in this layout.', name => createLayout(settings, name)));
    if (getLayouts(settings).length > 0) item.menu.addAction('Edit Names and Times…', () => openPreferences(grid));
    menu.addMenuItem(item);
}

export function openWidgetContextMenu(grid, event, node, widgetData) {
    const menu = createPopupMenuAt(grid, event);

    if (supportsSizePresets(widgetData)) {
        const sizeMenu = new PopupMenu.PopupSubMenuMenuItem('Size');
        SIZE_PRESET_TIERS.forEach((label, sizeIndex) => {
            const item = new PopupMenu.PopupMenuItem(label);
            item.connect('activate', () => grid.applySizePreset(widgetData.id, sizeIndex));
            sizeMenu.menu.addMenuItem(item);
        });
        menu.addMenuItem(sizeMenu);
    }

    if (['image', 'gif', 'slideshow'].includes(widgetData.type)) {
        addChoice(menu, 'Picture', FITS, fitOf(widgetData), fit => grid.styleCard(widgetData.id, { fit }));
    }
    addStyleMenu(menu, grid, widgetData);

    if (widgetData.stack) {
        menu.addAction('Next Card in Stack', () => grid.turnStack(widgetData.id, 1));
        addChoice(menu, 'Turn by Itself', TURNS, widgetData.turnEvery ?? 0, seconds => grid.setStackTurn(widgetData.id, seconds));
        menu.addAction('Take Out of Stack', () => grid.takeOutOfStack(widgetData.id));
    }

    const configItem = new PopupMenu.PopupMenuItem('Configure Widget...');
    configItem.connect('activate', () => openPreferences(grid, widgetData.id));
    menu.addMenuItem(configItem);

    addSwitch(menu, grid, 'Lock Layout', 'lock-layout');

    addHistory(menu);

    const deleteItem = new PopupMenu.PopupMenuItem('Delete Widget');
    deleteItem.connect('activate', () => grid.deleteCard(widgetData.id));
    menu.addMenuItem(deleteItem);

    Main.uiGroup.add_child(menu.actor);
    menu.open(BoxPointer.PopupAnimation.FULL);
}

export function openContextMenu(grid, event) {
    const menu = createPopupMenuAt(grid, event);

    const prefsItem = new PopupMenu.PopupMenuItem('Add or Edit Widgets...');
    prefsItem.connect('activate', () => openPreferences(grid));
    menu.addMenuItem(prefsItem);
    addLayoutsMenu(menu, grid);
    menu.addAction('Tidy Up', () => grid.tidyUp());
    addHistory(menu);

    menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

    addSwitch(menu, grid, 'Lock Layout', 'lock-layout');
    addSwitch(menu, grid, 'Frosted Glass', 'glass');
    addSwitch(menu, grid, 'Wallpaper Colors', 'wallpaper-colors');
    addSwitch(menu, grid, 'Hide Behind Windows', 'hide-with-windows');
    addSwitch(menu, grid, 'Grid Lines', 'show-grid');

    menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

    const bgItem = new PopupMenu.PopupMenuItem('Change Background...');
    bgItem.connect('activate', () => launchSettingsPanel('background'));
    menu.addMenuItem(bgItem);

    const displayItem = new PopupMenu.PopupMenuItem('Display Settings');
    displayItem.connect('activate', () => launchSettingsPanel('display'));
    menu.addMenuItem(displayItem);

    const settingsItem = new PopupMenu.PopupMenuItem('GNOME Settings');
    settingsItem.connect('activate', () => launchSettingsPanel());
    menu.addMenuItem(settingsItem);

    Main.uiGroup.add_child(menu.actor);
    menu.open(BoxPointer.PopupAnimation.FULL);
}

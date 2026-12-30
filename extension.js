// This project uses LLMs as a helper (templates, boilerplate, auto-completion)
// while the majority of the code is written and verified by a human.

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';
import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import { DesktopGrid } from './desktopGrid/index.js';
import { clearMoodStoreCache } from './utils/moodStore.js';
import { clearGeocodeCache } from './widgets/weather/weatherData.js';
import { clearArtworkCaches } from './widgets/music/artwork.js';
import { clearRssEngines } from './utils/rssEngine.js';
import { clearEnsuredDirectories, purgeOrphanedCardData } from './utils/widgetUtils.js';
import { history } from './utils/history.js';
import { Peek } from './shell/peek.js';
import { LayoutClock } from './shell/layoutClock.js';
import { WallpaperAccent } from './shell/wallpaperAccent.js';
import { clearMusicPlaybackState } from './widgets/music/playbackState.js';
import { clearMusicPolls } from './widgets/music/index.js';
import { screenTimeEngine } from './utils/screenTimeEngine.js';

// Extensions are switched off and on around the lock screen; this runs once per login.
let purged = false;

export default class GridgetsExtension extends Extension {
    enable() {
        this._desktopGrids = [];
        this._monitorsChangedId = 0;
        this._settingSignalIds = [];
        this._interfaceSignalId = 0;
        this._accentSignalId = 0;
        this._settings = this.getSettings();
        this._interfaceSettings = Gio.Settings.new('org.gnome.desktop.interface');

        this._settingSignalIds.push(
            this._settings.connect('changed::global-monitor', () => this._rebuildGrids())
        );
        this._settingSignalIds.push(
            this._settings.connect('changed::follow-system-theme', () => this._rebuildGrids())
        );
        this._settingSignalIds.push(
            this._settings.connect('changed::accent-color-override', () => this._rebuildGrids())
        );

        this._screenTimeRelease = screenTimeEngine.acquire();

        if (!purged) purgeOrphanedCardData(this._settings);
        purged = true;
        history.start(this._settings);
        this._wallpaperAccent = new WallpaperAccent(this._settings, this._interfaceSettings);
        this._createAndShowGrids();
        this._peek = new Peek(this._settings, () => this._desktopGrids);
        this._layoutClock = new LayoutClock(this._settings, name => this._desktopGrids[0]?.toast(name));

        this._monitorsChangedId = Main.layoutManager.connect('monitors-changed', () => {
            this._rebuildGrids();
        });

        this._interfaceSignalId = this._interfaceSettings.connect('changed::color-scheme', () => {
            if (this._settings.get_boolean('follow-system-theme'))
                this._rebuildGrids();
        });

        if (this._interfaceSettings.settings_schema.has_key('accent-color')) {
            this._accentSignalId = this._interfaceSettings.connect('changed::accent-color', () => {
                this._rebuildGrids();
            });
        }
    }

    disable() {
        this._peek.destroy();
        this._layoutClock.destroy();
        this._wallpaperAccent.destroy();
        history.stop();
        this._peek = this._layoutClock = this._wallpaperAccent = null;
        if (this._monitorsChangedId > 0) {
            Main.layoutManager.disconnect(this._monitorsChangedId);
            this._monitorsChangedId = 0;
        }
        if (this._interfaceSettings && this._interfaceSignalId > 0) {
            this._interfaceSettings.disconnect(this._interfaceSignalId);
            this._interfaceSignalId = 0;
        }
        if (this._interfaceSettings && this._accentSignalId > 0) {
            this._interfaceSettings.disconnect(this._accentSignalId);
            this._accentSignalId = 0;
        }
        this._interfaceSettings = null;
        if (this._settings && this._settingSignalIds.length > 0) {
            this._settingSignalIds.forEach(id => this._settings.disconnect(id));
            this._settingSignalIds = [];
        }
        this._settings = null;

        this._removeAllGrids();
        if (this._screenTimeRelease) {
            this._screenTimeRelease();
            this._screenTimeRelease = null;
        }
        clearMoodStoreCache();
        clearGeocodeCache();
        clearArtworkCaches();
        clearRssEngines();
        clearMusicPlaybackState();
        clearMusicPolls();
        clearEnsuredDirectories();
    }

    _spawnGrid(monitorIndex) {
        const grid = new DesktopGrid(this.path, this._settings, this.metadata, monitorIndex, this._interfaceSettings);
        // _backgroundGroup is private Shell API, but it is the only layer that
        // renders above the wallpaper while staying below every window; GNOME
        // Shell exposes no public accessor for that position.
        Main.layoutManager._backgroundGroup.add_child(grid);
        this._desktopGrids.push(grid);
    }

    _createAndShowGrids() {
        if (this._desktopGrids.length > 0)
            return;

        const settings = this._settings;
        const monitorMode = settings.get_string('global-monitor') || 'primary';
        const nMonitors = global.display.get_n_monitors();

        if (nMonitors === 0) {
            this._spawnGrid(null);
            return;
        }

        if (monitorMode === 'each' && nMonitors > 1) {
            for (let i = 0; i < nMonitors; i++)
                this._spawnGrid(i);
        } else if (monitorMode === 'primary') {
            this._spawnGrid(global.display.get_primary_monitor());
        } else if (monitorMode === 'all') {
            this._spawnGrid(null);
        } else {
            const targetIdx = parseInt(monitorMode, 10);
            const primaryIdx = global.display.get_primary_monitor();
            const validIdx = (!isNaN(targetIdx) && targetIdx >= 0 && targetIdx < nMonitors) ? targetIdx : primaryIdx;
            this._spawnGrid(validIdx);
        }
    }

    _removeAllGrids() {
        this._desktopGrids.forEach(grid => grid.destroy());
        this._desktopGrids = [];
    }

    _rebuildGrids() {
        this._peek.close(true);
        this._removeAllGrids();
        this._createAndShowGrids();
    }
}

import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {
    COLUMNS_COUNT,
    ROWS_COUNT,
    GRID_GAP_PX,
    GRID_MARGIN_PX,
    checkOverlap,
    findEmptySpot,
    getWidgets,
    saveWidgets,
    serializeWidgets,
    resolveWidgetOverrides,
    readGlobalSettings,
    calculateGridDimensions,
    parseCssColor,
    resolveWidgetSizePreset,
    cssColorToRgba,
    minSizeFor,
    isBare,
    resolveWidgetForegroundColor,
    WIDE_MUSIC_LAYOUT_ASPECT_RATIO,
    DEFAULT_CORNER_RADIUS_PX,
} from '../utils/widgetUtils.js';
import {
    DEFAULT_STAGE_WIDTH,
    DEFAULT_STAGE_HEIGHT,
    BUTTON_SECONDARY,
} from './constants.js';
import {
    getWidgetsForMonitor,
    getPanelHeight,
    getTargetMonitor,
    getEffectiveMonitorIndex,
} from './helpers.js';
import { createGridOverlay } from './gridRenderer.js';
import { createWidgetNode } from './widgetFactory.js';
import { attachDragHandlers } from './dragDrop.js';
import {
    openContextMenu,
    removeContextMenu,
} from './contextMenu.js';
import { isActorDestroyed, watchActorLifecycle } from '../utils/actorLifecycle.js';
import { alignments, nearestFreeSpot, planResize, tidy } from '../utils/layoutPlanner.js';
import { become, cardIdentity, joinStack, setTurn, settleStacks, stackOf, takeOut, topCards, turnStack, turnUnsaved } from '../utils/stacks.js';
import { history } from '../utils/history.js';
import { Glass, applyCardAlpha, clearCardBackground } from './glass.js';
import { attachCardControls } from './cardControls.js';
import { attachStackScroll, animateTurn, syncRail } from './stackControls.js';
import { WindowFade } from '../shell/windowFade.js';

const GRID_LINE_ALPHA = 0.25;
const MOVE_MS = 200;
const TOAST_MS = 6000;
// High enough to clear a dock or taskbar.
const TOAST_BOTTOM = 84;
// These pictures fill the whole card, so glass behind them would never be seen.
const NO_GLASS_TYPES = ['image', 'slideshow'];
// Built for one size, so they are made again after a resize.
const REBUILT_TYPES = ['music', 'app-launcher'];

export const DesktopGrid = GObject.registerClass(
    class DesktopGrid extends St.Widget {
        _init(extensionPath, settings, metadata, targetMonitorIndex = null, interfaceSettings = null) {
            super._init({
                name: 'desktopGrid',
                reactive: true,
                x: 0,
                y: 0,
                width: DEFAULT_STAGE_WIDTH,
                height: DEFAULT_STAGE_HEIGHT,
            });

            this.extensionPath = extensionPath;
            this.settings = settings;
            this.metadata = metadata;
            // Shared shell-side schema owned by the extension; created only as a fallback.
            this._ownInterfaceSettings = !interfaceSettings;
            this.interfaceSettings = interfaceSettings || Gio.Settings.new('org.gnome.desktop.interface');
            this.targetMonitorIndex = targetMonitorIndex;
            this.signalIds = [];
            this.widgetNodes = new Map();
            this._nodeConfigs = new Map();
            this._gridLineCanvas = null;
            this.contextMenu = null;
            this._menuManager = null;
            this._lastAppliedWidgetsJson = null;
            this.layer = null;
            this._landing = null;
            this._guides = [];
            this._held = null;
            this._toast = null;
            this._onPeekEnd = null;
            this._glass = new Glass(this.interfaceSettings);
            this._turners = new Map(); // stack id -> { every, timer }

            if (!DesktopGrid._activeInstances) {
                DesktopGrid._activeInstances = new Set();
            }
            DesktopGrid._activeInstances.add(this);

            this._setupSettingsListeners();
            this._rebuildGrid();
            this._fade = new WindowFade(this, settings);

            this._backgroundPressId = this.connect('button-press-event', (_actor, event) => {
                if (event.get_button() === BUTTON_SECONDARY) {
                    openContextMenu(this, event);
                    return Clutter.EVENT_STOP;
                }
                // Presses on cards bubble up to here too; only the empty desktop ends a peek.
                if (global.stage.get_event_actor(event) === this) this._onPeekEnd?.();
                return Clutter.EVENT_PROPAGATE;
            });
        }

        destroy() {
            this._turners.forEach(({ timer }) => GLib.Source.remove(timer));
            this._turners.clear();
            this._fade?.destroy();
            this._fade = null;
            this._glass?.destroy();
            this._glass = null;

            if (this._contextMenuCloseIdleId) {
                GLib.Source.remove(this._contextMenuCloseIdleId);
                this._contextMenuCloseIdleId = null;
            }

            if (DesktopGrid._activeInstances) {
                DesktopGrid._activeInstances.delete(this);
            }

            if (this.signalIds && this.settings) {
                this.signalIds.forEach(id => this.settings.disconnect(id));
                this.signalIds = [];
            }

            this.interfaceSettings = null;

            removeContextMenu(this);

            if (this._backgroundPressId) {
                this.disconnect(this._backgroundPressId);
                this._backgroundPressId = 0;
            }

            this._menuManager = null;

            this.widgetNodes.forEach(node => node.destroy());
            this.widgetNodes.clear();
            this._nodeConfigs.clear();
            this._gridLineCanvas = null;
            this._dropOverlays();
            this.destroy_all_children();
            this.layer = null;

            super.destroy();
        }

        _setupSettingsListeners() {
            const connectSetting = (key, callback) => {
                const id = this.settings.connect(`changed::${key}`, callback);
                this.signalIds.push(id);
            };

            connectSetting('widgets', () => {
                const widgetsJson = this.settings.get_string('widgets');
                if (widgetsJson === this._lastAppliedWidgetsJson)
                    return;
                this._applyWidgetChanges();
            });
            // Global style keys are baked at construction, so rebuild instead of patching.
            connectSetting('global-background-color', () => this._rebuildGrid());
            connectSetting('global-foreground-color', () => this._rebuildGrid());
            connectSetting('global-font-family', () => this._rebuildGrid());
            connectSetting('accent-color-override', () => this._rebuildGrid());
            connectSetting('wallpaper-accent', () => { if (this.settings.get_boolean('wallpaper-colors')) this._rebuildGrid(); });
            connectSetting('wallpaper-colors', () => this._rebuildGrid());
            connectSetting('image-animate-gif', () => this._rebuildGrid());
            connectSetting('image-show-caption', () => this._rebuildGrid());
            connectSetting('slideshow-show-caption', () => this._rebuildGrid());
            connectSetting('weather-use-fahrenheit', () => this._rebuildGrid());
            connectSetting('weather-dynamic-color', () => this._rebuildGrid());
            connectSetting('weather-dynamic-image', () => this._rebuildGrid());
            connectSetting('restored-at', () => this._rebuildGrid());
            connectSetting('glass', () => this._rebuildGrid());
            connectSetting('time-format-24h', () => this._rebuildGrid());
            connectSetting('show-grid', () => this._toggleGridLines());
        }

        _updateStageSize() {
            const target = getTargetMonitor(this.targetMonitorIndex, this.settings);
            const panelHeight = getPanelHeight();
            this.monitorIndex = target ? target.index : null;
            this.monitorGeometry = target ? target.geom : { x: 0, y: 0, width: global.stage.width, height: global.stage.height };

            if (target) {
                const primaryIdx = global.display.get_primary_monitor();
                const topOffset = (target.index === primaryIdx) ? panelHeight : 0;
                this.set_position(target.geom.x, target.geom.y + topOffset);
                this.set_size(target.geom.width, target.geom.height - topOffset);
            } else {
                this.set_position(0, panelHeight);
                this.set_size(
                    global.stage.width || DEFAULT_STAGE_WIDTH,
                    (global.stage.height || DEFAULT_STAGE_HEIGHT) - panelHeight
                );
            }
        }

        _repositionNode(widgetId, newCols, newRows, newX, newY, animate = true) {
            const node = this.widgetNodes.get(widgetId);
            if (!node || isActorDestroyed(node)) return;

            const cellSize = this.cellTotalWidth - GRID_GAP_PX;
            const widgetWidth = (newCols * cellSize) + ((newCols - 1) * GRID_GAP_PX);
            const widgetHeight = (newRows * cellSize) + ((newRows - 1) * GRID_GAP_PX);
            const posX = GRID_MARGIN_PX + (newX * this.cellTotalWidth);
            const posY = GRID_MARGIN_PX + (newY * this.cellTotalHeight);

            if (!animate) {
                node.set_size(widgetWidth, widgetHeight);
                node.set_position(posX, posY);
                return;
            }
            node.ease({
                x: posX, y: posY, width: widgetWidth, height: widgetHeight,
                duration: MOVE_MS, mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
            });
        }

        /** Everything that fades with the desktop lives here; the grid itself keeps taking right-clicks. */
        _makeLayer() {
            this.layer = new Clutter.Actor({ width: this.width, height: this.height });
            this.layer.set_pivot_point(0.5, 0.5);
            this.add_child(this.layer);
            this._fade?.destroy();
            if (this._fade) this._fade = new WindowFade(this, this.settings);
        }

        activeWidgets() {
            return this._resolveActiveWidgets().activeWidgets;
        }

        raiseNode(node) {
            this._held = node;
            this.layer.set_child_above_sibling(node, null);
        }

        /** Called with a way to end the peek while the cards are shown over the windows, and with null after. */
        setPeeking(onEnd) {
            this._onPeekEnd = onEnd;
            this._fade?.sync();
        }

        get peeking() {
            return this._onPeekEnd !== null;
        }

        /** The smallest size a card can take; in a stack, one that suits every card in it. */
        minSizeOf(widget, widgets = settleStacks(getWidgets(this.settings))) {
            const sizes = stackOf(widgets, widget).map(minSizeFor);
            return { minCols: Math.max(...sizes.map(s => s.minCols)), minRows: Math.max(...sizes.map(s => s.minRows)) };
        }

        _allCards(widgets) {
            const each = this.settings.get_string('global-monitor') === 'each';
            return getWidgetsForMonitor(widgets, getEffectiveMonitorIndex(this.targetMonitorIndex, this.settings), each);
        }

        /** Stacks a card on another, growing the spot when the new card needs more room. */
        joinCards(id, targetId) {
            const widgets = settleStacks(getWidgets(this.settings));
            if (!joinStack(widgets, id, targetId)) return false;
            const card = widgets.find(w => w.id === id);
            const min = this.minSizeOf(card, widgets);
            if (card.width < min.minCols || card.height < min.minRows) {
                const plan = planResize(topCards(this._allCards(widgets)), card, Math.max(card.width, min.minCols), Math.max(card.height, min.minRows), this.gridCols, this.gridRows, min);
                if (!plan) {
                    this.toast('Not enough room to stack here');
                    return false;
                }
                Object.assign(card, { width: plan.rect.width, height: plan.rect.height });
                widgets.forEach(w => { if (plan.moves.has(w.id)) Object.assign(w, plan.moves.get(w.id)); });
            }
            this._saveLocalWidgets(widgets);
            this._placeAll();
            return true;
        }

        takeOutOfStack(id) {
            const widgets = settleStacks(getWidgets(this.settings));
            const size = takeOut(widgets, id);
            if (!size) return;
            const card = widgets.find(w => w.id === id);
            const min = minSizeFor(card);
            const others = topCards(this._allCards(widgets)).filter(w => w.id !== id);
            const spot = [[size.width, size.height], [min.minCols, min.minRows]]
                .map(([width, height]) => nearestFreeSpot(others, { x: card.x, y: card.y, width, height }, this.gridCols, this.gridRows)).find(Boolean);
            if (!spot) {
                this.toast('No free space for this card');
                return;
            }
            Object.assign(card, spot);
            this._saveLocalWidgets(widgets);
            this._placeAll();
        }

        turnStack(id, step) {
            const widgets = settleStacks(getWidgets(this.settings));
            const turn = turnStack(widgets, id, step);
            if (turn) this._saveLocalWidgets(widgets, { turn: [...turn, step] });
        }

        setStackTurn(id, seconds) {
            const widgets = settleStacks(getWidgets(this.settings));
            setTurn(widgets, id, seconds);
            this._saveLocalWidgets(widgets);
        }

        /** Keeps one timer for each stack that turns by itself. Turning one by hand starts its wait again. */
        _syncTurners(cards, restart = null) {
            const wanted = new Map(cards.filter(w => w.stack && w.turnEvery).map(w => [w.stack, w.turnEvery]));
            for (const [stack, { every, timer }] of [...this._turners]) {
                if (wanted.get(stack) === every && stack !== restart) continue;
                GLib.Source.remove(timer);
                this._turners.delete(stack);
            }
            for (const [stack, every] of wanted) {
                if (this._turners.has(stack)) continue;
                const timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, every, () => { this._turnByItself(stack); return GLib.SOURCE_CONTINUE; });
                this._turners.set(stack, { every, timer });
            }
        }

        _turnByItself(stack) {
            const front = [...this.widgetNodes.values()].find(n => n.widgetData.stack === stack && n.widgetData.front);
            const focus = global.stage.get_key_focus();
            // Not while it can't be seen, or while someone is using it.
            if (!front?.mapped || front.get_paint_opacity() === 0 || front.hover || this._held || this.contextMenu || (focus && front.contains(focus))) return;
            const widgets = settleStacks(getWidgets(this.settings));
            const turn = turnUnsaved(widgets, front.widgetData.id);
            if (!turn) return;
            for (const w of widgets.filter(q => q.stack === stack)) {
                const node = this.widgetNodes.get(w.id);
                if (node) become(node.widgetData, w);
            }
            this._syncStacks([...turn, 1], false);
        }

        deleteCard(id) {
            const card = getWidgets(this.settings).find(w => w.id === id);
            if (!card) return;
            this._saveAndApply(getWidgets(this.settings).filter(w => w.id !== id));
            this.toast('Card deleted', 'Undo', () => history.undo());
        }

        tidyUp() {
            const { widgets, activeWidgets } = this._resolveActiveWidgets();
            const moves = tidy(activeWidgets, this.gridCols, this.gridRows);
            if (moves.size === 0) {
                this.toast('Already tidy');
                return;
            }
            widgets.forEach(w => { if (moves.has(w.id)) Object.assign(w, moves.get(w.id)); });
            this._saveLocalWidgets(widgets);
            this._placeAll();
            this.toast('Tidied up', 'Undo', () => history.undo());
        }

        /** Changes a card's look, or that of all cards with a null id. An undefined value goes back to the default. */
        styleCard(id, change) {
            this._saveAndApply(getWidgets(this.settings).map(w => (id === null ? !isBare(w) : w.id === id) ? { ...w, ...change } : w));
        }

        previewStyle(id, change) {
            const node = this.widgetNodes.get(id);
            if (!node || isActorDestroyed(node)) return;
            this._glass.preview(node, change);
            if (change.cardRadius !== undefined) node.setEdgeRadius(change.cardRadius);
        }

        _saveAndApply(widgets) {
            saveWidgets(this.settings, settleStacks(widgets));
        }

        /** A short message at the bottom of the desktop, with something to press if `action` is given. */
        toast(text, action = null, onAction = null) {
            this._clearToast();
            const config = readGlobalSettings(this.settings, this.interfaceSettings);
            const ink = resolveWidgetForegroundColor({ globalForegroundColor: config.globalFgColor });
            const box = new St.BoxLayout({
                reactive: true, opacity: 0,
                style: `padding: 10px 18px; spacing: 16px; border-radius: 99px; border: 1px solid rgba(255,255,255,0.14); background-color: ${cssColorToRgba(config.globalBgColor, 0.95)}; color: ${ink}; font-size: 13px;`,
            });
            box.add_child(new St.Label({ text, y_align: Clutter.ActorAlign.CENTER }));
            if (action) {
                const button = new St.Button({ label: action, can_focus: true, track_hover: true, style: `font-weight: 700; color: ${ink}; padding: 3px 12px; border-radius: 99px; background-color: ${cssColorToRgba(ink, 0.14)};` });
                button.connect('clicked', () => { this._clearToast(); onAction(); });
                box.add_child(button);
            }
            this.layer.add_child(box);
            const [, width] = box.get_preferred_width(-1);
            const [, height] = box.get_preferred_height(width);
            box.set_position(Math.round((this.width - width) / 2), this.height - height - TOAST_BOTTOM);
            box.ease({ opacity: 255, duration: 180, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
            this._toast = { box, timer: GLib.timeout_add(GLib.PRIORITY_DEFAULT, TOAST_MS, () => {
                this._toast.timer = 0;
                this._clearToast();
                return GLib.SOURCE_REMOVE;
            }) };
        }

        _clearToast() {
            if (!this._toast) return;
            const { box, timer } = this._toast;
            this._toast = null;
            if (timer) GLib.Source.remove(timer);
            box.reactive = false;
            box.ease({ opacity: 0, duration: 140, mode: Clutter.AnimationMode.EASE_OUT_QUAD, onStopped: () => box.destroy() });
        }

        /** Forgets the outline, guides and message; whoever calls this destroys the actors. */
        _dropOverlays() {
            if (this._toast?.timer) GLib.Source.remove(this._toast.timer);
            this._toast = this._landing = this._held = null;
            this._guides = [];
        }

        /** Lines through the cards whose edges or middle a card being placed lines up with. */
        _drawGuides(rect) {
            this._guides.forEach(g => g.destroy());
            this._guides = [];
            if (!rect) return;
            const cell = this.cellTotalWidth;
            const accent = readGlobalSettings(this.settings, this.interfaceSettings).globalAccentColor;
            const moving = this._held?.widgetData.id;
            for (const { axis, side, at, from, to } of alignments(rect, this.activeWidgets().filter(w => w.id !== moving))) {
                const across = Math.round(GRID_MARGIN_PX + at * cell - side * GRID_GAP_PX) - 1;
                const start = GRID_MARGIN_PX + from * cell - 6;
                const length = (to - from) * cell - GRID_GAP_PX + 12;
                const line = new St.Widget({
                    reactive: false, style: `background-color: ${cssColorToRgba(accent, 0.9)};`,
                    ...(axis === 'x' ? { x: across, y: start, width: 2, height: length } : { x: start, y: across, width: length, height: 2 }),
                });
                this.layer.add_child(line);
                this._guides.push(line);
            }
            if (this._held && !isActorDestroyed(this._held)) this.layer.set_child_above_sibling(this._held, null);
        }

        /** Outlines the cells a card will land on, or with `stacking` the card it will be stacked on. */
        showLanding(rect, stacking = false) {
            const key = `${rect.x},${rect.y},${rect.width},${rect.height},${stacking}`;
            if (this._landing?.key === key) return;
            this._drawGuides(stacking ? null : rect);
            if (this._landing && this._landing.stacking !== stacking) {
                if (!stacking) this._shrinkHeld(false);
                this._landing.destroy();
                this._landing = null;
            }
            const cell = this.cellTotalWidth;
            const to = {
                x: GRID_MARGIN_PX + rect.x * cell, y: GRID_MARGIN_PX + rect.y * cell,
                width: rect.width * cell - GRID_GAP_PX, height: rect.height * cell - GRID_GAP_PX,
            };
            if (this._landing) {
                this._landing.key = key;
                this._landing.ease({ ...to, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                return;
            }
            const accent = readGlobalSettings(this.settings, this.interfaceSettings).globalAccentColor;
            this._landing = new St.Widget({
                ...to, opacity: 0, reactive: false, layout_manager: new Clutter.BinLayout(),
                style: `border-radius: ${DEFAULT_CORNER_RADIUS_PX}px; border: 2px solid ${cssColorToRgba(accent, 0.75)}; background-color: ${cssColorToRgba(accent, stacking ? 0.3 : 0.14)};`,
            });
            this._landing.key = key;
            this._landing.stacking = stacking;
            this.layer.insert_child_at_index(this._landing, 0);
            if (stacking) {
                this._landing.add_child(new St.Label({
                    text: 'Release to stack', x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER,
                    style: 'padding: 5px 12px; border-radius: 99px; font-size: 12px; font-weight: 700; color: #fff; background-color: rgba(0,0,0,0.7);',
                }));
                this.layer.set_child_above_sibling(this._landing, null);
            }
            if (stacking) this._shrinkHeld(true);
            this._landing.ease({ opacity: 255, duration: 120, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
        }

        /** A held card gets smaller over the card it would be stacked on, so that one can be seen. */
        _shrinkHeld(small) {
            if (!this._held || isActorDestroyed(this._held)) return;
            const scale = small ? 0.7 : 1.03;
            this._held.ease({ scale_x: scale, scale_y: scale, opacity: small ? 190 : 235, duration: 160, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
        }

        hideLanding() {
            const landing = this._landing;
            this._landing = null;
            this._drawGuides(null);
            this._held = null;
            landing?.ease({ opacity: 0, duration: 140, mode: Clutter.AnimationMode.EASE_OUT_QUAD, onStopped: () => landing.destroy() });
        }

        /** Slides the other cards to where a resize would push them; the rest go back home. */
        previewMoves(moves) {
            for (const [id, node] of this.widgetNodes) {
                const home = node.widgetData;
                const at = moves.get(id) ?? home;
                const key = `${at.x},${at.y}`;
                if ((node._previewAt ?? `${home.x},${home.y}`) === key) continue;
                node._previewAt = key;
                node.ease({
                    x: GRID_MARGIN_PX + at.x * this.cellTotalWidth, y: GRID_MARGIN_PX + at.y * this.cellTotalHeight,
                    duration: MOVE_MS, mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                });
            }
        }

        /** Saves a finished resize along with the cards it pushed. A null plan puts everything back. */
        commitResize(widgetId, plan) {
            const widgets = settleStacks(getWidgets(this.settings));
            const target = widgets.find(w => w.id === widgetId);
            if (!target) return;
            if (plan) {
                Object.assign(target, { x: plan.rect.x, y: plan.rect.y, width: plan.rect.width, height: plan.rect.height });
                if (target.type === 'music') target.isLargeLayout = target.width / target.height >= WIDE_MUSIC_LAYOUT_ASPECT_RATIO;
                widgets.forEach(w => { if (plan.moves.has(w.id)) Object.assign(w, plan.moves.get(w.id)); });
                this._saveLocalWidgets(widgets);
            }
            this._placeAll();
        }

        /** Slides every card to where its settings say it is. */
        _placeAll() {
            for (const [id, node] of this.widgetNodes) {
                node._previewAt = undefined;
                const { x, y, width, height, stack, front } = node.widgetData;
                this._repositionNode(id, width, height, x, y, !stack || front === true);
            }
        }

        _recreateNode(widgetData) {
            const old = this.widgetNodes.get(widgetData.id);
            this.widgetNodes.delete(widgetData.id);
            this._nodeConfigs.delete(widgetData.id);
            const globalSettings = readGlobalSettings(this.settings, this.interfaceSettings);
            this._createNodeFactory(this._layout, globalSettings)(widgetData);
            old?.destroy();
        }

        _resolveGridLayout() {
            const { cellSize, cellTotalWidth, cellTotalHeight, gridRows } = calculateGridDimensions(this.width, this.height, COLUMNS_COUNT);
            return { gridCols: COLUMNS_COUNT, gridRows, cellSize, cellTotalWidth, cellTotalHeight };
        }

        _layoutWidgetsOnGrid(activeWidgets, gridCols, gridRows, cellSize, cellTotalWidth, cellTotalHeight) {
            let modified = false;
            const placedWidgets = [];

            const sortedWidgets = activeWidgets.slice().sort((a, b) => {
                const posA = ((a.y || 0) * gridCols) + (a.x || 0);
                const posB = ((b.y || 0) * gridCols) + (b.x || 0);
                return posA - posB;
            });

            sortedWidgets.forEach(widgetData => {
                const effectiveWidth = Math.max(1, Math.min(widgetData.width || 2, gridCols));
                const effectiveHeight = Math.max(1, Math.min(widgetData.height || 2, gridRows));

                let effectiveX = Math.max(0, Math.min(widgetData.x || 0, gridCols - effectiveWidth));
                let effectiveY = Math.max(0, Math.min(widgetData.y || 0, gridRows - effectiveHeight));

                if (checkOverlap(effectiveX, effectiveY, effectiveWidth, effectiveHeight, placedWidgets)) {
                    const freeSpot = findEmptySpot(placedWidgets, effectiveWidth, effectiveHeight, gridCols, gridRows);
                    if (freeSpot) {
                        effectiveX = freeSpot.x;
                        effectiveY = freeSpot.y;
                    }
                }

                if (effectiveX !== widgetData.x || effectiveY !== widgetData.y || effectiveWidth !== widgetData.width || effectiveHeight !== widgetData.height) {
                    widgetData.x = effectiveX;
                    widgetData.y = effectiveY;
                    widgetData.width = effectiveWidth;
                    widgetData.height = effectiveHeight;
                    modified = true;
                }

                placedWidgets.push(widgetData);
            });

            return { sortedWidgets, modified };
        }

        _createAndAttachWidget(widgetData, cellSize, cellTotalWidth, cellTotalHeight, globalSettings) {
            const widgetWidth = (widgetData.width * cellSize) + ((widgetData.width - 1) * GRID_GAP_PX);
            const widgetHeight = (widgetData.height * cellSize) + ((widgetData.height - 1) * GRID_GAP_PX);
            const posX = GRID_MARGIN_PX + (widgetData.x * cellTotalWidth);
            const posY = GRID_MARGIN_PX + (widgetData.y * cellTotalHeight);

            const resolvedData = Object.assign({}, resolveWidgetOverrides(widgetData, globalSettings), {
                globalAnimateGif: globalSettings.globalAnimateGif,
                globalImageShowCaption: globalSettings.globalImageShowCaption,
                globalSlideshowShowCaption: globalSettings.globalSlideshowShowCaption,
                globalUseFahrenheit: globalSettings.globalUseFahrenheit,
                globalWeatherDynamicColor: globalSettings.globalWeatherDynamicColor,
                globalWeatherDynamicImage: globalSettings.globalWeatherDynamicImage,
                globalWeatherCity: globalSettings.globalWeatherCity,
                globalUse24h: globalSettings.globalUse24h,
                globalAccentColor: globalSettings.globalAccentColor,
                extensionPath: this.extensionPath,
            });

            if (widgetData.accentColor) resolvedData.globalAccentColor = widgetData.accentColor;
            const glass = this.settings.get_boolean('glass') && !NO_GLASS_TYPES.includes(widgetData.type) && !isBare(widgetData);
            if (glass || isBare(widgetData)) clearCardBackground(resolvedData);
            else applyCardAlpha(resolvedData);

            const node = createWidgetNode(resolvedData, widgetWidth, widgetHeight, posX, posY);
            if (node) {
                watchActorLifecycle(node);
                node.widgetData = widgetData;
                node.look = resolvedData;
                if (glass) this._glass.attach(node, resolvedData, this, this.monitorGeometry);
                attachDragHandlers(this, node, widgetData);
                attachStackScroll(this, node, widgetData);
                attachCardControls(this, node, widgetData, resolvedData.appliedBorderRadius);
                this.layer.add_child(node);
                this.widgetNodes.set(widgetData.id, node);
                this._nodeConfigs.set(widgetData.id, cardIdentity(widgetData));
            }
        }

        /**
         * Saves a widget layout change made locally by drag/resize so the settings
         * listener can recognize its own write and skip the redundant rebuild.
         */
        applyLocalWidgetLayout(widgets) {
            this._saveLocalWidgets(widgets);
        }

        _syncGridLines() {
            if (this._gridLineCanvas) {
                this._gridLineCanvas.destroy();
                this._gridLineCanvas = null;
            }

            if (this.settings.get_boolean('show-grid')) {
                const accentColor = readGlobalSettings(this.settings, this.interfaceSettings).globalAccentColor;
                const accent = parseCssColor(accentColor);
                this._gridLineCanvas = createGridOverlay(
                    this.gridCols || COLUMNS_COUNT,
                    this.gridRows || ROWS_COUNT,
                    this.cellTotalWidth,
                    this.gridMargin,
                    accent.r, accent.g, accent.b, GRID_LINE_ALPHA
                );
                // Keep canvas at bottom so incremental updates don't stack above widgets.
                this.insert_child_at_index(this._gridLineCanvas, 0);
            }
        }

        // Saves widget configs and pre-seeds the echo guard so our own write's
        // settings echo is recognized as self-inflicted.
        _saveLocalWidgets(widgets, { turn = null, housekeeping = false } = {}) {
            settleStacks(widgets);
            const stackedMusic = w => w.stack && w.type === 'music';
            widgets.filter(stackedMusic).forEach(w => { w.isLargeLayout = w.width / w.height >= WIDE_MUSIC_LAYOUT_ASPECT_RATIO; });
            this._lastAppliedWidgetsJson = serializeWidgets(widgets);
            if (housekeeping) history.silence(this._lastAppliedWidgetsJson);
            saveWidgets(this.settings, widgets);
            for (const latest of widgets) {
                const node = this.widgetNodes.get(latest.id);
                if (!node?.widgetData) continue;
                const { width, height } = node.widgetData;
                // The same object is kept, since the card's own handlers hold on to it.
                become(node.widgetData, latest);
                this._nodeConfigs.set(latest.id, cardIdentity(latest));
                if (REBUILT_TYPES.includes(latest.type) && (width !== latest.width || height !== latest.height))
                    this._recreateNode(node.widgetData);
            }
            this._syncStacks(turn);
        }

        /** Shows only the front card of each stack, and the dots beside it. */
        _syncStacks(turn = null, byHand = true) {
            const cards = getWidgets(this.settings).map(w => this.widgetNodes.get(w.id)?.widgetData).filter(Boolean);
            const [from, to, step] = turn ?? [];
            for (const [id, node] of this.widgetNodes) {
                const members = stackOf(cards, node.widgetData);
                syncRail(this, node, node.widgetData.stack ? members : null);
                if (id !== from && id !== to) node.visible = !node.widgetData.stack || node.widgetData.front === true;
            }
            this._syncTurners(cards, turn && byHand ? this.widgetNodes.get(to)?.widgetData.stack : null);
            if (turn) animateTurn(this.widgetNodes.get(from), this.widgetNodes.get(to), step);
        }

        /** The saved cards: all, those on this grid's monitor, and of those one per spot. */
        _resolveActiveWidgets() {
            const widgets = settleStacks(getWidgets(this.settings));
            const cards = this._allCards(widgets);
            return { widgets, cards, activeWidgets: topCards(cards) };
        }

        /** Stores layout metrics on the grid and refreshes the persistent overlay. */
        _applyGridLayout(layout) {
            this.cellTotalWidth = layout.cellTotalWidth;
            this.cellTotalHeight = layout.cellTotalHeight;
            this.cellSize = layout.cellSize;
            this._layout = layout;
            this.gridMargin = GRID_MARGIN_PX;
            this.gridCols = layout.gridCols;
            this.gridRows = layout.gridRows;

            this._syncGridLines();
        }

        /**
         * Applies an S/M/L preset: repositions if the new footprint collides,
         * then destroys and recreates the node so fonts/layout recompute.
         */
        applySizePreset(widgetId, sizeIndex) {
            const { widgets, activeWidgets } = this._resolveActiveWidgets();
            const target = widgets.find(widget => widget.id === widgetId);
            if (!target)
                return;

            const size = resolveWidgetSizePreset(target, sizeIndex);
            if (!size)
                return;

            const at = {
                ...target,
                x: Math.max(0, Math.min(target.x, this.gridCols - size.width)),
                y: Math.max(0, Math.min(target.y, this.gridRows - size.height)),
            };
            const others = activeWidgets.filter(widget => widget.id !== widgetId);
            this.commitResize(widgetId, planResize([at, ...others], at, size.width, size.height, this.gridCols, this.gridRows, this.minSizeOf(target, widgets)));
        }

        /** Node creator that keeps one broken widget constructor from aborting the batch. */
        _createNodeFactory(layout, globalSettings) {
            return (widgetData) => {
                try {
                    this._createAndAttachWidget(widgetData, layout.cellSize, layout.cellTotalWidth, layout.cellTotalHeight, globalSettings);
                } catch (error) {
                    console.error(`Failed to create widget ${widgetData.id} (${widgetData.type}):`, error);
                }
            };
        }

        // Applies widget settings changes incrementally: unchanged nodes are
        // left untouched (async widgets don't refetch). Deliberately does NOT
        // touch grid size — resizing while children are alive causes allocation
        // issues. Monitor geometry changes arrive via 'monitors-changed'.
        _applyWidgetChanges() {
            this._lastAppliedWidgetsJson = this.settings.get_string('widgets');

            const previousCellTotalWidth = this.cellTotalWidth;
            const previousCellTotalHeight = this.cellTotalHeight;

            const { widgets, cards, activeWidgets } = this._resolveActiveWidgets();

            const layout = this._resolveGridLayout();
            if (layout.cellTotalWidth !== previousCellTotalWidth || layout.cellTotalHeight !== previousCellTotalHeight) {
                this._rebuildGrid();
                return;
            }

            this._applyGridLayout(layout);

            const globalSettings = readGlobalSettings(this.settings, this.interfaceSettings);
            const createNode = this._createNodeFactory(layout, globalSettings);

            const { modified } = this._layoutWidgetsOnGrid(activeWidgets, layout.gridCols, layout.gridRows, layout.cellSize, layout.cellTotalWidth, layout.cellTotalHeight);

            settleStacks(widgets);
            for (const widgetData of cards) {
                const existing = this.widgetNodes.get(widgetData.id);
                if (existing && this._nodeConfigs.get(widgetData.id) === cardIdentity(widgetData)) {
                    const { width, height } = existing.widgetData;
                    become(existing.widgetData, widgetData);
                    if (!REBUILT_TYPES.includes(widgetData.type) || (width === widgetData.width && height === widgetData.height)) continue;
                }
                this.widgetNodes.delete(widgetData.id);
                this._nodeConfigs.delete(widgetData.id);
                createNode(widgetData);
                existing?.destroy();
            }

            for (const [widgetId, node] of [...this.widgetNodes]) {
                if (!cards.some(widgetData => widgetData.id === widgetId)) {
                    node.destroy();
                    this.widgetNodes.delete(widgetId);
                    this._nodeConfigs.delete(widgetId);
                }
            }

            this._syncStacks();
            this._placeAll();
            if (modified) {
                this._saveLocalWidgets(widgets, { housekeeping: true });
            }
        }
        _rebuildGrid() {
            this._lastAppliedWidgetsJson = this.settings.get_string('widgets');

            this.widgetNodes.forEach(node => node.destroy());
            this.widgetNodes.clear();
            this._nodeConfigs.clear();
            if (this._gridLineCanvas) {
                this._gridLineCanvas.destroy();
                this._gridLineCanvas = null;
            }
            this.destroy_all_children();

            this._dropOverlays();
            this._updateStageSize();
            this._makeLayer();

            const { widgets, cards, activeWidgets } = this._resolveActiveWidgets();
            const layout = this._resolveGridLayout();

            this._applyGridLayout(layout);

            const globalSettings = readGlobalSettings(this.settings, this.interfaceSettings);
            const createNode = this._createNodeFactory(layout, globalSettings);

            const { modified } = this._layoutWidgetsOnGrid(activeWidgets, layout.gridCols, layout.gridRows, layout.cellSize, layout.cellTotalWidth, layout.cellTotalHeight);

            settleStacks(widgets);
            cards.forEach(createNode);
            this._syncStacks();

            if (modified) {
                this._saveLocalWidgets(widgets, { housekeeping: true });
            }
        }

        _toggleGridLines() {
            this._syncGridLines();
        }
    });

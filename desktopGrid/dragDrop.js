import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {
    COLUMNS_COUNT,
    GRID_MARGIN_PX,
    checkOverlap,
    calculateGridDimensions,
    getWidgets,
} from '../utils/widgetUtils.js';
import { nearestFreeSpot } from '../utils/layoutPlanner.js';
import { settleStacks, stackOf } from '../utils/stacks.js';
import { getWidgetsForMonitor, getPanelHeight } from './helpers.js';
import { registerWidgetCleanup } from '../shell/widgetUIUtils.js';
import { openWidgetContextMenu } from './contextMenu.js';
import {
    BUTTON_PRIMARY,
    BUTTON_SECONDARY,
    DRAG_MOTION_THRESHOLD_PX,
} from './constants.js';

function dropSpot(grid, node, widgetData) {
    const cell = grid.cellTotalWidth;
    const { width, height } = widgetData;
    const rect = {
        id: widgetData.id, width, height,
        x: Math.max(0, Math.min(grid.gridCols - width, Math.round((node.x - GRID_MARGIN_PX) / cell))),
        y: Math.max(0, Math.min(grid.gridRows - height, Math.round((node.y - GRID_MARGIN_PX) / cell))),
    };
    return nearestFreeSpot(grid.activeWidgets().filter(w => w.id !== widgetData.id), rect, grid.gridCols, grid.gridRows);
}

/** Resting a held card on another for a moment offers to stack them; passing over does not. */
const STACK_DWELL_MS = 420;

function cardUnder(grid, widgetData, stageX, stageY) {
    const x = (stageX - grid.x - GRID_MARGIN_PX) / grid.cellTotalWidth;
    const y = (stageY - grid.y - GRID_MARGIN_PX) / grid.cellTotalWidth;
    return grid.activeWidgets().find(w => w.id !== widgetData.id && x >= w.x && x < w.x + w.width && y >= w.y && y < w.y + w.height) ?? null;
}

function stopDwell(state) {
    if (state.dwellId) GLib.Source.remove(state.dwellId);
    state.dwellId = 0;
}

function trackStacking(state, grid, widgetData, stageX, stageY) {
    const under = cardUnder(grid, widgetData, stageX, stageY);
    if ((under?.id ?? null) === state.overId) return;
    stopDwell(state);
    state.overId = under?.id ?? null;
    state.stackOn = null;
    if (!under) return;
    state.dwellId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, STACK_DWELL_MS, () => {
        state.dwellId = 0;
        if (state.isDragging) {
            state.stackOn = under.id;
            grid.showLanding(under, true);
        }
        return GLib.SOURCE_REMOVE;
    });
}

function endDrag(state, grid, node, widgetData) {
    if (state.dragMotionId) { global.stage.disconnect(state.dragMotionId); state.dragMotionId = 0; }
    if (state.dragReleaseId) { global.stage.disconnect(state.dragReleaseId); state.dragReleaseId = 0; }
    if (state.isDragging) {
        state.isDragging = false;
        const { stackOn } = state;
        stopDwell(state);
        state.overId = state.stackOn = null;
        node.ease({ scale_x: 1, scale_y: 1, opacity: 255, duration: 180, mode: Clutter.AnimationMode.EASE_OUT_CUBIC });
        if (stackOn && grid.joinCards(widgetData.id, stackOn)) {
            grid.hideLanding();
            return;
        }

        const widgets = settleStacks(getWidgets(grid.settings));
        const targetWidget = widgets.find(w => w.id === widgetData.id);

        if (targetWidget) {
            const monitorSetting = grid.settings.get_string('global-monitor') || 'primary';
            const monitors = Main.layoutManager.monitors || [];

            const widgetStageX = grid.x + node.x;
            const widgetStageY = grid.y + node.y;
            const widgetCenterX = widgetStageX + (node.width / 2);
            const widgetCenterY = widgetStageY + (node.height / 2);

            let targetMonitorIndex = null;
            let targetMonitor = null;

            if (monitorSetting === 'each' && monitors.length > 1) {
                for (let i = 0; i < monitors.length; i++) {
                    const mon = monitors[i];
                    if (widgetCenterX >= mon.x && widgetCenterX < mon.x + mon.width &&
                        widgetCenterY >= mon.y && widgetCenterY < mon.y + mon.height) {
                        targetMonitorIndex = i;
                        targetMonitor = mon;
                        break;
                    }
                }
            }

            if (targetMonitorIndex !== null && targetMonitor) {
                const primaryMon = Main.layoutManager.primaryMonitor;
                const isPrimary = primaryMon ? (targetMonitor === primaryMon) : (targetMonitorIndex === 0);
                const topOffset = isPrimary ? getPanelHeight() : 0;

                const localX = widgetStageX - targetMonitor.x;
                const localY = widgetStageY - (targetMonitor.y + topOffset);

                const targetMonWidgets = getWidgetsForMonitor(widgets, targetMonitorIndex, true);
                const otherWidgetsOnTargetMon = targetMonWidgets.filter(widget => widget.id !== widgetData.id);

                const gridCols = COLUMNS_COUNT;

                const { cellTotalWidth, cellTotalHeight, gridRows } = calculateGridDimensions(targetMonitor.width, targetMonitor.height - topOffset, gridCols);

                const targetCol = Math.max(0, Math.min(gridCols - targetWidget.width, Math.round((localX - GRID_MARGIN_PX) / cellTotalWidth)));
                const targetRow = Math.max(0, Math.min(gridRows - targetWidget.height, Math.round((localY - GRID_MARGIN_PX) / cellTotalHeight)));

                if (!checkOverlap(targetCol, targetRow, targetWidget.width, targetWidget.height, otherWidgetsOnTargetMon)) {
                    targetWidget.x = targetCol;
                    targetWidget.y = targetRow;
                    targetWidget.monitor = isPrimary ? 'primary' : String(targetMonitorIndex);
                    // applyLocalWidgetLayout seeds diff guard, so drop node
                    // explicitly and let destination grid recreate it.
                    for (const { id } of stackOf(widgets, targetWidget)) {
                        const movedNode = grid.widgetNodes.get(id);
                        grid.widgetNodes.delete(id);
                        grid._nodeConfigs.delete(id);
                        movedNode?.destroy();
                    }
                    grid.applyLocalWidgetLayout(widgets);
                } else {
                    grid._repositionNode(targetWidget.id, targetWidget.width, targetWidget.height, state.origGridX, state.origGridY);
                }
            } else {
                const spot = dropSpot(grid, node, widgetData);
                if (spot) {
                    targetWidget.x = spot.x;
                    targetWidget.y = spot.y;
                    grid.applyLocalWidgetLayout(widgets);
                }
                grid._repositionNode(targetWidget.id, targetWidget.width, targetWidget.height, targetWidget.x, targetWidget.y);
            }
        }
        grid.hideLanding();
    }
}

/** Per-grid in-flight drag, if any; lets a new press cancel a drag whose release event was consumed by a grab. */
function getActiveDrag(grid) {
    if (!grid._activeDrag) grid._activeDrag = null;
    return grid._activeDrag;
}

function setActiveDrag(grid, value) {
    grid._activeDrag = value;
}

function cancelInterruptedDrag(grid) {
    const activeDrag = getActiveDrag(grid);
    if (!activeDrag) return;
    const { state, node, widgetData } = activeDrag;
    setActiveDrag(grid, null);
    endDrag(state, grid, node, widgetData);
}

export function attachDragHandlers(grid, node, widgetData) {
    let pressX = 0;
    let pressY = 0;
    const state = { isDragging: false, dragMotionId: 0, dragReleaseId: 0, startX: 0, startY: 0, origGridX: 0, origGridY: 0, overId: null, stackOn: null, dwellId: 0 };

    const finishDrag = () => {
        const currentDrag = getActiveDrag(grid);
        if (currentDrag && currentDrag.state === state) setActiveDrag(grid, null);
        endDrag(state, grid, node, widgetData);
    };

    node.connect('button-press-event', (_actor, event) => {
        if (event.get_button() === BUTTON_SECONDARY) {
            openWidgetContextMenu(grid, event, node, widgetData);
            return Clutter.EVENT_STOP;
        }

        if (event.get_button() === BUTTON_PRIMARY && !grid.settings.get_boolean('lock-layout')) {
            cancelInterruptedDrag(grid);

            [pressX, pressY] = event.get_coords();
            state.startX = node.x;
            state.startY = node.y;
            state.origGridX = widgetData.x;
            state.origGridY = widgetData.y;

            if (state.dragMotionId) { global.stage.disconnect(state.dragMotionId); state.dragMotionId = 0; }
            if (state.dragReleaseId) { global.stage.disconnect(state.dragReleaseId); state.dragReleaseId = 0; }

            state.dragMotionId = global.stage.connect('motion-event', (_stage, ev) => {
                const evState = ev.get_state();
                if (!(evState & Clutter.ModifierType.BUTTON1_MASK)) {
                    finishDrag();
                    return Clutter.EVENT_PROPAGATE;
                }

                const [curX, curY] = ev.get_coords();
                const dx = curX - pressX;
                const dy = curY - pressY;

                if (!state.isDragging && (Math.abs(dx) > DRAG_MOTION_THRESHOLD_PX || Math.abs(dy) > DRAG_MOTION_THRESHOLD_PX)) {
                    state.isDragging = true;
                    node.set_pivot_point(0.5, 0.5);
                    grid.raiseNode(node);
                    node.ease({ scale_x: 1.03, scale_y: 1.03, opacity: 235, duration: 140, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
                }

                if (state.isDragging) {
                    node.remove_transition('x');
                    node.remove_transition('y');
                    node.set_position(state.startX + dx, state.startY + dy);
                    trackStacking(state, grid, widgetData, curX, curY);
                    const spot = state.stackOn ? null : dropSpot(grid, node, widgetData);
                    if (spot) grid.showLanding(spot);
                    return Clutter.EVENT_STOP;
                }
                return Clutter.EVENT_PROPAGATE;
            });

            state.dragReleaseId = global.stage.connect('button-release-event', (_stage, ev) => {
                if (ev.get_button() === BUTTON_PRIMARY) {
                    finishDrag();
                }
                return Clutter.EVENT_PROPAGATE;
            });

            setActiveDrag(grid, { state, grid, node, widgetData });
        }
        return Clutter.EVENT_PROPAGATE;
    });

    registerWidgetCleanup(node, () => {
        const currentDrag = getActiveDrag(grid);
        if (currentDrag && currentDrag.state === state) setActiveDrag(grid, null);
        cancelInterruptedDragForState(state);
    });
}

function cancelInterruptedDragForState(state) {
    stopDwell(state);
    if (state.dragMotionId) { global.stage.disconnect(state.dragMotionId); state.dragMotionId = 0; }
    if (state.dragReleaseId) { global.stage.disconnect(state.dragReleaseId); state.dragReleaseId = 0; }
}

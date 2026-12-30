import St from 'gi://St';
import Clutter from 'gi://Clutter';
import { GRID_GAP_PX, isBare } from '../utils/widgetUtils.js';
import { planResize } from '../utils/layoutPlanner.js';
import { registerWidgetCleanup } from '../shell/widgetUIUtils.js';
import { BUTTON_PRIMARY } from './constants.js';
import { addEdge } from './glass.js';

const HANDLE_SIZE = 26;
const LIFT = -3;
const HOVER_MS = 160;

function drawHandle(area, radius) {
    const cr = area.get_context();
    const [w, h] = area.get_surface_size();
    const r = Math.max(4, Math.min(radius - 6, w - 8));
    cr.setLineWidth(3);
    cr.setLineCap(1);
    cr.setSourceRGBA(1, 1, 1, 0.85);
    cr.arc(w - 7 - r, h - 7 - r, r, 0, Math.PI / 2);
    cr.stroke();
    cr.$dispose();
}

/** Light edge, hover lift and the corner every card can be resized by. */
export function attachCardControls(grid, node, widgetData, radius) {
    const bright = addEdge(node, radius, isBare(widgetData));
    const handle = new St.DrawingArea({
        reactive: true, opacity: 0, width: HANDLE_SIZE, height: HANDLE_SIZE,
        x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.END,
    });
    handle.connect('repaint', area => drawHandle(area, radius));
    node.add_child(handle);
    node.track_hover = true;

    let session = null;
    const sync = () => {
        if (node.turning) return;
        const locked = grid.settings.get_boolean('lock-layout');
        const on = node.hover || session !== null;
        handle.visible = !locked;
        const ease = { duration: HOVER_MS, mode: Clutter.AnimationMode.EASE_OUT_QUAD };
        bright.ease({ opacity: on ? 255 : 0, ...ease });
        handle.ease({ opacity: on ? 255 : 0, ...ease });
        node.ease({ translation_y: node.hover && !session ? LIFT : 0, ...ease });
    };
    node.syncHover = sync;
    node.connect('notify::hover', sync);
    const lockId = grid.settings.connect('changed::lock-layout', sync);

    const others = () => grid.activeWidgets().filter(w => w.id !== widgetData.id);

    const update = event => {
        const [x, y] = event.get_coords();
        const cell = grid.cellTotalWidth;
        const min = grid.minSizeOf(widgetData);
        const width = Math.max(min.minCols * cell - GRID_GAP_PX, session.width + x - session.x);
        const height = Math.max(min.minRows * cell - GRID_GAP_PX, session.height + y - session.y);
        node.set_size(width, height);
        const cols = Math.round((width + GRID_GAP_PX) / cell);
        const rows = Math.round((height + GRID_GAP_PX) / cell);
        if (cols === session.cols && rows === session.rows) return;
        session.cols = cols;
        session.rows = rows;
        const plan = planResize([widgetData, ...others()], widgetData, cols, rows, grid.gridCols, grid.gridRows, min);
        if (!plan) return;
        session.plan = plan;
        grid.showLanding(plan.rect);
        grid.previewMoves(plan.moves);
    };

    const end = () => {
        if (!session) return;
        const { grab, plan } = session;
        session = null;
        grab.dismiss();
        grid.hideLanding();
        sync();
        grid.commitResize(widgetData.id, plan); // may replace this card with a new one
    };

    handle.connect('button-press-event', (_a, event) => {
        if (event.get_button() !== BUTTON_PRIMARY || session) return Clutter.EVENT_PROPAGATE;
        const [x, y] = event.get_coords();
        node.remove_all_transitions();
        node.translation_y = 0;
        session = { x, y, width: node.width, height: node.height, plan: null, grab: global.stage.grab(handle) };
        grid.raiseNode(node);
        update(event);
        sync();
        return Clutter.EVENT_STOP;
    });
    handle.connect('motion-event', (_a, event) => {
        if (!session) return Clutter.EVENT_PROPAGATE;
        if (!(event.get_state() & Clutter.ModifierType.BUTTON1_MASK)) end();
        else update(event);
        return Clutter.EVENT_STOP;
    });
    handle.connect('button-release-event', () => {
        if (!session) return Clutter.EVENT_PROPAGATE;
        end();
        return Clutter.EVENT_STOP;
    });

    registerWidgetCleanup(node, () => {
        grid.settings.disconnect(lockId);
        session?.grab.dismiss();
        session = null;
    });
    sync();
}

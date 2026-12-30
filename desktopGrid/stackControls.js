import Clutter from 'gi://Clutter';
import St from 'gi://St';
import { cssColorToRgba, resolveWidgetForegroundColor } from '../utils/widgetUtils.js';
import { isActorDestroyed } from '../utils/actorLifecycle.js';
import { BUTTON_PRIMARY } from './constants.js';

const { ScrollDirection, AnimationMode } = Clutter;
const COOLDOWN_MS = 260;
const TRAVEL = 34;

/** Scrolling over a stack goes through its cards. A card that scrolls by itself keeps the wheel; its dots still turn it. */
export function attachStackScroll(grid, node, widgetData) {
    let gathered = 0;
    let quietUntil = 0;
    node.connect('scroll-event', (_a, event) => {
        if (!widgetData.stack) return Clutter.EVENT_PROPAGATE;
        const now = Date.now();
        if (now < quietUntil) {
            gathered = 0;
            return Clutter.EVENT_STOP;
        }
        const direction = event.get_scroll_direction();
        if (direction === ScrollDirection.SMOOTH) gathered += event.get_scroll_delta()[1];
        else gathered = direction === ScrollDirection.DOWN ? 1 : direction === ScrollDirection.UP ? -1 : 0;
        if (Math.abs(gathered) < 1) return Clutter.EVENT_STOP;
        const step = Math.sign(gathered);
        gathered = 0;
        quietUntil = now + COOLDOWN_MS;
        grid.turnStack(widgetData.id, step);
        return Clutter.EVENT_STOP;
    });
}

/** Dots down the right edge: one per card, the long one is showing. Pressing them goes to the next card. */
export function syncRail(grid, node, members) {
    const key = members ? `${members.length}:${members.indexOf(node.widgetData)}` : '';
    if ((node.railKey ?? '') === key) return;
    node.railKey = key;
    node.rail?.destroy();
    node.rail = null;
    if (!members) return;
    const ink = resolveWidgetForegroundColor(node.look);
    const dots = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, style: 'spacing: 4px;' });
    members.forEach(w => {
        const on = w === node.widgetData;
        dots.add_child(new St.Widget({ width: 4, height: on ? 12 : 4, style: `border-radius: 4px; background-color: ${cssColorToRgba(ink, on ? 0.9 : 0.4)};` }));
    });
    const rail = new St.Button({
        child: dots, reactive: true, style: 'padding: 8px 4px 8px 6px;', accessible_name: 'Next card in stack',
        x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.CENTER,
    });
    rail.connect('button-press-event', (_a, event) => {
        if (event.get_button() !== BUTTON_PRIMARY) return Clutter.EVENT_PROPAGATE;
        grid.turnStack(node.widgetData.id, 1);
        return Clutter.EVENT_STOP;
    });
    node.add_child(rail);
    node.rail = rail;
}

export function animateTurn(from, to, step) {
    for (const node of [from, to]) {
        node.remove_all_transitions();
        node.set_pivot_point(0.5, 0.5);
        node.turning = true;
        node.show();
    }
    const land = node => {
        if (isActorDestroyed(node)) return;
        node.turning = false;
        node.visible = !node.widgetData.stack || node.widgetData.front === true;
        node.set({ translation_y: 0, opacity: 255, scale_x: 1, scale_y: 1 });
        if (node.visible) node.syncHover();
    };
    from.set({ translation_y: 0, opacity: 255, scale_x: 1, scale_y: 1 });
    to.set({ translation_y: step * TRAVEL, opacity: 0, scale_x: 0.96, scale_y: 0.96 });
    from.ease({ translation_y: -step * TRAVEL, opacity: 0, scale_x: 0.96, scale_y: 0.96, duration: 160, mode: AnimationMode.EASE_OUT_QUAD, onStopped: () => land(from) });
    to.ease({ translation_y: 0, opacity: 255, scale_x: 1, scale_y: 1, duration: 240, mode: AnimationMode.EASE_OUT_CUBIC, onStopped: () => land(to) });
}

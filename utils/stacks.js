// Cards sharing a `stack` id sit in one spot; the one marked `front` shows. No Shell imports, so it can be tested on its own.

export const stackOf = (widgets, widget) => widget.stack ? widgets.filter(w => w.stack === widget.stack) : [widget];

/** How often a stack may turn by itself, in seconds. */
export const TURNS = [[0, 'Off'], [10, 'Every 10 Seconds'], [30, 'Every 30 Seconds'], [60, 'Every Minute'], [300, 'Every 5 Minutes'], [900, 'Every 15 Minutes'], [3600, 'Every Hour']];

// Which card a stack that turns by itself has got to. Kept here and not saved: writing the
// settings every few seconds would wear on the disk for nothing.
const turned = new Map();

/** One card per spot: every single card, and the front card of each stack. */
export const topCards = widgets => widgets.filter(w => !w.stack || w.front);

/** Repairs stacks after cards were added or deleted elsewhere, and keeps every member in the front card's place. */
export function settleStacks(widgets) {
    const stacks = new Map();
    for (const w of widgets) {
        if (w.stack) stacks.set(w.stack, [...(stacks.get(w.stack) ?? []), w]);
        else delete w.front;
    }
    for (const members of stacks.values()) {
        if (members.length === 1) {
            leaveStack(members[0]);
            continue;
        }
        const now = turned.get(members[0].stack);
        const front = members.find(w => w.id === now) ?? members.find(w => w.front) ?? members[0];
        const { turnEvery } = members.find(w => w.turnEvery) ?? {};
        for (const w of members) {
            delete w.front;
            const { x, y, width, height, monitor } = front;
            Object.assign(w, { x, y, width, height });
            if (turnEvery) w.turnEvery = turnEvery;
            if (monitor === undefined) delete w.monitor;
            else w.monitor = monitor;
        }
        front.front = true;
    }
    return widgets;
}

function leaveStack(w) {
    delete w.stack;
    delete w.front;
    delete w.alone;
    delete w.turnEvery;
}

/** Moves a card, or the whole stack it leads, on top of another. The card dropped shows. */
export function joinStack(widgets, id, targetId) {
    const card = widgets.find(w => w.id === id);
    const target = widgets.find(w => w.id === targetId);
    if (!card || !target || card === target || (card.stack && card.stack === target.stack)) return false;
    const stack = target.stack ?? `stack-${target.id}`;
    const joining = stackOf(widgets, card);
    const staying = stackOf(widgets, target);
    const { x, y, width, height } = target;
    for (const w of [...staying, ...joining]) {
        w.alone ??= [w.width, w.height];
        w.stack = stack;
        delete w.front;
        Object.assign(w, { x, y, width, height });
    }
    card.front = true;
    turned.delete(stack);
    settleStacks(widgets);
    return true;
}

/** Takes one card out; the caller finds it a place. Returns the size it had before joining. */
export function takeOut(widgets, id) {
    const card = widgets.find(w => w.id === id);
    if (!card?.stack) return null;
    const [width, height] = card.alone ?? [card.width, card.height];
    leaveStack(card);
    settleStacks(widgets);
    return { width, height };
}

/** Brings another card of the stack to the front. Returns [from, to], or null. */
export function turnStack(widgets, id, step) {
    const card = widgets.find(w => w.id === id);
    if (!card?.stack) return null;
    const members = stackOf(widgets, card);
    const at = Math.max(0, members.findIndex(w => w.front));
    const to = (at + step % members.length + members.length) % members.length;
    if (to === at) return null;
    delete members[at].front;
    members[to].front = true;
    turned.delete(card.stack);
    return [members[at].id, members[to].id];
}

/** The same without it being saved, for stacks that turn by themselves. */
export function turnUnsaved(widgets, id) {
    const turn = turnStack(widgets, id, 1);
    if (turn) turned.set(widgets.find(w => w.id === id).stack, turn[1]);
    return turn;
}

/** Sets how often the stack of a card turns by itself; 0 for never. */
export function setTurn(widgets, id, seconds) {
    const card = widgets.find(w => w.id === id);
    if (!card?.stack) return;
    for (const w of stackOf(widgets, card)) {
        if (seconds) w.turnEvery = seconds;
        else delete w.turnEvery;
    }
}

const LAYOUT_KEYS = ['x', 'y', 'width', 'height', 'stack', 'front', 'alone', 'monitor', 'turnEvery'];

/** What a card is, leaving out where it sits. Equal strings mean the same card can stay on screen. */
export const cardIdentity = w => JSON.stringify(Object.fromEntries(Object.entries(w).filter(([k]) => !LAYOUT_KEYS.includes(k))));

/** Makes `card` hold exactly what `next` holds, keeping the object itself. */
export function become(card, next) {
    for (const k of Object.keys(card)) if (!(k in next)) delete card[k];
    return Object.assign(card, next);
}

/** The layout as text without which card of a stack is showing, so flipping a stack is not an edit. */
export const layoutText = json => {
    try { return JSON.stringify(JSON.parse(json).map(({ front: _front, ...w }) => w)); } catch { return json; }
};

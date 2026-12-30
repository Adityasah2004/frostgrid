// Pure grid maths for resizing and dropping cards. No Shell imports, so it can be tested on its own.

const hits = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
const inside = (r, cols, rows) => r.x >= 0 && r.y >= 0 && r.x + r.width <= cols && r.y + r.height <= rows;
const rectOf = w => ({ id: w.id, x: w.x, y: w.y, width: w.width, height: w.height });

/** The free cell nearest to where the card is held, or null when the grid is full. */
export function nearestFreeSpot(others, rect, cols, rows) {
    let best = null;
    let bestDistance = Infinity;
    for (let y = 0; y <= rows - rect.height; y++) {
        for (let x = 0; x <= cols - rect.width; x++) {
            const distance = (x - rect.x) ** 2 + (y - rect.y) ** 2;
            if (distance >= bestDistance) continue;
            const spot = { ...rect, x, y };
            if (others.some(o => hits(spot, o))) continue;
            best = spot;
            bestDistance = distance;
        }
    }
    return best;
}

/**
 * Places `target` and moves whatever it covers out of the way, pushing each card
 * the shorter way (right or down) and on through its neighbours. Returns a map of
 * id -> {x, y} for the cards that moved, or null when there is no room.
 */
export function pushAside(widgets, target, cols, rows) {
    if (!inside(target, cols, rows)) return null;
    const rects = new Map(widgets.filter(w => w.id !== target.id).map(w => [w.id, rectOf(w)]));
    const start = new Map([...rects].map(([id, r]) => [id, { x: r.x, y: r.y }]));
    const queue = [{ rect: target, way: null }];
    for (let steps = 0; queue.length > 0; steps++) {
        if (steps > 400) return null;
        const { rect, way } = queue.shift();
        for (const other of rects.values()) {
            if (other.id === rect.id || !hits(rect, other)) continue;
            const right = rect.x + rect.width - other.x;
            const down = rect.y + rect.height - other.y;
            const go = way ?? (down <= right ? 'down' : 'right');
            const moved = go === 'down' ? { ...other, y: other.y + down } : { ...other, x: other.x + right };
            if (inside(moved, cols, rows)) {
                rects.set(other.id, moved);
                queue.push({ rect: moved, way: go });
                continue;
            }
            const rest = [target, ...[...rects.values()].filter(r => r.id !== other.id)];
            const spot = nearestFreeSpot(rest, other, cols, rows);
            if (!spot) return null;
            rects.set(other.id, spot);
        }
    }
    const all = [target, ...rects.values()];
    for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++)
            if (hits(all[i], all[j])) return null;
    }
    const moves = new Map();
    for (const [id, r] of rects) {
        const from = start.get(id);
        if (from.x !== r.x || from.y !== r.y) moves.set(id, { x: r.x, y: r.y });
    }
    return moves;
}

/** Resizes a card as close to the wanted size as the grid allows. */
export function planResize(widgets, widget, wantCols, wantRows, cols, rows, min = { minCols: 2, minRows: 2 }) {
    const maxW = Math.max(min.minCols, Math.min(wantCols, cols - widget.x));
    const maxH = Math.max(min.minRows, Math.min(wantRows, rows - widget.y));
    const sizes = [];
    for (let w = min.minCols; w <= maxW; w++)
        for (let h = min.minRows; h <= maxH; h++) sizes.push([w, h]);
    sizes.sort((a, b) => (maxW - a[0] + maxH - a[1]) - (maxW - b[0] + maxH - b[1]));
    for (const [width, height] of sizes) {
        const rect = { id: widget.id, x: widget.x, y: widget.y, width, height };
        const moves = pushAside(widgets, rect, cols, rows);
        if (moves) return { rect, moves };
    }
    return null;
}

const edges = r => ({ x: [r.x, r.x + r.width / 2, r.x + r.width], y: [r.y, r.y + r.height / 2, r.y + r.height] });

/**
 * Lines where a card being placed lines up with others: its left, middle or right with
 * theirs, and the same for top to bottom. `at`, `from` and `to` are in cells; `side` is
 * 0, 0.5 or 1, for where on the card the line runs.
 */
export function alignments(rect, others) {
    const mine = edges(rect);
    const lines = new Map();
    for (const o of others) {
        const theirs = edges(o);
        for (const axis of ['x', 'y']) {
            const [start, size] = axis === 'x' ? ['y', 'height'] : ['x', 'width'];
            for (const i of [0, 1, 2]) {
                if (mine[axis][i] !== theirs[axis][i]) continue;
                const key = `${axis}${i}`;
                const line = lines.get(key) ?? { axis, side: i / 2, at: mine[axis][i], from: rect[start], to: rect[start] + rect[size] };
                line.from = Math.min(line.from, o[start]);
                line.to = Math.max(line.to, o[start] + o[size]);
                lines.set(key, line);
            }
        }
    }
    // Two cards of one width share a middle whenever they share both sides; one line fewer says the same.
    for (const axis of ['x', 'y']) if (lines.has(`${axis}0`) && lines.has(`${axis}2`)) lines.delete(`${axis}1`);
    return [...lines.values()];
}

/**
 * Closes the gaps between cards without rearranging them: cards on the left pull up and
 * left, cards on the right pull up and right, and cards in the middle are centred.
 * Returns id -> {x, y} for the cards that move.
 */
export function tidy(widgets, cols, rows) {
    const cards = widgets.map(rectOf);
    const middle = r => r.x + r.width / 2;
    const groups = { left: [], centre: [], right: [] };
    for (const r of cards) {
        const off = middle(r) - cols / 2;
        groups[Math.abs(off) <= cols * 0.12 ? 'centre' : off < 0 ? 'left' : 'right'].push(r);
    }
    const clear = (r, all) => inside(r, cols, rows) && !all.some(o => o.id !== r.id && hits(r, o));
    const slide = (r, dx, dy, limit) => {
        let moved = false;
        while (!limit(r)) {
            const next = { ...r, x: r.x + dx, y: r.y + dy };
            if (!clear(next, cards)) break;
            Object.assign(r, next);
            moved = true;
        }
        return moved;
    };
    for (const r of groups.centre) {
        const next = { ...r, x: Math.round((cols - r.width) / 2) };
        if (clear(next, cards)) r.x = next.x;
    }
    const settle = (group, dx) => {
        if (group.length === 0) return;
        const top = Math.min(...group.map(r => r.y));
        const edge = dx < 0 ? Math.min(...group.map(r => r.x)) : Math.max(...group.map(r => r.x + r.width));
        const atEdge = r => dx < 0 ? r.x <= edge : r.x + r.width >= edge;
        for (let round = 0, moved = true; moved && round < 60; round++) {
            moved = false;
            group.sort((a, b) => a.y - b.y || (a.x - b.x) * -dx);
            for (const r of group) moved = slide(r, 0, -1, c => c.y <= top) || moved;
            for (const r of group) moved = slide(r, dx, 0, atEdge) || moved;
        }
    };
    settle(groups.left, -1);
    settle(groups.right, 1);
    const moves = new Map();
    cards.forEach((r, i) => { if (r.x !== widgets[i].x || r.y !== widgets[i].y) moves.set(r.id, { x: r.x, y: r.y }); });
    return moves;
}

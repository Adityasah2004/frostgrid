import { CARDS, icon } from './cards.js';
import { tickDemos } from './demos.js';
import { alignments, nearestFreeSpot, planResize, pushAside, tidy } from './layoutPlanner.js';
import { Spring, Track, calm, project, run, soften } from './spring.js';

const $ = id => document.getElementById(id);
const desktop = $('desktop'), board = $('cards');
const WIDE = { cols: 36, rows: 14 };
const STORE = 'frostgrid-demo-2';
const STACK_HOLD = 500, UNDO_LIMIT = 40, PICTURE = [2400, 1500];
// `accent` is for the cards. `page` and `night` are for buttons on the page, in light and dark mode.
const WALLPAPERS = {
    glacier: { name: 'Glacier', accent: '#8fdcdf', page: '#0b6078', night: '#8fdcdf' },
    dawn: { name: 'Dawn', accent: '#ffa58c', page: '#8c3a78', night: '#ffa58c' },
    ember: { name: 'Ember', accent: '#ffb65c', page: '#a83a26', night: '#ffb65c' },
    graphite: { name: 'Graphite', accent: '#d5dae2', page: '#3a424d', night: '#d5dae2' },
};
// The same choices as the extension's style menu.
const CARD_COLORS = ['#1c1c1e', '#f2f2f7', '#7a1f2b', '#7a4a12', '#1f5a3a', '#12566a', '#1f3f8a', '#4b2a85', '#7d2a5c'];
const ACCENTS = ['#ff453a', '#ff9f0a', '#ffd60a', '#30d158', '#40c8e0', '#409cff', '#bf5af2', '#ff6482', '#ffffff'];
const TRY = [['move', 'Throw a card'], ['resize', "Pull a card's corner"], ['stack', 'Hold one card over another'], ['style', 'Right-click to restyle one'], ['add', 'Drag in a new card'], ['layout', 'Switch to another layout']];

let cell = 40, cols = 36, rows = 14, wide = true, width = 0, height = 0;
let state = null, past = [], future = [], drag = null;
const nodes = new Map();

// ---- Layouts -------------------------------------------------------------------------

let made = 0;
const card = (type, x, y, w, h, data = {}) => ({ id: `${type}-${Date.now().toString(36)}-${made++}`, type, x, y, width: w, height: h, data });

/** Cards are given for a 44 column desktop: 'l' counts from the left edge, 'r' from the right, 'c' from the middle. */
function starters() {
    const at = (side, x, w) => side === 'l' ? x : side === 'r' ? cols - x - w : Math.round((cols - w) / 2) + x;
    const list = {
        Everyday: [['mond', 'c', 0, 0, 16, 5], ['todo', 'l', 0, 0, 8, 7, { title: 'Things to try', items: TRY.map(([key, text]) => ({ key, text })) }], ['weather', 'l', 0, 7, 8, 5], ['music', 'r', 0, 0, 8, 4], ['moon', 'r', 0, 4, 8, 4], ['rings', 'r', 4, 8, 4, 4], ['battery', 'r', 0, 8, 4, 4]],
        Focus: [['timer', 'c', 0, 1, 8, 8], ['notes', 'l', 0, 0, 8, 6], ['upnext', 'l', 0, 6, 8, 5], ['calendar', 'r', 0, 0, 8, 7], ['controls', 'r', 0, 7, 8, 3]],
        Evening: [['analog', 'c', 0, 0, 7, 7], ['lyrics', 'c', 0, 7, 10, 5], ['moon', 'l', 0, 0, 8, 8], ['quotes', 'l', 0, 8, 8, 4], ['music', 'r', 0, 0, 8, 4], ['world', 'r', 0, 4, 8, 5], ['controls', 'r', 0, 9, 8, 3]],
    };
    return Object.entries(list).map(([name, cards]) => {
        if (wide) return { name, cards: cards.map(([type, side, x, y, w, h, data]) => card(type, at(side, x, w), y, w, h, data)) };
        const placed = [];
        for (const [type, , , , w0, h0, data] of cards) {
            const full = type === 'mond' || (cols < 14 && w0 > 6);
            const w = full ? cols : cols < 14 ? cols / 2 : w0;
            const h = type === 'mond' ? Math.round(cols * 0.36) : cols < 14 && w0 === 4 ? w : type === 'analog' && full ? cols : h0;
            placed.push(firstFit(placed, card(type, 0, 0, w, h, data)));
        }
        return { name, cards: placed };
    });
}

/** The first free place reading left to right, top to bottom. */
function firstFit(others, rect) {
    const apart = (a, b) => a.x >= b.x + b.width || b.x >= a.x + a.width || a.y >= b.y + b.height || b.y >= a.y + a.height;
    for (let y = 0; ; y++)
        for (let x = 0; x <= cols - rect.width; x++)
            if (others.every(o => apart({ ...rect, x, y }, o))) return { ...rect, x, y };
}

const fresh = () => ({ layouts: starters(), active: 0, cols, wallpaper: 'glacier', glass: true, tint: true, lock: false, lines: false });
const live = () => state.layouts[state.active].cards;
const key = () => `${STORE}-${wide ? 'wide' : cols}`;
const setCards = cards => { state.layouts[state.active].cards = cards; };
/** One card for each spot: single cards and the front card of each stack. */
const shown = () => live().filter(c => !c.stack || c.front);

function store() {
    try { localStorage.setItem(key(), JSON.stringify(state)); } catch { /* Private windows may refuse. The demo works without it. */ }
}

function load() {
    try {
        const saved = JSON.parse(localStorage.getItem(key()));
        if (saved?.layouts?.every(l => l.cards.every(c => CARDS[c.type]))) { state = saved; refit(); return; }
    } catch { /* Unreadable: start again. */ }
    state = fresh();
}

/** Keeps cards near the edge they were near when the desktop changes size. */
function refit() {
    const by = cols - state.cols;
    state.cols = cols;
    if (!by && live().every(c => c.y + c.height <= rows)) return;
    for (const layout of state.layouts) {
        const placed = [];
        for (const c of layout.cards.filter(c => !c.stack || c.front)) {
            const middle = c.x + c.width / 2 - (cols - by) / 2;
            const x = c.x + (Math.abs(middle) <= cols * 0.12 ? Math.round(by / 2) : middle > 0 ? by : 0);
            const want = { ...c, width: Math.min(c.width, cols), height: wide ? Math.min(c.height, rows) : c.height, x: Math.max(0, Math.min(x, cols - Math.min(c.width, cols))) };
            const spot = nearestFreeSpot(placed, want, cols, wide ? rows : Math.max(rows, c.y + c.height + 30)) ?? want;
            placed.push(spot);
            for (const member of layout.cards.filter(m => m.id === c.id || (c.stack && m.stack === c.stack)))
                Object.assign(member, { x: spot.x, y: spot.y, width: spot.width, height: spot.height });
        }
    }
}

function clear() {
    nodes.forEach(n => n.el.remove());
    nodes.clear();
}

function snapshot() { return JSON.stringify(live()); }

/** Remembers the cards as they are, so the next change can be undone. */
function remember() {
    past.push(snapshot());
    if (past.length > UNDO_LIMIT) past.shift();
    future = [];
}

function step(from, to) {
    if (!from.length) return;
    to.push(snapshot());
    setCards(JSON.parse(from.pop()));
    // The cards are made again from the saved text, and move from where they are now.
    const was = new Map([...nodes].map(([id, n]) => [id, n.springs.map(s => s.value)]));
    clear();
    (state.tried ?? []).forEach(tick);
    for (const c of shown()) {
        if (!was.has(c.id)) continue;
        const node = build(c);
        node.springs.forEach((s, i) => s.set(was.get(c.id)[i]));
        node.drawn = true;
    }
    sync();
}

// ---- Drawing cards -------------------------------------------------------------------

function toast(text) {
    const node = $('toast');
    node.textContent = text;
    node.classList.add('on');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.remove('on'), 2600);
}
const say = text => { $('said').textContent = ''; requestAnimationFrame(() => { $('said').textContent = text; }); };

/** Ticks off a line in "Things to try". Undo does not untick it. */
function done(what) {
    state.tried = [...new Set([...state.tried ?? [], what])];
    tick(what);
}

function tick(what) {
    for (const layout of state.layouts) for (const c of layout.cards) {
        const item = c.data.items?.find(i => i.key === what && !i.done);
        if (!item) continue;
        item.done = true;
        nodes.get(c.id)?.el.querySelector('.face').repaint?.();
        store();
    }
}

function paintStyle(node, c) {
    const s = c.style ?? {};
    const el = node.el;
    const light = s.color === '#f2f2f7';
    el.style.setProperty('--tint', s.color ?? '#1c1c1e');
    el.style.setProperty('--alpha', `${s.alpha ?? (state.glass ? 46 : 90)}%`);
    el.style.setProperty('--r', `${s.radius ?? 22}px`);
    el.style.setProperty('--ink', light ? '#16202a' : '#fff');
    if (s.accent) el.style.setProperty('--accent', s.accent); else el.style.removeProperty('--accent');
}

/** Sends a card to its cells on springs. `jump` puts it there at once. */
function place(node, r, { jump = false, velocity = [], damping = 1 } = {}) {
    const goal = [r.x * cell, r.y * cell, r.width * cell, r.height * cell];
    if (jump || !node.drawn) { node.springs.forEach((s, i) => s.set(goal[i])); node.drawn = true; draw(node); return; }
    node.springs.forEach((s, i) => { if (s.target !== goal[i] || s.value !== goal[i]) s.to(goal[i], { velocity: velocity[i], damping: i < 2 ? damping : 1 }); });
    run(node, node.springs, () => draw(node));
}

function draw(node) {
    const [x, y, w, h] = node.springs.map(s => s.value);
    node.el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    node.el.style.width = `${w}px`;
    node.el.style.height = `${h}px`;
    // The blurred picture stays still while the card moves over it.
    node.glass.style.transform = `translate3d(${-x - board.offsetLeft - 5}px, ${-y - board.offsetTop - 5}px, 0)`;
}

function build(c) {
    const kind = CARDS[c.type];
    const el = document.createElement('article');
    el.className = `card is-${c.type}${kind.bare ? ' bare' : ''}`;
    el.dataset.id = c.id;
    el.setAttribute('aria-label', kind.name);
    el.innerHTML = '<div class="pane"><div class="glass"><i></i></div><div class="tint"></div><div class="face"></div></div>';
    const grip = document.createElement('button');
    grip.type = 'button';
    grip.className = 'grip';
    grip.setAttribute('aria-label', `${kind.name} card. Arrow keys move it, Shift and arrow keys resize it, Enter opens its menu.`);
    const corner = document.createElement('span');
    corner.className = 'corner';
    const dots = document.createElement('div');
    dots.className = 'dots';
    el.append(grip, corner, dots);
    const node = { el, glass: el.querySelector('.glass i'), dots, type: c.type, springs: [0, 0, 0, 0].map(v => new Spring(v)) };
    nodes.set(c.id, node);
    board.append(el);
    node.tick = kind.draw(el.querySelector('.face'), { id: c.id, data: c.data, save: store, toast, dim: v => { $('dim').style.opacity = 1 - v; } });
    return node;
}

function sync({ added, thrown, jump } = {}) {
    const visible = shown();
    const keep = new Set(visible.map(c => c.id));
    for (const [id, node] of nodes) {
        if (keep.has(id)) continue;
        nodes.delete(id);
        node.el.inert = true;
        // Leaving is quicker than arriving.
        if (calm.matches || jump) node.el.remove();
        else node.el.querySelector('.pane').animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(.94)', opacity: 0 }], { duration: 130, easing: 'ease-out', fill: 'forwards' }).onfinish = () => node.el.remove();
    }
    fitHeight();
    for (const c of visible) {
        const node = nodes.get(c.id) ?? build(c);
        place(node, c, thrown?.id === c.id ? thrown : { jump });
        paintStyle(node, c);
        const mates = c.stack ? live().filter(m => m.stack === c.stack) : [];
        node.dots.innerHTML = mates.map(m => `<i class="${m.id === c.id ? 'on' : ''}"></i>`).join('');
        node.el.classList.toggle('stacked', mates.length > 1);
        if (added === c.id && !calm.matches) node.el.querySelector('.pane').animate([{ transform: 'scale(.92)', opacity: 0, filter: 'blur(8px)' }, { transform: 'none', opacity: 1, filter: 'none' }], { duration: 260, easing: 'cubic-bezier(.23,1,.32,1)' });
    }
    const light = live().find(c => c.type === 'controls')?.data.light ?? 100;
    $('dim').style.opacity = 1 - light / 100;
    $('undo').disabled = !past.length;
    store();
}

/** On narrow screens the desktop is as tall as its cards need. */
function fitHeight() {
    if (wide) return;
    rows = Math.max(...live().map(c => c.y + c.height), 6) + 2;
    const h = rows * cell + 100;
    if (Math.abs(h - height) < 2) return;
    height = h;
    desktop.style.height = `${h}px`;
    fitPicture();
}

const isFull = () => desktop.classList.contains('full');

function measure() {
    desktop.style.height = '';
    width = desktop.clientWidth;
    wide = width >= 940;
    if (wide) {
        height = desktop.clientHeight;
        cell = Math.max(22, Math.min((width - 28) / WIDE.cols, (height - 104) / WIDE.rows, 60));
        cols = Math.floor((width - 28) / cell);
        rows = Math.floor((height - 100) / cell);
    } else {
        cols = width < 640 ? 10 : 20;
        cell = (width - 16) / cols;
        height = 0;
    }
    desktop.style.setProperty('--c', `${cell}px`);
    board.style.width = `${cols * cell}px`;
    board.style.height = `${rows * cell}px`;
    board.style.left = `${(width - cols * cell) / 2}px`;
    if (wide) fitPicture();
}

/** Works out the size of the wallpaper once, so the glass can show the exact part behind each card. */
function fitPicture() {
    const scale = Math.max(width / PICTURE[0], height / PICTURE[1]);
    const [w, h] = PICTURE.map(n => n * scale);
    desktop.style.setProperty('--paper-size', `${w}px ${h}px`);
    desktop.style.setProperty('--paper-at', `${(width - w) / 2}px ${(height - h) / 2}px`);
    desktop.style.setProperty('--desk-w', `${width}px`);
    desktop.style.setProperty('--desk-h', `${height}px`);
}

function looks() {
    desktop.classList.toggle('no-glass', !state.glass);
    desktop.classList.toggle('lines', state.lines);
    desktop.classList.toggle('locked', state.lock);
    const paper = WALLPAPERS[state.wallpaper], root = document.documentElement.style;
    // The whole page takes its colours from the wallpaper.
    root.setProperty('--paper', `url(${new URL(`img/wall/${state.wallpaper}.webp`, import.meta.url)})`);
    root.setProperty('--soft', `url(${new URL(`img/wall/${state.wallpaper}-soft.webp`, import.meta.url)})`);
    root.setProperty('--page', paper.page);
    root.setProperty('--night', paper.night);
    root.setProperty('--lamp', paper.accent);
    desktop.style.setProperty('--accent', state.tint ? paper.accent : '#8ec8ff');
    for (const c of shown()) if (nodes.has(c.id)) paintStyle(nodes.get(c.id), c);
    $('layout-name').textContent = state.layouts[state.active].name;
    store();
}

// ---- Changing cards ------------------------------------------------------------------

const find = id => live().find(c => c.id === id);
/** Writes a place to a card and to every card stacked with it. */
function put(c, r) {
    for (const m of c.stack ? live().filter(m => m.stack === c.stack) : [c]) Object.assign(m, { x: r.x, y: r.y, width: r.width ?? c.width, height: r.height ?? c.height });
}
const applyMoves = moves => moves.forEach((to, id) => put(find(id), to));
const others = c => shown().filter(o => o.id !== c.id);
const room = () => wide ? rows : rows + 30;

function dropAt(c, x, y) {
    const rect = { id: c.id, x: Math.max(0, Math.min(x, cols - c.width)), y: Math.max(0, Math.min(y, room() - c.height)), width: c.width, height: c.height };
    const moves = pushAside(shown(), rect, cols, room());
    const spot = moves ? rect : nearestFreeSpot(others(c), rect, cols, room());
    if (!spot || (spot.x === c.x && spot.y === c.y)) return false;
    remember();
    if (moves) applyMoves(moves);
    put(c, spot);
    done('move');
    return true;
}

function resize(c, w, h) {
    const min = c.type === 'mond' ? { minCols: 8, minRows: 3 } : { minCols: 3, minRows: 3 };
    return planResize(shown(), c, w, h, cols, room(), min);
}

function resizeTo(c, w, h) {
    const plan = resize(c, w, h);
    if (!plan || (plan.rect.width === c.width && plan.rect.height === c.height)) return false;
    remember();
    applyMoves(plan.moves);
    put(c, plan.rect);
    done('resize');
    sync();
    return true;
}

function stackOn(c, target) {
    const id = target.stack ?? `s${Date.now()}${made++}`;
    const moving = c.stack ? live().filter(m => m.stack === c.stack) : [c];
    target.stack = id;
    live().filter(m => m.stack === id).forEach(m => { m.front = false; });
    for (const m of moving) Object.assign(m, { stack: id, front: m === c, x: target.x, y: target.y, width: target.width, height: target.height });
    done('stack');
    toast('Stacked. Scroll over the stack to turn it.');
}

function turn(c, by) {
    const mates = live().filter(m => m.stack === c.stack);
    const next = mates[(mates.indexOf(c) + by + mates.length) % mates.length];
    if (!c.stack || next === c) return;
    c.front = false;
    next.front = true;
    const focused = document.activeElement?.closest('.card')?.dataset.id === c.id;
    sync();
    const { el } = nodes.get(next.id);
    if (focused) el.querySelector('.grip').focus({ preventScroll: true });
    if (!calm.matches) el.querySelector('.face').animate([{ transform: `translateY(${by * 40}%) scale(.94)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 280, easing: 'cubic-bezier(.23,1,.32,1)' });
}

function unstack(c) {
    remember();
    const mates = live().filter(m => m.stack === c.stack && m !== c);
    delete c.stack;
    delete c.front;
    if (mates.length === 1) { delete mates[0].stack; delete mates[0].front; } else mates[0].front = true;
    const spot = nearestFreeSpot(others(c), c, cols, room());
    if (spot) put(c, spot);
    sync();
}

function remove(c) {
    remember();
    const mates = c.stack ? live().filter(m => m.stack === c.stack && m !== c) : [];
    if (mates.length === 1) { delete mates[0].stack; delete mates[0].front; } else if (mates.length) mates[0].front = true;
    setCards(live().filter(m => m !== c));
    sync();
    toast(`${CARDS[c.type].name} removed. Undo brings it back.`);
}

function newCard(type) {
    const [w, h] = CARDS[type].sizes[type === 'time' || type === 'storage' || type === 'countdown' ? 0 : 1];
    return card(type, 0, 0, Math.min(w, cols), Math.min(h, wide ? rows : h));
}

function add(type) {
    const c = newCard(type);
    const start = { ...c, x: Math.round((cols - c.width) / 2), y: wide ? Math.round((rows - c.height) / 2) : 0 };
    let spot = wide ? nearestFreeSpot(shown(), start, cols, rows) : firstFit(shown(), c);
    if (!spot) {
        [c.width, c.height] = CARDS[type].sizes[0];
        spot = nearestFreeSpot(shown(), { ...start, width: c.width, height: c.height }, cols, rows);
    }
    if (!spot) { toast('The desktop is full. Remove a card or stack two.'); return; }
    remember();
    Object.assign(c, { x: spot.x, y: spot.y });
    live().push(c);
    done('add');
    sync({ added: c.id });
    say(`${CARDS[type].name} added`);
    const { el } = nodes.get(c.id);
    if (!wide) el.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
    el.querySelector('.grip').focus({ preventScroll: true });
}

function tidyUp() {
    const moves = tidy(shown(), cols, rows);
    if (!moves.size) { toast('Already tidy'); return; }
    remember();
    applyMoves(moves);
    sync();
}

function useLayout(n) {
    if (n === state.active) return;
    state.active = n;
    past = [];
    future = [];
    done('layout');
    sync();
    looks();
    say(`${state.layouts[n].name} layout`);
}

function useWallpaper(id) {
    if (id === state.wallpaper) return;
    // The old picture fades out over the new one.
    const old = $('old-paper');
    old.style.backgroundImage = getComputedStyle($('wallpaper')).backgroundImage;
    old.getAnimations().forEach(a => a.cancel());
    old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease' });
    state.wallpaper = id;
    looks();
}

// ---- Pointer -------------------------------------------------------------------------

const CONTROLS = 'button:not(.grip), input, textarea, select, a, label, form';

function lines(rect, c) {
    $('guides').innerHTML = alignments(rect, others(c)).map(l => l.axis === 'x'
        ? `<i style="left:${l.at * cell}px;top:${l.from * cell}px;height:${(l.to - l.from) * cell}px;width:1px"></i>`
        : `<i style="top:${l.at * cell}px;left:${l.from * cell}px;width:${(l.to - l.from) * cell}px;height:1px"></i>`).join('');
}

function ghost(r) {
    const g = $('ghost');
    g.hidden = !r;
    if (r) Object.assign(g.style, { translate: `${r.x * cell}px ${r.y * cell}px`, width: `${r.width * cell}px`, height: `${r.height * cell}px` });
}

board.addEventListener('pointerdown', e => {
    const el = e.target.closest('.card');
    if (!el || e.button !== 0 || drag) return;
    const grip = e.target.closest('.grip'), corner = e.target.closest('.corner');
    if (!grip && !corner && (e.pointerType !== 'mouse' || e.target.closest(CONTROLS))) return;
    if (state.lock) return;
    const c = find(el.dataset.id), node = nodes.get(c.id);
    // It is grabbed where it is on screen, even in the middle of a move.
    drag = { c, node, corner: Boolean(corner), id: e.pointerId, x: e.clientX, y: e.clientY + scrollY, from: node.springs.map(s => s.value), track: new Track(), before: snapshot(), on: false };
    drag.track.add(e);
});

function pickUp() {
    drag.on = true;
    drag.node.el.classList.add('held');
    desktop.classList.add('busy');
    getSelection()?.removeAllRanges();
}

addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.track.add(e);
    const dx = e.clientX - drag.x, dy = e.clientY + scrollY - drag.y, { c, node, from } = drag;
    if (!drag.on) {
        if (Math.hypot(dx, dy) < 4) return;
        pickUp();
    }
    const [x, y, w, h] = node.springs;
    if (drag.corner) {
        const wantW = from[2] + dx, wantH = from[3] + dy;
        const plan = resize(c, Math.round(wantW / cell), Math.round(wantH / cell));
        if (!plan) return;
        drag.plan = plan;
        // The card follows the pointer. Its neighbours move to where they would end up.
        w.set(soften(wantW, 3 * cell, (cols - c.x) * cell, cell * 4));
        h.set(soften(wantH, 3 * cell, (room() - c.y) * cell, cell * 4));
        draw(node);
        for (const o of others(c)) place(nodes.get(o.id), { ...o, ...plan.moves.get(o.id) });
        ghost(plan.rect);
        lines(plan.rect, c);
        return;
    }
    x.set(soften(from[0] + dx, 0, (cols - c.width) * cell, cell * 4));
    y.set(soften(from[1] + dy, 0, (room() - c.height) * cell, cell * 4));
    draw(node);
    const rect = cellsAt(c, x.value, y.value);
    const box = board.getBoundingClientRect(), px = (e.clientX - box.left) / cell, py = (e.clientY - box.top) / cell;
    const under = others(c).find(o => px > o.x && px < o.x + o.width && py > o.y && py < o.y + o.height);
    if (under !== drag.under) {
        nodes.get(drag.under?.id)?.el.classList.remove('takes');
        clearTimeout(drag.timer);
        drag.under = under;
        drag.stack = null;
        // Resting on a card offers to stack. Passing over it does not.
        if (under) drag.timer = setTimeout(() => { if (!drag) return; drag.stack = under; nodes.get(under.id).el.classList.add('takes'); ghost(null); $('guides').innerHTML = ''; }, STACK_HOLD);
    }
    if (!drag.stack) { ghost(rect); lines(rect, c); }
});

const cellsAt = (c, x, y) => ({ ...c, x: Math.max(0, Math.min(Math.round(x / cell), cols - c.width)), y: Math.max(0, Math.min(Math.round(y / cell), room() - c.height)) });

function endDrag(e) {
    if (!drag) return;
    const d = drag, { c, node } = d;
    drag = null;
    clearTimeout(d.timer);
    nodes.get(d.under?.id)?.el.classList.remove('takes');
    node.el.classList.remove('held');
    desktop.classList.remove('busy');
    $('guides').innerHTML = '';
    ghost(null);
    if (!d.on) { place(node, c); return; }
    addEventListener('click', ev => { ev.stopPropagation(); ev.preventDefault(); }, { capture: true, once: true, signal: AbortSignal.timeout(60) });
    if (!e) {
        if (d.isNew) setCards(live().filter(o => o !== c));
        sync();
        return;
    }
    const keep = () => { past.push(d.before); if (past.length > UNDO_LIMIT) past.shift(); future = []; };
    if (d.corner) {
        const [vx, vy] = d.track.speed(e);
        if (d.plan && (d.plan.rect.width !== c.width || d.plan.rect.height !== c.height)) {
            keep();
            applyMoves(d.plan.moves);
            put(c, d.plan.rect);
            done('resize');
        }
        sync({ thrown: { id: c.id, velocity: [0, 0, vx, vy] } });
        return;
    }
    if (d.stack) { keep(); stackOn(c, d.stack); if (d.isNew) done('add'); sync(); return; }
    // A throw lands where the card would have come to rest, and keeps the speed of the hand.
    const [vx, vy] = d.track.speed(e), fast = Math.hypot(vx, vy) > 300;
    const [x, y] = node.springs;
    const rect = cellsAt(c, x.value + (fast ? project(vx) : 0), y.value + (fast ? project(vy) : 0));
    const moves = pushAside(shown(), rect, cols, room());
    const spot = moves ? rect : nearestFreeSpot(others(c), rect, cols, room());
    if (!spot) {
        if (d.isNew) { setCards(live().filter(o => o !== c)); toast('The desktop is full. Remove a card or stack two.'); }
    } else if (d.isNew || spot.x !== c.x || spot.y !== c.y) {
        keep();
        if (moves) applyMoves(moves);
        put(c, spot);
        done(d.isNew ? 'add' : 'move');
    }
    sync({ thrown: { id: c.id, velocity: [vx, vy], damping: fast ? 0.8 : 1 } });
}
addEventListener('pointerup', e => { if (e.pointerId === drag?.id) endDrag(e); });
addEventListener('pointercancel', e => { if (e.pointerId === drag?.id) endDrag(null); });

let turned = 0;
board.addEventListener('wheel', e => {
    const c = find(e.target.closest('.stacked')?.dataset.id);
    if (!c || Math.abs(e.deltaY) < 4) return;
    const mates = live().filter(m => m.stack === c.stack), by = Math.sign(e.deltaY), at = mates.indexOf(c) + by;
    if (Date.now() - turned < 280) { e.preventDefault(); return; }
    // Past the last card the page scrolls on, so a stack never traps the wheel.
    if (at < 0 || at >= mates.length) return;
    e.preventDefault();
    turned = Date.now();
    turn(c, by);
}, { passive: false });

board.addEventListener('keydown', e => {
    if (!e.target.matches('.grip')) return;
    const way = { ArrowLeft: [-1, 0, 'left'], ArrowRight: [1, 0, 'right'], ArrowUp: [0, -1, 'up'], ArrowDown: [0, 1, 'down'] }[e.key];
    if (!way) return;
    e.preventDefault();
    nudge(find(e.target.closest('.card').dataset.id), way, e.shiftKey);
});

function nudge(c, [dx, dy, word], size) {
    if (state.lock) { toast('The layout is locked'); return; }
    if (size) { say(resizeTo(c, c.width + dx, c.height + dy) ? `${c.width} by ${c.height}` : 'No room'); return; }
    if (dropAt(c, c.x + dx, c.y + dy)) { sync({ jump: true }); say(`Moved ${word}`); } else say('No room');
}

// ---- Menus ---------------------------------------------------------------------------

/** Opens a panel at a point and lets it grow from there. */
function showAt(panel, x, y) {
    panel.hidden = false;
    const left = Math.max(8, Math.min(x, innerWidth - panel.offsetWidth - 8)), top = Math.max(8, Math.min(y, innerHeight - panel.offsetHeight - 8));
    Object.assign(panel.style, { left: `${left}px`, top: `${top}px`, transformOrigin: `${x - left}px ${y - top}px` });
}

const menu = $('menu');
let menuFrom = null;

function openMenu(items, x, y, label, from) {
    menuFrom = from ?? document.activeElement;
    menu.setAttribute('aria-label', label);
    menu.replaceChildren(...items.filter(Boolean).map(item => {
        if (item === '-') return document.createElement('hr');
        if (item.row) {
            const row = document.createElement('div');
            row.className = 'row';
            row.setAttribute('role', 'group');
            row.setAttribute('aria-label', item.label);
            row.innerHTML = `<span>${item.label}</span>`;
            for (const [html, name, run] of item.row) {
                const b = document.createElement('button');
                b.type = 'button';
                b.setAttribute('role', 'menuitem');
                b.setAttribute('aria-label', name);
                b.innerHTML = html;
                b.onclick = run;
                row.append(b);
            }
            return row;
        }
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', item.on === undefined ? 'menuitem' : 'menuitemcheckbox');
        if (item.on !== undefined) b.setAttribute('aria-checked', item.on);
        b.innerHTML = `<span>${item.label}</span>${item.on ? icon('check') : ''}`;
        b.onclick = () => { closeMenu(); item.run(); };
        return b;
    }));
    showAt(menu, x, y);
    menu.querySelector('button').focus({ preventScroll: true });
}

function closeMenu(refocus = true) {
    if (menu.hidden) return;
    menu.hidden = true;
    if (refocus && menuFrom?.isConnected) menuFrom.focus({ preventScroll: true });
}

menu.addEventListener('keydown', e => {
    const all = [...menu.querySelectorAll('button')], at = all.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); all[(to + all.length) % all.length].focus(); }
    if (e.key === 'Tab') closeMenu();
});
addEventListener('pointerdown', e => {
    if (!menu.contains(e.target)) closeMenu(false);
    if (!$('style').contains(e.target)) $('style').hidden = true;
    if (!$('pick').contains(e.target) && !e.target.closest('#wallpapers')) $('pick').hidden = true;
    if (sheet.classList.contains('open') && !sheet.contains(e.target) && !e.target.closest('[data-store], #menu')) openSheet(false);
}, true);
addEventListener('scroll', () => closeMenu(false), { passive: true });

function cardMenu(c, x, y, from) {
    const again = run => () => { run(); from?.isConnected && from.focus({ preventScroll: true }); };
    const move = (name, way) => [icon(name), `Move ${name}`, () => nudge(c, way)];
    const stacked = c.stack && live().filter(m => m.stack === c.stack).length > 1;
    openMenu([
        !state.lock && { label: 'Size', row: CARDS[c.type].sizes.map(([w, h], i) => [['S', 'M', 'L'][i], ['Small', 'Medium', 'Large'][i], again(() => { if (!resizeTo(c, Math.min(w, cols), h)) toast('No room for that size here'); })]) },
        !state.lock && { label: 'Move', row: [move('left', [-1, 0, 'left']), move('up', [0, -1, 'up']), move('down', [0, 1, 'down']), move('right', [1, 0, 'right'])] },
        !CARDS[c.type].bare && { label: 'Card style', run: () => openStyle(c, x, y) },
        stacked && '-',
        stacked && { label: 'Next card in stack', run: () => turn(c, 1) },
        stacked && { label: 'Take out of stack', run: () => unstack(c) },
        '-',
        { label: 'Remove', run: () => remove(c) },
    ], x, y, `${CARDS[c.type].name} menu`, from);
}

const flip = (what, after = looks) => () => { state[what] = !state[what]; after(); };
function desktopMenu(x, y) {
    openMenu([
        { label: 'Add a card', run: () => openSheet(true) },
        past.length && { label: 'Undo', run: () => step(past, future) },
        future.length && { label: 'Redo', run: () => step(future, past) },
        { label: 'Tidy up', run: tidyUp },
        '-',
        { label: 'Lock layout', on: state.lock, run: flip('lock') },
        { label: 'Frosted glass', on: state.glass, run: flip('glass') },
        { label: 'Wallpaper colours', on: state.tint, run: flip('tint') },
        { label: 'Grid lines', on: state.lines, run: flip('lines') },
        '-',
        { label: 'Start again', run: reset },
    ], x, y, 'Desktop menu');
}

desktop.addEventListener('contextmenu', e => {
    if (e.target.closest('input, textarea, #dock, #sheet')) return;
    e.preventDefault();
    const el = e.target.closest('.card');
    if (el) cardMenu(find(el.dataset.id), e.clientX, e.clientY, el.querySelector('.grip')); else desktopMenu(e.clientX, e.clientY);
});
board.addEventListener('click', e => {
    const grip = e.target.closest('.grip');
    if (grip) { const b = grip.getBoundingClientRect(); cardMenu(find(grip.closest('.card').dataset.id), b.left + b.width / 2, b.bottom + 4, grip); return; }
    const dots = e.target.closest('.dots');
    if (dots) turn(find(dots.closest('.card').dataset.id), 1);
});

function reset() {
    state = fresh();
    past = [];
    future = [];
    clear();
    sync({ jump: true });
    looks();
}

// ---- Style ---------------------------------------------------------------------------

function openStyle(c, x, y) {
    const box = $('style'), before = snapshot();
    let saved = false;
    const change = patch => {
        if (!saved) { past.push(before); future = []; saved = true; $('undo').disabled = false; }
        c.style = { ...c.style, ...patch };
        for (const [k, v] of Object.entries(c.style)) if (v === undefined) delete c.style[k];
        paintStyle(nodes.get(c.id), c);
        store();
        done('style');
    };
    const swatches = (label, list, prop) => `<fieldset><legend>${label}</legend>${list.map(v => `<button type="button" style="background:${v}" data-prop="${prop}" data-value="${v}" aria-label="${label} ${v}" aria-pressed="${c.style?.[prop] === v}"></button>`).join('')}</fieldset>`;
    box.innerHTML = `<header><b>${CARDS[c.type].name}</b><button type="button" class="round" data-close aria-label="Close">${icon('close')}</button></header>
        ${swatches('Card', CARD_COLORS, 'color')}${swatches('Accent', ACCENTS, 'accent')}
        <label>Transparency<input type="range" min="0" max="90" value="${100 - (c.style?.alpha ?? 46)}" data-range="alpha"></label>
        <label>Corners<input type="range" min="0" max="40" value="${c.style?.radius ?? 22}" data-range="radius"></label>
        <button type="button" class="pill" data-plain>Use the defaults</button>`;
    box.onclick = e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.prop) {
            change({ [b.dataset.prop]: b.dataset.value });
            box.querySelectorAll(`[data-prop=${b.dataset.prop}]`).forEach(o => o.setAttribute('aria-pressed', o === b));
        } else if ('plain' in b.dataset) { change({ color: undefined, accent: undefined, alpha: undefined, radius: undefined }); box.hidden = true; } else box.hidden = true;
        if (box.hidden) nodes.get(c.id)?.el.querySelector('.grip').focus({ preventScroll: true });
    };
    box.oninput = e => { const v = +e.target.value; change(e.target.dataset.range === 'alpha' ? { alpha: 100 - v } : { radius: v }); };
    box.hidden = false;
    const at = nodes.get(c.id).el.getBoundingClientRect(), right = at.right + 10 + box.offsetWidth < innerWidth;
    showAt(box, right ? at.right + 8 : at.left - box.offsetWidth - 8, Math.max(8, Math.min(at.top, innerHeight - box.offsetHeight - 8)));
    box.style.transformOrigin = right ? '0 30%' : '100% 30%';
    box.querySelector('button').focus({ preventScroll: true });
}

addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        if (drag) endDrag(null);
        else if (!menu.hidden) closeMenu();
        else if (!$('style').hidden || !$('pick').hidden) { $('style').hidden = true; $('pick').hidden = true; } else if (sheet.classList.contains('open')) openSheet(false);
        else if (isFull()) setFull(false);
        return;
    }
    if (e.target.closest('input, textarea')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) step(future, past); else step(past, future); }
});

// ---- Adding cards --------------------------------------------------------------------

const sheet = $('sheet'), shelf = $('shelf');

function fillShelf() {
    if (shelf.children.length) return;
    for (const isNew of [true, false]) {
        const group = document.createElement('section');
        group.innerHTML = `<h3>${isNew ? 'New in Frostgrid' : 'From Gridgets'}</h3><div></div>`;
        for (const [type, k] of Object.entries(CARDS).filter(([, k]) => Boolean(k.isNew) === isNew)) {
            const [w, h] = type === 'mond' ? [9, 4] : type === 'todo' || type === 'calendar' ? [5, 5] : k.sizes[0];
            const item = document.createElement('div');
            item.className = 'item';
            item.dataset.type = type;
            item.innerHTML = `<div class="sample" inert><div class="card free is-${type}${k.bare ? ' bare' : ''}" style="width:calc(${w} * var(--c));height:calc(${h} * var(--c))"><div class="pane"><div class="tint"></div><div class="face"></div></div></div></div><button type="button" aria-label="Add ${k.name}. ${k.about}" title="${k.about}">${k.name}</button>`;
            k.draw(item.querySelector('.face'), { id: `sample-${type}`, data: {}, save() {}, toast() {}, preview: true });
            group.lastChild.append(item);
        }
        shelf.append(group);
    }
}

function openSheet(open) {
    if (open) { fillShelf(); sheet.inert = false; sheet.getBoundingClientRect(); }
    sheet.classList.toggle('open', open);
    sheet.inert = !open;
    document.querySelectorAll('[data-store]').forEach(b => b.setAttribute('aria-expanded', open));
    if (open) $('close-sheet').focus({ preventScroll: true });
}

shelf.addEventListener('click', e => {
    const item = e.target.closest('.item');
    if (!item) return;
    openSheet(false);
    add(item.dataset.type);
});
$('close-sheet').onclick = () => { openSheet(false); $('add').focus({ preventScroll: true }); };
shelf.addEventListener('wheel', e => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    e.preventDefault();
    shelf.scrollLeft += e.deltaY;
}, { passive: false });

// Pulling a card out of the sheet puts it straight into the hand.
let pull = null;
shelf.addEventListener('pointerdown', e => {
    const item = e.target.closest('.item');
    if (item && e.button === 0 && !state.lock) pull = { item, id: e.pointerId, x: e.clientX, y: e.clientY };
});
addEventListener('pointermove', e => {
    if (!pull || e.pointerId !== pull.id) return;
    const dx = e.clientX - pull.x, dy = e.clientY - pull.y;
    if (e.pointerType === 'mouse' ? Math.hypot(dx, dy) < 6 : -dy < 10 || -dy < Math.abs(dx)) return;
    const c = newCard(pull.item.dataset.type), before = snapshot(), at = board.getBoundingClientRect();
    const from = [e.clientX - at.left - c.width * cell / 2, e.clientY - at.top - c.height * cell / 2];
    pull = null;
    Object.assign(c, cellsAt(c, ...from));
    live().push(c);
    const node = build(c);
    node.springs.forEach((s, i) => s.set([...from, c.width * cell, c.height * cell][i]));
    node.drawn = true;
    draw(node);
    paintStyle(node, c);
    drag = { c, node, id: e.pointerId, x: e.clientX, y: e.clientY + scrollY, from: node.springs.map(s => s.value), track: new Track(), before, isNew: true };
    drag.track.add(e);
    pickUp();
    openSheet(false);
});
addEventListener('pointerup', () => { pull = null; });
addEventListener('pointercancel', () => { pull = null; });

// ---- Full screen ---------------------------------------------------------------------

function setFull(on) {
    const change = () => {
        desktop.classList.toggle('full', on);
        document.documentElement.classList.toggle('covered', on);
        $('full').setAttribute('aria-pressed', on);
        $('full').setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen');
        remeasure();
    };
    if (document.startViewTransition && !calm.matches) document.startViewTransition(change); else change();
}

// ---- Buttons and page ----------------------------------------------------------------

const above = el => { const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top - 10]; };
/** Opens a panel over a dock button, growing up from it. */
function showAbove(panel, el) {
    panel.hidden = false;
    const [x, y] = above(el), left = Math.max(8, Math.min(x - panel.offsetWidth / 2, innerWidth - panel.offsetWidth - 8));
    Object.assign(panel.style, { left: `${left}px`, top: `${y - panel.offsetHeight}px`, transformOrigin: `${x - left}px 100%` });
}
$('layouts').onclick = e => {
    const b = e.currentTarget;
    openMenu(state.layouts.map((l, i) => ({ label: l.name, on: i === state.active, run: () => useLayout(i) })), 0, 0, 'Layouts', b);
    showAbove(menu, b);
};
$('tidy').onclick = tidyUp;
$('undo').onclick = () => step(past, future);
$('full').onclick = () => setFull(!isFull());
document.querySelectorAll('[data-store]').forEach(b => { b.onclick = () => openSheet(!sheet.classList.contains('open')); });
$('wallpapers').onclick = e => {
    const box = $('pick');
    if (!box.children.length) {
        box.append(...Object.entries(WALLPAPERS).map(([id, w]) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.id = id;
            b.innerHTML = `<i style="background-image:url(img/wall/${id}.webp)"></i>${w.name}`;
            b.onclick = () => { useWallpaper(id); mark(); };
            return b;
        }));
    }
    const mark = () => [...box.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.id === state.wallpaper));
    if (!box.hidden) { box.hidden = true; return; }
    mark();
    showAbove(box, e.currentTarget);
    box.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
};

document.querySelectorAll('[data-copy]').forEach(b => {
    b.onclick = async () => {
        try { await navigator.clipboard.writeText($(b.dataset.copy).textContent.trim()); b.textContent = 'Copied'; }
        catch { b.textContent = 'Select the text to copy it'; }
        setTimeout(() => { b.textContent = 'Copy'; }, 1800);
    };
});
document.querySelectorAll('[data-icon]').forEach(el => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)));

setInterval(() => { if (document.hidden) return; nodes.forEach(n => n.tick?.()); tickDemos(); }, 1000);

/** Fits the cards to a desktop that has changed size. Narrow and wide screens keep their own cards. */
function remeasure() {
    const was = wide, old = cols;
    measure();
    if (was !== wide || (!wide && old !== cols)) { clear(); past = []; future = []; load(); } else refit();
    sync({ jump: true });
    looks();
}
let resizing = 0;
addEventListener('resize', () => {
    clearTimeout(resizing);
    resizing = setTimeout(() => { if (desktop.clientWidth !== width || (wide && desktop.clientHeight !== height)) remeasure(); }, 100);
});

measure();
load();
sync({ jump: true });
looks();
document.documentElement.classList.add('ready');

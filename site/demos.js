// The four tiles under the desktop. Each one is a working part, not a picture.
import { CARDS } from './cards.js';
import { Spring, Track, calm, project, run } from './spring.js';

const $ = id => document.getElementById(id);
const live = [];

function makeCard(type, data = {}) {
    const el = document.createElement('div');
    el.className = `card free is-${type}${CARDS[type].bare ? ' bare' : ''}`;
    el.innerHTML = '<div class="pane"><div class="tint"></div><div class="face"></div></div>';
    const tick = CARDS[type].draw(el.querySelector('.face'), { id: `tile-${type}-${live.length}`, data, save() {}, toast() {}, preview: true });
    if (tick) live.push(tick);
    return el;
}
export const tickDemos = () => live.forEach(t => t());

/** A row of choices with one thumb that slides to the chosen one. */
export function segmented(box, onPick) {
    const thumb = document.createElement('i');
    box.prepend(thumb);
    const pick = b => {
        for (const o of box.querySelectorAll('button')) o.setAttribute('aria-pressed', o === b);
        thumb.style.width = `${b.offsetWidth}px`;
        thumb.style.translate = `${b.offsetLeft}px 0`;
    };
    box.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { pick(b); onPick(b.dataset.value); } });
    new ResizeObserver(() => pick(box.querySelector('[aria-pressed=true]'))).observe(box);
}

// ---- Shape ---------------------------------------------------------------------------

const SHAPES = { small: [4, 4], wide: [8, 4], tall: [4, 8], large: [9, 8] };
{
    const stage = $('shape-stage'), card = makeCard('moon');
    stage.append(card);
    let shape = 'wide';
    const w = new Spring(0), h = new Spring(0);
    const cell = () => Math.min(46, stage.clientWidth / 9.4, stage.clientHeight / 8.4);
    const draw = () => { card.style.width = `${w.value}px`; card.style.height = `${h.value}px`; };
    const go = jump => {
        const [cw, ch] = SHAPES[shape].map(n => n * cell());
        stage.style.setProperty('--c', `${cell()}px`);
        if (jump) { w.set(cw); h.set(ch); draw(); return; }
        w.to(cw, { response: 0.4 });
        h.to(ch, { response: 0.4 });
        run(card, [w, h], draw);
    };
    segmented($('shape'), v => { shape = v; go(); });
    new ResizeObserver(() => go(true)).observe(stage);
}

// ---- Stack ---------------------------------------------------------------------------

{
    const box = $('deck'), rail = document.createElement('div'), dots = $('deck-dots');
    const cards = ['weather', 'battery', 'calendar', 'habits'].map(t => makeCard(t));
    rail.className = 'rail';
    rail.append(...cards);
    box.append(rail);
    dots.innerHTML = cards.map(() => '<i></i>').join('');
    let at = 0, grab = null, turned = 0;
    const y = new Spring(0), tall = () => box.clientHeight;
    const draw = () => {
        rail.style.translate = `0 ${y.value}px`;
        cards.forEach((c, i) => {
            const off = Math.min(1, Math.abs(i * tall() + y.value) / tall());
            // Left unset at rest: any opacity would switch the blur behind the card off.
            c.style.scale = off > 0.01 ? 1 - off * 0.12 : '';
            c.style.opacity = off > 0.01 ? 1 - off * 0.5 : '';
        });
    };
    const show = (n, options) => {
        at = Math.max(0, Math.min(cards.length - 1, n));
        cards.forEach((c, i) => { c.inert = i !== at; });
        [...dots.children].forEach((d, i) => d.classList.toggle('on', i === at));
        box.setAttribute('aria-valuenow', at + 1);
        box.setAttribute('aria-valuetext', cards[at].className.match(/is-(\w+)/)[1]);
        y.to(-at * tall(), options);
        run(rail, [y], draw);
    };
    box.addEventListener('pointerdown', e => {
        if (e.button !== 0 || grab || e.target.closest('button')) return;
        box.setPointerCapture(e.pointerId);
        grab = { id: e.pointerId, y: e.clientY - y.value, track: new Track() };
        grab.track.add(e);
        y.set(y.value);
    });
    box.addEventListener('pointermove', e => {
        if (e.pointerId !== grab?.id) return;
        grab.track.add(e);
        const want = e.clientY - grab.y, low = -(cards.length - 1) * tall();
        y.set(want > 0 ? want * 0.35 : want < low ? low + (want - low) * 0.35 : want);
        draw();
    });
    const release = e => {
        if (e.pointerId !== grab?.id) return;
        const [, v] = grab.track.speed(e);
        grab = null;
        const to = Math.round(-(y.value + project(v)) / tall());
        show(Math.max(at - 1, Math.min(at + 1, to)), { velocity: v, damping: Math.abs(v) > 200 ? 0.82 : 1 });
    };
    box.addEventListener('pointerup', release);
    box.addEventListener('pointercancel', release);
    box.addEventListener('wheel', e => {
        const next = at + Math.sign(e.deltaY);
        if (Date.now() - turned < 340) { e.preventDefault(); return; }
        if (next < 0 || next >= cards.length || Math.abs(e.deltaY) < 4) return; // The page scrolls on past the ends.
        e.preventDefault();
        turned = Date.now();
        show(next);
    }, { passive: false });
    box.addEventListener('keydown', e => {
        const by = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (e.target !== box || !by) return;
        e.preventDefault();
        show(at + by);
        y.set(y.target);
        draw();
    });
    new ResizeObserver(() => { box.style.setProperty('--c', `${box.clientWidth / 8}px`); y.set(-at * tall()); draw(); }).observe(box);
    show(0);
}

// ---- Style ---------------------------------------------------------------------------

{
    const card = makeCard('music');
    $('style-stage').append(card);
    const paint = (color, accent) => {
        card.style.setProperty('--tint', color);
        card.style.setProperty('--accent', accent);
        card.style.setProperty('--ink', color === '#f2f2f7' ? '#16202a' : '#fff');
        card.style.setProperty('--alpha', color === '#1c1c1e' ? '46%' : '72%');
    };
    const list = [['#1c1c1e', '#ffffff', 'Graphite'], ['#f2f2f7', '#ff453a', 'White'], ['#7a1f2b', '#ffd60a', 'Red'], ['#1f5a3a', '#30d158', 'Green'], ['#1f3f8a', '#40c8e0', 'Blue'], ['#4b2a85', '#ff6482', 'Purple']];
    $('style-picks').innerHTML = list.map(([c, , name], i) => `<button type="button" style="--swatch:${c}" aria-label="${name}" aria-pressed="${i === 4}"></button>`).join('');
    $('style-picks').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        const all = [...$('style-picks').children];
        all.forEach(o => o.setAttribute('aria-pressed', o === b));
        paint(...list[all.indexOf(b)]);
    });
    paint(...list[4]);
}

// ---- Peek ----------------------------------------------------------------------------

{
    const stage = $('peek-stage'), button = $('peek');
    $('peek-cards').append(...['analog', 'upnext', 'rings'].map(t => makeCard(t)));
    const up = on => { stage.classList.toggle('up', on); button.setAttribute('aria-pressed', on); };
    let since = 0, was = false;
    const press = () => { was = stage.classList.contains('up'); since = performance.now(); up(true); };
    // A tap keeps the cards up, a hold drops them on release. The shortcut in GNOME works the same way.
    const release = () => { if (!since) return; const long = performance.now() - since > 300; since = 0; if (long || was) up(false); };
    button.addEventListener('pointerdown', e => { if (e.button === 0) { button.setPointerCapture(e.pointerId); press(); } });
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('contextmenu', e => e.preventDefault());
    button.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); press(); } if (e.key === 'Escape') up(false); });
    button.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(); } });
    new ResizeObserver(() => stage.style.setProperty('--c', `${Math.min(40, stage.clientWidth / 17.5)}px`)).observe(stage);
}

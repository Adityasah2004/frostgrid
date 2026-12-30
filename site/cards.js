// What is inside each card. Figures that a web page cannot read (battery, disk, weather) are samples.
const PATHS = {
    plus: 'M12 5v14M5 12h14', layouts: 'M4 5h7v14H4zM14 5h6v6h-6zM14 14h6v5h-6z', picture: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01',
    tidy: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', undo: 'M9 7 4 12l5 5M4 12h10a5 5 0 0 1 0 10h-2', window: 'M3 5h18v14H3zM3 9h18',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', play: 'M8 5v14l11-7z', pause: 'M8 5v14M16 5v14',
    full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', style: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-1-1.500 0-2.500 2.500-.5 4-.5a3 3 0 0 0 3-3A9 9 0 0 0 12 3zM7.500 12h.01M9.500 7.500h.01M14.500 7.500h.01', next: 'M6 5v14l9-7zM18 5v14', back: 'M18 5v14l-9-7zM6 5v14', laptop: 'M5 5h14v10H5zM3 19h18', headphones: 'M4 16v-3a8 8 0 0 1 16 0v3M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z',
    mouse: 'M12 3a5 5 0 0 1 5 5v8a5 5 0 0 1-10 0V8a5 5 0 0 1 5-5zM12 7v3', volume: 'M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19',
    left: 'm15 5-7 7 7 7', right: 'm9 5 7 7-7 7', up: 'm5 15 7-7 7 7', down: 'm5 9 7 7 7-7', pen: 'M4 20l1-4L16 5l3 3L8 19zM13 20h7', reset: 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5', close: 'M6 6l12 12M18 6 6 18', check: 'm5 12 5 5 9-10',
};
export const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`;
const esc = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const button = (name, label, attrs = '') => `<button type="button" class="round" aria-label="${label}" ${attrs}>${icon(name)}</button>`;
const time = (date, options = {}) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', ...options });
const day = (date, options) => date.toLocaleDateString([], options);
const two = n => String(n).padStart(2, '0');

const ring = (percent, color, r = 42, width = 9) => {
    const round = 2 * Math.PI * r;
    return `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${color}" stroke-opacity=".25" stroke-width="${width}"/>
        <circle class="arc" cx="50" cy="50" r="${r}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-dasharray="${round}" stroke-dashoffset="${round * (1 - percent / 100)}" transform="rotate(-90 50 50)"/>`;
};

// One player for the whole page: the music and lyrics cards follow the same song.
const SONGS = [
    { title: 'Slow Thaw', artist: 'North Window', art: 'linear-gradient(150deg,#ffb27a,#d9606a 55%,#3a2a5c)', words: ['Kettle on, the street is white', 'Someone left the hallway light', 'I drew a map upon the glass', 'And watched it run as hours passed', 'Slow thaw, slow thaw', 'Give the morning time to draw', 'Slow thaw, slow thaw', 'Leave your boots beside the door'] },
    { title: 'Harbour Lamps', artist: 'Fjordline', art: 'linear-gradient(200deg,#7fc6d6,#2c5f86 60%,#122a44)', words: ['Seven lamps along the pier', 'One for every quiet year', 'Boats come in without a sound', 'Tie the evening, wind it round', 'Harbour lamps, burn low', 'Tell me where the late boats go'] },
    { title: 'Paper Sun', artist: 'Mira Holt', art: 'radial-gradient(circle at 50% 60%,#ffe09a 0 22%,#ef7b5a 23% 48%,#5b2447 49%)', words: ['I cut a circle out of gold', 'And taped it up against the cold', 'Paper sun, stay a while', 'You are warmer than you know', 'Paper sun, paper sun', 'We will plant you in the snow'] },
];
const LINE_SECONDS = 4;
export const player = {
    index: 0, at: 0, playing: false, watchers: new Set(),
    get song() { return SONGS[this.index]; },
    get length() { return this.song.words.length * LINE_SECONDS; },
    tell() { this.watchers.forEach(w => w()); },
    toggle() { this.playing = !this.playing; this.tell(); },
    skip(by) { this.index = (this.index + by + SONGS.length) % SONGS.length; this.at = 0; this.tell(); },
};
setInterval(() => {
    if (!player.playing) return;
    player.at += 0.5;
    if (player.at >= player.length) player.skip(1);
    else player.tell();
}, 500);

// Timers keep running when a card is drawn again.
const running = new Map();
const clockFor = (id, make) => { if (!running.has(id)) running.set(id, make()); return running.get(id); };

const MONTH = 29.530588853, NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const MOONS = ['New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous', 'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent'];

function moonNow() {
    const phase = (((Date.now() - NEW_MOON) / 864e5 % MONTH + MONTH) % MONTH) / MONTH;
    const near = Math.round(phase * 4), exact = Math.abs(phase - near / 4) * MONTH < 1;
    const on = part => day(new Date(Date.now() + ((part - phase) * MONTH + MONTH) % MONTH * 864e5), { day: 'numeric', month: 'short' });
    return { phase, lit: (1 - Math.cos(phase * 2 * Math.PI)) / 2, name: MOONS[exact ? (near % 4) * 2 : Math.floor(phase * 4) * 2 + 1], full: on(0.5), dark: on(1) };
}

const QUOTES = [['Talk is cheap. Show me the code.', 'Linus Torvalds'], ['Simplicity is prerequisite for reliability.', 'Edsger W. Dijkstra'], ['Given enough eyeballs, all bugs are shallow.', 'Eric S. Raymond']];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const weekdayIndex = () => (new Date().getDay() + 6) % 7;

/** A graph line through samples from 0 to 1. */
const trace = values => `<svg class="trace" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="${values.map((v, i) => `${i * 100 / (values.length - 1)},${38 - v * 34}`).join(' ')}"/></svg>`;
const samples = (count, base, spread) => Array.from({ length: count }, () => Math.max(0, Math.min(1, base + (Math.random() - 0.5) * spread)));

/**
 * Every kind of card. `draw(face, ctx)` fills the card once and may return a function
 * that runs every second. ctx has the card's own `data`, `save()` and `toast(text)`.
 */
export const CARDS = {
    analog: { name: 'Analog clock', isNew: true, about: 'A clock face with a sweeping second hand.', sizes: [[4, 4], [6, 6], [8, 8]], draw(face) {
        const ticks = Array.from({ length: 60 }, (_, i) => `<line x1="50" y1="4" x2="50" y2="${i % 5 ? 7 : 11}" transform="rotate(${i * 6} 50 50)" stroke-width="${i % 5 ? 0.7 : 1.8}"/>`).join('');
        face.innerHTML = `<svg class="fill dial" viewBox="0 0 100 100" role="img" aria-label="Clock">${ticks}<line class="hour" x1="50" y1="55" x2="50" y2="27"/><line class="minute" x1="50" y1="56" x2="50" y2="14"/><g class="second" style="animation-delay:-${new Date().getSeconds() + new Date().getMilliseconds() / 1000}s"><line x1="50" y1="60" x2="50" y2="9"/><circle cx="50" cy="50" r="2.4"/></g></svg>`;
        const [hour, minute] = face.querySelectorAll('.hour,.minute');
        const tick = () => {
            const now = new Date(), m = now.getMinutes() + now.getSeconds() / 60;
            hour.setAttribute('transform', `rotate(${(now.getHours() % 12 + m / 60) * 30} 50 50)`);
            minute.setAttribute('transform', `rotate(${m * 6} 50 50)`);
        };
        tick();
        return tick;
    } },

    mond: { name: 'Mond', isNew: true, bare: true, about: 'Weekday, date and time straight on the wallpaper.', sizes: [[12, 4], [16, 5], [22, 7]], draw(face) {
        face.innerHTML = '<div class="mond"><b></b><span></span><span></span></div>';
        const [a, b, c] = face.firstChild.children;
        const tick = () => {
            const now = new Date();
            a.textContent = day(now, { weekday: 'long' }).toUpperCase();
            b.textContent = `${now.getDate()}  ${day(now, { month: 'long' })}, ${now.getFullYear()}.`.toUpperCase();
            c.textContent = `- ${time(now)} -`;
        };
        tick();
        return tick;
    } },

    battery: { name: 'Batteries', isNew: true, about: 'Rings for the laptop, headphones and other Bluetooth devices.', sizes: [[4, 4], [8, 4], [6, 6]], draw(face) {
        face.innerHTML = `<div class="devices">${[['laptop', 78, 'Laptop'], ['headphones', 54, 'Headphones'], ['mouse', 16, 'Mouse']].map(([kind, level, label]) =>
            `<div role="img" aria-label="${label} ${level}%"><svg viewBox="0 0 100 100">${ring(level, level < 20 ? '#ffd60a' : '#30d158')}<g transform="translate(29 29) scale(1.75)" class="glyph"><path d="${PATHS[kind]}"/></g></svg><span>${level}%</span></div>`).join('')}</div>`;
    } },

    rings: { name: 'Activity rings', isNew: true, about: 'Processor, memory and disk as three rings.', sizes: [[4, 4], [8, 4], [6, 6]], draw(face) {
        let cpu = 12;
        const paint = () => {
            const list = [['Processor', cpu, '#ff375f', 42], ['Memory', 53, '#30d158', 31], ['Disk', 79, '#0a84ff', 20]];
            face.innerHTML = `<div class="split"><svg viewBox="0 0 100 100" aria-hidden="true">${list.map(([, v, color, r]) => ring(v, color, r, 8)).join('')}</svg><dl>${list.map(([n, v, color]) => `<div><dt style="color:${color}">${n}</dt><dd>${v}%</dd></div>`).join('')}</dl></div>`;
        };
        paint();
        let beat = 0;
        return () => { if (++beat % 3) return; cpu = Math.round(6 + Math.random() * 30); paint(); };
    } },

    storage: { name: 'Storage', isNew: true, about: 'Free space here and on plugged-in drives.', sizes: [[4, 4], [8, 3], [8, 5]], draw(face) {
        face.innerHTML = '<div class="rows centre"><p><strong class="big">53 GB</strong> <small>free</small></p><div class="bar"><i style="width:79%"></i></div><small>of 254 GB</small></div>';
    } },

    upnext: { name: 'Up next', isNew: true, about: 'Your next events, with the time left.', sizes: [[4, 4], [8, 4], [8, 6]], draw(face) {
        const at = minutes => new Date(Math.ceil((Date.now() + minutes * 6e4) / 9e5) * 9e5);
        const list = [['Team meeting', at(20)], ['Water the plants', at(130)], ['Weekly review', at(300)]];
        const tick = () => {
            face.innerHTML = `<div class="rows"><header>Up next</header>${list.map(([name, when]) => {
                const left = Math.max(0, Math.round((when - Date.now()) / 6e4));
                return `<div class="event"><b>${name}</b><small>${time(when)}, in ${left < 60 ? `${left} min` : `${Math.floor(left / 60)} h ${left % 60} min`}</small></div>`;
            }).join('')}</div>`;
        };
        tick();
        let beat = 0;
        return () => { if (++beat % 30 === 0) tick(); };
    } },

    lyrics: { name: 'Lyrics', isNew: true, about: 'The words of the song that is playing, line by line.', sizes: [[8, 4], [8, 6], [10, 8]], draw(face) {
        const paint = () => {
            if (!face.isConnected && face.dataset.seen) { player.watchers.delete(paint); return; }
            const now = Math.floor(player.at / LINE_SECONDS);
            if (face.dataset.key === `${player.index}/${now}`) return;
            face.dataset.key = `${player.index}/${now}`;
            face.innerHTML = `<div class="lyrics">${[-1, 0, 1, 2].map(o => `<p class="${o === 0 ? 'now' : ''}">${esc(player.song.words[now + o] ?? '')}&nbsp;</p>`).join('')}</div>`;
        };
        paint();
        player.watchers.add(paint);
        return () => { face.dataset.seen = 1; };
    } },

    controls: { name: 'Volume and brightness', isNew: true, about: 'Two big sliders. Brightness dims this desktop.', sizes: [[8, 3], [8, 5], [10, 7]], draw(face, ctx) {
        ctx.data.volume ??= 45;
        ctx.data.light ??= 100;
        face.innerHTML = `<div class="sliders"><label>${icon('volume')}<input type="range" min="0" max="100" value="${ctx.data.volume}" aria-label="Volume"></label><label>${icon('sun')}<input type="range" min="20" max="100" value="${ctx.data.light}" aria-label="Brightness"></label></div>`;
        const [volume, light] = face.querySelectorAll('input');
        const show = input => input.style.setProperty('--at', `${(input.value - input.min) / (input.max - input.min) * 100}%`);
        [volume, light].forEach(show);
        volume.oninput = () => { ctx.data.volume = +volume.value; show(volume); };
        light.oninput = () => { ctx.data.light = +light.value; show(light); ctx.dim?.(light.value / 100); };
        volume.onchange = light.onchange = () => ctx.save();
    } },

    habits: { name: 'Habits', isNew: true, about: 'Tick off each day of the week and keep a streak.', sizes: [[8, 4], [8, 6], [10, 6]], draw(face, ctx) {
        const today = weekdayIndex();
        ctx.data.list ??= [['Read', [0, 1, 2, 3, 4, 5, 6].map(i => i < today)], ['Walk', [0, 1, 2, 3, 4, 5, 6].map(i => i < today && i % 3 !== 0)]];
        const streak = days => { let n = 0; for (let i = days[today] ? today : today - 1; i >= 0 && days[i]; i--) n++; return n; };
        const paint = () => {
            face.innerHTML = `<div class="rows"><header>Habits</header>${ctx.data.list.map(([name, days], r) => `<div class="habit"><span>${esc(name)}</span><small>${streak(days)} ${streak(days) === 1 ? 'day' : 'days'}</small><div>${days.map((on, i) => `<button type="button" data-at="${r},${i}" aria-pressed="${Boolean(on)}" ${i > today ? 'disabled' : ''} aria-label="${esc(name)}, ${DAYS[i]}">${DAYS[i][0]}</button>`).join('')}</div></div>`).join('')}</div>`;
        };
        paint();
        face.addEventListener('click', e => {
            const at = e.target.closest('[data-at]')?.dataset.at;
            if (!at) return;
            const [r, i] = at.split(',').map(Number);
            ctx.data.list[r][1][i] = !ctx.data.list[r][1][i];
            ctx.save();
            paint();
            face.querySelector(`[data-at="${at}"]`).focus();
        });
    } },

    timer: { name: 'Timer', isNew: true, about: 'Set the minutes and get a notification at the end.', sizes: [[4, 4], [5, 5], [7, 7]], draw(face, ctx) {
        const t = clockFor(ctx.id, () => ({ minutes: 5, left: 300, on: false, last: 0 }));
        face.innerHTML = `<div class="dialled"><svg viewBox="0 0 100 100" aria-hidden="true"></svg><div><output></output><p>${button('down', 'One minute less')}${button('play', 'Start')}${button('up', 'One minute more')}</p></div></div>`;
        const svg = face.querySelector('svg'), out = face.querySelector('output'), [less, go, more] = face.querySelectorAll('button');
        const paint = () => {
            svg.innerHTML = ring(t.left / (t.minutes * 60) * 100, 'var(--accent)', 46, 4);
            out.textContent = `${two(Math.floor(t.left / 60))}:${two(Math.floor(t.left % 60))}`;
            go.innerHTML = icon(t.on ? 'pause' : 'play');
            go.setAttribute('aria-label', t.on ? 'Pause' : 'Start');
        };
        const set = by => { t.minutes = Math.max(1, Math.min(99, t.minutes + by)); t.left = t.minutes * 60; paint(); };
        less.onclick = () => set(-1);
        more.onclick = () => set(1);
        go.onclick = () => { t.on = !t.on; t.last = Date.now(); paint(); };
        paint();
        return () => {
            if (!t.on) return;
            t.left -= (Date.now() - t.last) / 1000;
            t.last = Date.now();
            if (t.left <= 0) { t.on = false; t.left = t.minutes * 60; ctx.toast('Timer finished'); }
            paint();
        };
    } },

    stopwatch: { name: 'Stopwatch', isNew: true, about: 'Start, pause and reset.', sizes: [[4, 4], [5, 5], [7, 7]], draw(face, ctx) {
        const t = clockFor(ctx.id, () => ({ sum: 0, since: 0 }));
        face.innerHTML = `<div class="dialled"><svg viewBox="0 0 100 100" aria-hidden="true"></svg><div><output></output><p>${button('reset', 'Reset')}${button('play', 'Start')}</p></div></div>`;
        const svg = face.querySelector('svg'), out = face.querySelector('output'), [reset, go] = face.querySelectorAll('button');
        const paint = () => {
            const s = (t.sum + (t.since ? Date.now() - t.since : 0)) / 1000;
            out.textContent = `${two(Math.floor(s / 60))}:${two(Math.floor(s % 60))}`;
            svg.innerHTML = ring(s % 60 / 60 * 100, 'var(--accent)', 46, 4);
            go.innerHTML = icon(t.since ? 'pause' : 'play');
            go.setAttribute('aria-label', t.since ? 'Pause' : 'Start');
        };
        go.onclick = () => { if (t.since) { t.sum += Date.now() - t.since; t.since = 0; } else t.since = Date.now(); paint(); };
        reset.onclick = () => { t.sum = 0; t.since = 0; paint(); };
        paint();
        return () => { if (t.since) paint(); };
    } },

    countdown: { name: 'Countdown', isNew: true, about: 'Days left until a date you choose.', sizes: [[4, 4], [6, 4], [6, 6]], draw(face, ctx) {
        ctx.data.name ??= 'New Year';
        ctx.data.date ??= `${new Date().getFullYear() + 1}-01-01`;
        const paint = () => {
            const when = new Date(`${ctx.data.date}T00:00`), left = Math.ceil((when - new Date().setHours(0, 0, 0, 0)) / 864e5 - 0.01);
            face.innerHTML = `<div class="rows centre"><header>${esc(ctx.data.name)}${button('pen', 'Edit countdown')}</header><strong class="huge">${Math.max(0, left)}</strong><small>${left === 1 ? 'day' : 'days'} to go, ${day(when, { day: 'numeric', month: 'short' })}</small></div>`;
            face.querySelector('button').onclick = edit;
        };
        const edit = () => {
            face.innerHTML = `<form class="rows centre"><input name="name" maxlength="24" aria-label="Name" value="${esc(ctx.data.name)}"><input name="date" type="date" required aria-label="Date" value="${ctx.data.date}"><button class="pill">Save</button></form>`;
            face.firstChild.elements.name.focus();
            face.firstChild.onsubmit = e => {
                e.preventDefault();
                ctx.data.name = e.target.elements.name.value.trim() || 'Countdown';
                ctx.data.date = e.target.elements.date.value;
                ctx.save();
                paint();
            };
        };
        paint();
    } },

    moon: { name: 'Moon', isNew: true, about: "Tonight's moon and the next full and new ones.", sizes: [[4, 4], [8, 4], [6, 6]], draw(face) {
        const m = moonNow(), side = m.phase < 0.5 ? 1 : -1;
        const rim = Array.from({ length: 25 }, (_, i) => -Math.PI / 2 + Math.PI * i / 24);
        const dark = [...rim.map(a => [50 - side * 47 * Math.cos(a), 50 + 47 * Math.sin(a)]), ...rim.toReversed().map(a => [50 + side * 47 * (1 - 2 * m.lit) * Math.cos(a), 50 + 47 * Math.sin(a)])];
        face.innerHTML = `<div class="split"><div class="moon"><img src="img/moon.webp" alt="" draggable="false"><svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="${dark.map(p => p.map(n => n.toFixed(1)).join()).join(' ')}"/></svg></div><dl class="lines"><div class="title"><dt>${m.name}</dt><dd>${Math.round(m.lit * 100)}% lit</dd></div><div><dt>Full moon</dt><dd>${m.full}</dd></div><div><dt>New moon</dt><dd>${m.dark}</dd></div></dl></div>`;
    } },

    today: { name: 'On this day', isNew: true, about: 'Events in history. Adding it loads today\'s list from Wikipedia.', sizes: [[6, 4], [8, 4], [8, 6]], draw(face, ctx) {
        let list = [], at = 0;
        const paint = () => {
            face.innerHTML = `<div class="rows"><header>On this day<span>${button('left', 'Previous event')}${button('right', 'Next event')}</span></header><strong class="big accent">${list[at].year}</strong><p class="clip">${esc(list[at].text)}</p></div>`;
            const [a, b] = face.querySelectorAll('button');
            a.onclick = () => { at = (at + list.length - 1) % list.length; paint(); };
            b.onclick = () => { at = (at + 1) % list.length; paint(); };
        };
        if (ctx.preview) { list = [{ year: '1969', text: 'A sample event. The card shows events for the current date.' }]; paint(); return; }
        const load = () => {
            face.innerHTML = '<div class="rows"><header>On this day</header><p>Loading events from Wikipedia.</p></div>';
            const now = new Date();
            fetch(`https://en.wikipedia.org/api/rest_v1/feed/onthisday/selected/${two(now.getMonth() + 1)}/${two(now.getDate())}`)
                .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
                .then(json => { list = json.selected.map(e => ({ year: e.year, text: e.text })); if (!list.length) throw new Error('empty'); paint(); })
                .catch(() => {
                    face.innerHTML = '<div class="rows"><header>On this day</header><p>Wikipedia did not answer. Check your connection.</p><button type="button" class="pill">Try again</button></div>';
                    face.querySelector('button').onclick = load;
                });
        };
        load();
    } },

    todo: { name: 'Tasks', about: 'A list with a counter and quick add.', sizes: [[6, 4], [8, 7], [8, 9]], draw(face, ctx) {
        ctx.data.title ??= 'Tasks';
        ctx.data.items ??= [{ text: 'Buy oat milk' }, { text: 'Call the bike shop' }, { text: 'Back up photos', done: true }];
        const paint = () => {
            const left = ctx.data.items.filter(i => !i.done).length;
            face.innerHTML = `<div class="rows"><header>${esc(ctx.data.title)}<small>${left ? `${left} left` : 'All done'}</small></header><ul class="tasks">${ctx.data.items.map((i, n) => `<li><label><input type="checkbox" data-n="${n}" ${i.done ? 'checked' : ''}><span>${esc(i.text)}</span></label></li>`).join('')}</ul><form><input name="text" maxlength="60" placeholder="Add a task" aria-label="Add a task" autocomplete="off"></form></div>`;
            face.querySelector('form').onsubmit = e => {
                e.preventDefault();
                const text = e.target.elements.text.value.trim();
                if (!text) return;
                ctx.data.items.push({ text });
                ctx.save();
                paint();
                face.querySelector('form input').focus();
            };
        };
        face.onchange = e => {
            const n = e.target.dataset.n;
            if (n === undefined) return;
            ctx.data.items[n].done = e.target.checked;
            ctx.save();
            paint();
            face.querySelector(`[data-n="${n}"]`).focus();
        };
        face.repaint = paint;
        paint();
    } },

    music: { name: 'Music player', about: 'Cover, title and controls. This one plays silent sample songs.', sizes: [[4, 4], [8, 4], [10, 5]], draw(face) {
        face.innerHTML = `<div class="music"><div class="cover"></div><div class="song"><b></b><small></small><div class="bar"><i></i></div><p>${button('back', 'Previous song')}${button('play', 'Play')}${button('next', 'Next song')}</p></div></div>`;
        const [back, go, next] = face.querySelectorAll('button');
        const paint = () => {
            if (!face.isConnected && face.dataset.seen) { player.watchers.delete(paint); return; }
            face.querySelector('.cover').style.background = player.song.art;
            face.querySelector('b').textContent = player.song.title;
            face.querySelector('small').textContent = player.song.artist;
            face.querySelector('i').style.width = `${player.at / player.length * 100}%`;
            go.innerHTML = icon(player.playing ? 'pause' : 'play');
            go.setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
        };
        back.onclick = () => player.skip(-1);
        next.onclick = () => player.skip(1);
        go.onclick = () => player.toggle();
        paint();
        player.watchers.add(paint);
        return () => { face.dataset.seen = 1; };
    } },

    weather: { name: 'Weather', about: 'Current conditions and the hours ahead.', sizes: [[4, 4], [8, 5], [10, 6]], draw(face) {
        const start = new Date().getHours();
        const hours = [[4, 'cloudy'], [3, 'snow'], [2, 'snow'], [1, 'snow'], [0, 'clear'], [-1, 'clear']];
        const sky = { cloudy: ['cloudy', 'Cloudy'], snow: ['snow', 'Snow'], clear: ['clear-night', 'Clear'] };
        face.innerHTML = `<div class="rows weather"><div><header>London</header><strong class="huge">4°</strong><small>Light snow by evening</small></div><ol>${hours.map(([t, kind], i) => `<li><small>${i ? `${two((start + i) % 24)}:00` : 'Now'}</small><img src="img/weather/wi_${sky[kind][0]}.svg" alt="${sky[kind][1]}" draggable="false"><b>${t}°</b></li>`).join('')}</ol></div>`;
    } },

    time: { name: 'Time and date', about: 'A digital clock with the current date.', sizes: [[4, 3], [6, 4], [8, 5]], draw(face) {
        face.innerHTML = '<div class="rows centre mid"><strong class="huge"></strong><small></small></div>';
        const tick = () => {
            face.querySelector('strong').textContent = time(new Date());
            face.querySelector('small').textContent = day(new Date(), { weekday: 'long', day: 'numeric', month: 'long' });
        };
        tick();
        return tick;
    } },

    world: { name: 'World clock', about: 'The time in several cities.', sizes: [[4, 4], [6, 5], [8, 6]], draw(face) {
        const tick = () => {
            face.innerHTML = `<div class="rows"><header>World clock</header><dl class="lines">${[['Kathmandu', 'Asia/Kathmandu'], ['Berlin', 'Europe/Berlin'], ['New York', 'America/New_York'], ['Tokyo', 'Asia/Tokyo']].map(([city, timeZone]) => `<div><dt>${city}</dt><dd>${time(new Date(), { timeZone })}</dd></div>`).join('')}</dl></div>`;
        };
        tick();
        let beat = 0;
        return () => { if (++beat % 10 === 0) tick(); };
    } },

    calendar: { name: 'Calendar', about: 'A month grid with today marked.', sizes: [[5, 5], [7, 6], [8, 8]], draw(face) {
        let shift = 0;
        const paint = () => {
            const now = new Date(), first = new Date(now.getFullYear(), now.getMonth() + shift, 1);
            const lead = (first.getDay() + 6) % 7, count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
            face.innerHTML = `<div class="rows"><header>${day(first, { month: 'long', year: 'numeric' })}<span>${button('left', 'Previous month')}${button('right', 'Next month')}</span></header><div class="month">${DAYS.map(d => `<small>${d[0]}</small>`).join('')}${'<i></i>'.repeat(lead)}${Array.from({ length: count }, (_, i) => `<span ${!shift && i + 1 === now.getDate() ? 'class="on"' : ''}>${i + 1}</span>`).join('')}</div></div>`;
            const [a, b] = face.querySelectorAll('button');
            a.onclick = () => { shift--; paint(); };
            b.onclick = () => { shift++; paint(); };
        };
        paint();
    } },

    notes: { name: 'Quick notes', about: 'A sticky note you can type in.', sizes: [[4, 4], [6, 5], [8, 7]], draw(face, ctx) {
        face.innerHTML = `<div class="rows"><header>Quick notes</header><textarea aria-label="Note" placeholder="Type here">${esc(ctx.data.text ?? '')}</textarea></div>`;
        const area = face.querySelector('textarea');
        area.oninput = () => { ctx.data.text = area.value; };
        area.onchange = () => ctx.save();
    } },

    system: { name: 'System monitor', about: 'Processor and memory in real time.', sizes: [[4, 3], [6, 4], [8, 5]], draw(face) {
        const cpu = samples(30, 0.15, 0.3), memory = samples(30, 0.54, 0.02);
        const paint = () => {
            face.innerHTML = `<div class="meters">${[['Processor', cpu], ['Memory', memory]].map(([n, v]) => `<div><small>${n}</small><b>${Math.round(v.at(-1) * 100)}%</b>${trace(v)}</div>`).join('')}</div>`;
        };
        paint();
        return () => { cpu.push(samples(1, 0.18, 0.34)[0]); cpu.shift(); memory.push(samples(1, 0.54, 0.02)[0]); memory.shift(); paint(); };
    } },

    github: { name: 'GitHub activity', about: 'A contribution graph with the yearly total.', sizes: [[8, 4], [10, 5], [12, 6]], draw(face) {
        let seed = 7;
        const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        const cells = Array.from({ length: 22 * 7 }, (_, i) => { const v = rnd() * (0.5 + i / 220); return v > 0.75 ? 4 : v > 0.55 ? 3 : v > 0.4 ? 2 : v > 0.3 ? 1 : 0; });
        face.innerHTML = `<div class="rows"><header>your-name<small>512 contributions</small></header><div class="graph" role="img" aria-label="Sample contribution graph">${cells.map(l => `<i data-l="${l}"></i>`).join('')}</div></div>`;
    } },

    quotes: { name: 'Quotes', about: 'A quote that changes every 30 seconds.', sizes: [[4, 4], [8, 4], [8, 6]], draw(face) {
        let at = 0, beat = 0;
        const paint = () => { face.innerHTML = `<blockquote><p>${QUOTES[at][0]}</p><cite>${QUOTES[at][1]}</cite></blockquote>`; };
        paint();
        return () => { if (++beat % 30) return; at = (at + 1) % QUOTES.length; paint(); };
    } },
};

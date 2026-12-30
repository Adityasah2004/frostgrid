// Saved layouts. Only settings are touched here, so the desktop and the preferences window share it.
// The live layout is always the `widgets` key; its saved copy is brought up to date when switching away.

const read = (settings, key, fallback) => {
    try { return JSON.parse(settings.get_string(key)) ?? fallback; } catch { return fallback; }
};
export const getLayouts = settings => read(settings, 'layouts', []);
export const saveLayouts = (settings, layouts) => settings.set_string('layouts', JSON.stringify(layouts));
export const activeLayoutId = settings => settings.get_string('active-layout');
export const nowSeconds = () => Math.floor(Date.now() / 1000);
const touch = settings => settings.set_int64('layout-switched-at', nowSeconds());

/** All layouts, with the live one holding what is on the desktop now. */
export function currentLayouts(settings) {
    const active = activeLayoutId(settings);
    return getLayouts(settings).map(l => l.id === active ? { ...l, widgets: read(settings, 'widgets', l.widgets) } : l);
}

export function switchLayout(settings, id) {
    const layouts = currentLayouts(settings);
    const next = layouts.find(l => l.id === id);
    if (!next || id === activeLayoutId(settings)) return null;
    saveLayouts(settings, layouts);
    touch(settings);
    settings.set_string('active-layout', id);
    settings.set_string('widgets', JSON.stringify(next.widgets));
    return next;
}

/** Saves the cards on screen as a new layout and switches to it. The first one also keeps the original as "Main". */
export function createLayout(settings, name) {
    const layouts = currentLayouts(settings);
    const widgets = read(settings, 'widgets', []);
    const id = `layout-${Date.now().toString(36)}`;
    if (layouts.length === 0) layouts.push({ id: `${id}-main`, name: 'Main', from: '', widgets });
    layouts.push({ id, name, from: '', widgets });
    saveLayouts(settings, layouts);
    touch(settings);
    settings.set_string('active-layout', id);
    return id;
}

export function updateLayout(settings, id, change) {
    saveLayouts(settings, getLayouts(settings).map(l => l.id === id ? { ...l, ...change } : l));
    // A new start time counts from its next turn, so setting one never swaps the desktop on the spot.
    if ('from' in change) touch(settings);
}

/** The live layout can't be deleted unless it is the last, which only forgets the name. */
export function deleteLayout(settings, id) {
    const layouts = getLayouts(settings);
    if (id === activeLayoutId(settings)) {
        if (layouts.length > 1) return false;
        settings.set_string('active-layout', '');
    }
    saveLayouts(settings, layouts.filter(l => l.id !== id));
    return true;
}

export const parseTime = text => {
    const m = /^(\d{1,2}):(\d{2})$/.exec((text ?? '').trim());
    return m && m[1] < 24 && m[2] < 60 ? m[1] * 60 + Number(m[2]) : null;
};

/** The layout whose start time came round most recently, if that was after the last switch. */
export function layoutDue(layouts, switchedAt, now = new Date()) {
    let due = null;
    for (const l of layouts) {
        const minutes = parseTime(l.from);
        if (minutes === null) continue;
        const start = new Date(now);
        start.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
        if (start > now) start.setDate(start.getDate() - 1);
        if (!due || start > due.start) due = { id: l.id, start };
    }
    return due && due.start.getTime() / 1000 > switchedAt ? due.id : null;
}

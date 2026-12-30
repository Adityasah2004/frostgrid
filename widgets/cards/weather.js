import St from 'gi://St';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import Clutter from 'gi://Clutter';
import { TINT_ALPHA } from '../../desktopGrid/glass.js';
import { createCard } from './kit.js';
import { cssColorToRgba, parseCssColor } from '../../utils/widgetUtils.js';
import { fetchJson, geocode, getWeatherAssets, getWmoConditionText, wmoToWeatherApiCode, FALLBACK_LOCATION } from '../weather/weatherData.js';

const { CENTER } = Clutter.ActorAlign;
const REFRESH_SECONDS = 1800;
const RETRY_SECONDS = 60;

export function createWeatherNode(config, w, h, x, y) {
    const fahrenheit = config.useFahrenheit ?? config.globalUseFahrenheit;
    const colored = config.overrideColors !== true && (config.dynamicColor ?? config.globalWeatherDynamicColor !== false);
    const sheer = Math.min(1, (config.cardAlpha ?? TINT_ALPHA) / TINT_ALPHA) * 0.8;
    const pictured = config.dynamicImage ?? config.globalWeatherDynamicImage !== false;
    const degrees = c => `${Math.round(fahrenheit ? c * 9 / 5 + 32 : c)}°`;
    const session = new Soup.Session({ user_agent: 'gridgets', timeout: 15 });
    let data = null, place = config.location || config.globalWeatherCity || FALLBACK_LOCATION, failed = false;

    const iconOf = (ui, code, day, size, props) => ui.icon(Gio.icon_new_for_string(getWeatherAssets(config.extensionPath, wmoToWeatherApiCode(code), day).iconPath), { size, ...props });
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        if (!data && Math.min(width, height) < 72) {
            ui.body.add_child(ui.text('–', { size: 18, alpha: 0.6, x_expand: true, y_expand: true, x_align: CENTER }));
            return;
        }
        if (!data) {
            ui.body.add_child(ui.column([ui.text(place, { size: 15, weight: 600 }), ui.text(failed ? 'No weather right now' : 'Loading…', { size: 12, alpha: 0.7 })], { y_expand: true, y_align: CENTER }));
            return;
        }
        const { current, hourly, daily } = data;
        const wide = width > 200 * ui.u;
        const summary = getWmoConditionText(current.weather_code);
        const range = `H:${degrees(daily.temperature_2m_max[0])}  L:${degrees(daily.temperature_2m_min[0])}`;
        const icon = size => iconOf(ui, current.weather_code, current.is_day, size);
        const left = ui.column([ui.text(place, { size: 14, weight: 600 }), ui.text(degrees(current.temperature_2m), { size: 36, weight: 300, digits: true })], { gap: 0, x_expand: true });
        // As many hours as fit side by side.
        const hours = across => {
            const now = hourly.time.findIndex(t => t > current.time) - 1;
            const count = Math.max(4, Math.min(12, Math.floor(across / (44 * ui.u))));
            const cells = [];
            for (let i = Math.max(0, now); cells.length < count && i < hourly.time.length; i++) {
                const hour = +hourly.time[i].slice(11, 13);
                const label = cells.length === 0 ? 'Now' : config.globalUse24h ? `${String(hour).padStart(2, '0')}` : `${hour % 12 || 12}${hour < 12 ? 'AM' : 'PM'}`;
                const cell = ui.column([ui.text(label, { size: 10, weight: 500, alpha: 0.75 }), iconOf(ui, hourly.weather_code[i], hourly.is_day[i], 16), ui.text(degrees(hourly.temperature_2m[i]), { size: 12, weight: 600, digits: true })], { gap: 1, x_expand: true });
                cell.get_children().forEach(c => { c.x_align = CENTER; });
                cells.push(cell);
            }
            return cells;
        };
        const rows = [];
        if (Math.min(width, height) < 72 && !wide) {
            left.destroy();
            const degree = degrees(current.temperature_2m);
            ui.body.add_child(ui.column([
                iconOf(ui, current.weather_code, current.is_day, Math.min(22, height * 0.4) / ui.u, { x_align: CENTER }),
                ui.text(degree, { px: ui.fit(degree, width, height * 0.55, { weight: 600, max: 26 }), weight: 600, x_align: CENTER }),
            ], { gap: 1, x_expand: true, y_expand: true, y_align: CENTER }));
            return;
        }
        const tallest = !wide && height > 250 * ui.u;
        if (wide) {
            const end = { x_align: Clutter.ActorAlign.END };
            const flat = height < 100 * ui.u && width > 360 * ui.u;
            if (flat) left.x_expand = false;
            const between = flat ? [ui.row(hours(width - 230 * ui.u), { gap: 0, x_expand: true, y_align: CENTER })] : [];
            rows.push(ui.row([left, ...between, ui.column([icon(24), ui.text(summary, { size: 12, weight: 600, ...end }), ui.text(range, { size: 12, alpha: 0.75, digits: true, ...end })].map(a => { a.x_align = Clutter.ActorAlign.END; return a; }), { gap: 1 })], { x_expand: true }));
        } else {
            rows.push(left, ui.column([icon(18), ui.text(summary, { size: 12, weight: 600 }), ui.text(range, { size: 12, alpha: 0.75, digits: true })].map(a => { a.x_align = Clutter.ActorAlign.START; return a; }), { gap: 1, ...(tallest ? {} : { y_expand: true, y_align: Clutter.ActorAlign.END }) }));
        }
        let room = height - (wide ? 66 : 150) * ui.u;
        if (wide && room > 44 * ui.u) {
            const cells = hours(width);
            const last = room < 108 * ui.u; // nothing comes under it
            rows.push(ui.row(cells, { gap: 0, x_expand: true, y_expand: last, y_align: last ? Clutter.ActorAlign.END : Clutter.ActorAlign.START }));
            room -= 58 * ui.u;
        }
        // Taller still: the days ahead, each with its span on one shared scale.
        const days = Math.min(daily.time.length - 1, Math.floor(room / (25 * ui.u)));
        if ((wide || tallest) && days >= 2) {
            const span = [...Array(days).keys()].map(i => i + 1);
            const low = Math.min(...span.map(i => daily.temperature_2m_min[i])), high = Math.max(...span.map(i => daily.temperature_2m_max[i]));
            for (const i of span) {
                const [a, b] = [daily.temperature_2m_min[i], daily.temperature_2m_max[i]];
                const bar = ui.draw((cr, bw, bh) => {
                    const c = parseCssColor(ui.ink(1));
                    const at = v => bh / 2 + (v - low) / Math.max(1, high - low) * (bw - bh);
                    cr.setLineCap(1);
                    cr.setLineWidth(bh);
                    [[low, high, 0.15], [a, b, 0.8]].forEach(([s, e, alpha]) => { cr.setSourceRGBA(c.r, c.g, c.b, alpha); cr.moveTo(at(s), bh / 2); cr.lineTo(at(e) + 0.01, bh / 2); cr.stroke(); });
                }, { x_expand: true, height: Math.round(4 * ui.u), y_align: CENTER });
                const day = new Date(`${daily.time[i]}T12:00`).toLocaleDateString([], { weekday: 'short' });
                if (!wide) {
                    bar.destroy();
                    rows.push(ui.row([ui.text(day, { size: 12, weight: 600, x_expand: true }), iconOf(ui, daily.weather_code[i], 1, 15), ui.text(degrees(b), { size: 12, weight: 600, digits: true })], { x_expand: true, y_expand: true }));
                    continue;
                }
                rows.push(ui.row([ui.text(day, { size: 12, weight: 600, width: Math.round(34 * ui.u) }), iconOf(ui, daily.weather_code[i], 1, 16),
                    ui.text(degrees(a), { size: 12, alpha: 0.7, digits: true, width: Math.round(28 * ui.u) }), bar, ui.text(degrees(b), { size: 12, weight: 600, digits: true, width: Math.round(28 * ui.u) })], { x_expand: true }));
            }
        }
        ui.body.add_child(ui.column(rows, { gap: 8, x_expand: true, y_expand: true, y_align: wide && rows.length === 1 ? CENTER : Clutter.ActorAlign.FILL }));
    });

    const sky = new St.Widget({ x_expand: true, y_expand: true });
    ui.node.insert_child_below(sky, ui.body);
    const paintSky = () => {
        const a = getWeatherAssets(config.extensionPath, wmoToWeatherApiCode(data.current.weather_code), data.current.is_day, w > h * 1.4 ? '4x6' : '3x3');
        const radius = `border-radius: ${config.appliedBorderRadius ?? 18}px;`;
        sky.style = `${radius} ${colored ? `background-gradient-direction: vertical; background-gradient-start: ${cssColorToRgba(a.bgStart, sheer)}; background-gradient-end: ${cssColorToRgba(a.bgEnd, sheer)};` : ''} ${pictured && a.bgImagePath ? `background-image: url("file://${a.bgImagePath}"); background-size: cover;` : ''}`;
    };

    let timer = 0;
    const load = async () => {
        let next = REFRESH_SECONDS;
        try {
            const at = config.lat !== undefined && config.lon !== undefined && config.location
                ? { latitude: config.lat, longitude: config.lon, name: config.location } : await geocode(session, place);
            const json = await fetchJson(session, `https://api.open-meteo.com/v1/forecast?latitude=${at.latitude}&longitude=${at.longitude}&current=temperature_2m,is_day,weather_code&hourly=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&forecast_days=7&timezone=auto`);
            if (!json.current || !json.hourly || !json.daily) throw new Error('incomplete forecast');
            data = json;
            place = at.name;
            failed = false;
        } catch (e) {
            if (ui.gone()) return;
            console.warn(`Gridgets: no weather: ${e.message}`);
            failed = true;
            next = RETRY_SECONDS;
        }
        if (ui.gone()) return;
        if (data) paintSky();
        ui.refresh();
        timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, next, () => { timer = 0; load(); return GLib.SOURCE_REMOVE; });
    };
    ui.cleanup(() => { if (timer) GLib.Source.remove(timer); session.abort(); });
    ui.refresh();
    load();
    return ui.node;
}

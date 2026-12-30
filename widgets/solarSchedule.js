import St from 'gi://St';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import Soup from 'gi://Soup?version=3.0';
import { createCard } from './cards/kit.js';
import { parseCssColor } from '../utils/widgetUtils.js';

const { CENTER } = Clutter.ActorAlign;
const RISE = 'daytime-sunrise-symbolic';
const SET = 'daytime-sunset-symbolic';
const FULL_DAY = 720; // minutes of daylight at which the arch has its full height
const SIGMA = 0.5 / Math.sqrt(2 * Math.log(1 / 0.07));
const TICK_SECONDS = 30;
const REFRESH_SECONDS = 6 * 3600;

function nowMinutesOfDay() {
    const now = GLib.DateTime.new_now_local();
    return now.get_hour() * 60 + now.get_minute();
}

function todayLocationDateStr(offsetShiftMinutes) {
    const now = GLib.DateTime.new_now_local();
    const shifted = now.add_seconds(offsetShiftMinutes * 60);
    return shifted.format('%Y-%m-%d');
}

function isoToDateString(isoString) {
    if (typeof isoString !== 'string') return null;
    return isoString.slice(0, 10);
}

function _dateToDayIndex(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return 0;
    const parts = dateStr.split('-');
    if (parts.length !== 3) return 0;
    const [y, m, d] = parts.map(Number);
    return y * 366 + m * 31 + d;
}

function formatClock(totalMinutes) {
    const hours = Math.floor(totalMinutes / 60) % 24;
    const minutes = totalMinutes % 60;
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
}

function formatCountdown(deltaMinutes) {
    const abs = Math.abs(deltaMinutes);
    const hours = Math.floor(abs / 60);
    const minutes = abs % 60;
    const time = hours === 0
        ? `${minutes}m`
        : `${hours}h ${minutes.toString().padStart(2, '0')}m`;
    return deltaMinutes > 0 ? `In ${time}` : `${time} ago`;
}

// Extracts minutes-since-midnight from an Open-Meteo ISO local string.
function isoToMinutes(isoString) {
    if (typeof isoString !== 'string') return null;
    const timePart = isoString.slice(11, 16);
    const match = timePart.match(/^(\d{2}):(\d{2})$/);
    if (!match) return null;
    return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
}

// Current time expressed in the forecast location's wall-clock minutes,
// computed by shifting the system's local minutes by the timezone offset
// difference between the location and the system.
function nowInLocationMinutes(locationOffsetShiftMinutes) {
    const systemMinutes = nowMinutesOfDay();
    let locMinutes = systemMinutes + locationOffsetShiftMinutes;
    return ((locMinutes % 1440) + 1440) % 1440;
}

function systemUtcOffsetSeconds() {
    return GLib.DateTime.new_now_local().get_utc_offset() / GLib.USEC_PER_SEC;
}

/** The sun's way over the day. Times sit under the arch, on both sides of it when wide; a tiny card shows the next one only. */
export function createSunScheduleNode(config, w, h, x, y) {
    let sunriseEvent = null, sunsetEvent = null; // { dateStr, minutes }: the nearest ones, for the words
    let arcSunriseMinutes = null, arcSunsetMinutes = null; // one day's pair, for the arch
    let offsetShiftMinutes = 0;
    const cancellable = new Gio.Cancellable();
    const session = new Soup.Session({ timeout: 15 });
    const hasLocation = Number.isFinite(config.latitude) && Number.isFinite(config.longitude);
    const known = () => arcSunriseMinutes !== null && arcSunsetMinutes > arcSunriseMinutes;
    const until = event => {
        const days = _dateToDayIndex(event.dateStr) - _dateToDayIndex(todayLocationDateStr(offsetShiftMinutes));
        return days * 1440 + event.minutes - nowInLocationMinutes(offsetShiftMinutes);
    };

    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        const metric = (icon, event, { align = Clutter.ActorAlign.START, stacked = false } = {}) => {
            const words = ui.column([
                ui.text(event ? formatClock(event.minutes) : '--:--', { size: 15, weight: 600, digits: true, x_align: align }),
                ...(height > 110 || stacked ? [ui.text(event ? formatCountdown(until(event)) : hasLocation ? '' : 'Set location', { size: 11, alpha: 0.6, x_align: align })] : []),
            ], { gap: 0 });
            const sign = ui.icon(icon, { size: 18, alpha: 0.7, ...(stacked ? { x_align: align } : {}) });
            return stacked ? ui.column([sign, words], { gap: 3, y_align: CENTER }) : ui.row([sign, words], { gap: 6 });
        };
        if (Math.min(width, height) < 70 && width / height < 2) {
            const risesNext = sunriseEvent && until(sunriseEvent) > 0;
            const next = risesNext ? sunriseEvent : sunsetEvent;
            const time = next ? formatClock(next.minutes) : '--:--';
            ui.body.add_child(ui.column([
                ui.icon(risesNext ? RISE : SET, { size: Math.min(24, height * 0.42) / ui.u, x_align: CENTER }),
                ui.text(time, { px: ui.fit('00:00', width, height * 0.45, { weight: 600, max: 22 }), weight: 600, digits: true, x_align: CENTER }),
            ], { gap: 2, x_expand: true, y_expand: true, y_align: CENTER }));
            return;
        }
        const arch = ui.draw((cr, a, b) => {
            const line = Math.max(2, 2.5 * ui.u);
            const orb = 5 * ui.u;
            const ink = parseCssColor(ui.ink(1)), accent = parseCssColor(ui.accent);
            const now = nowInLocationMinutes(offsetShiftMinutes);
            const night = known() && (now < arcSunriseMinutes || now > arcSunsetMinutes);
            const tallness = known() ? Math.max(0.3, Math.min(1, (arcSunsetMinutes - arcSunriseMinutes) / FULL_DAY)) : 1;
            const high = (b - orb * 2) * tallness;
            const at = t => [orb + t * (a - orb * 2), b - orb - high * Math.exp(-((t - 0.5) ** 2) / (2 * SIGMA * SIGMA))];
            const trace = end => { for (let i = 0; i <= 64; i++) { const [px, py] = at(end * i / 64); if (i) cr.lineTo(px, py); else cr.moveTo(px, py); } };
            cr.setLineCap(1);
            cr.setLineWidth(line);
            const track = night ? accent : ink;
            cr.setSourceRGBA(track.r, track.g, track.b, night ? 0.35 : 0.2);
            trace(1);
            cr.stroke();
            if (!known() || night) return;
            const t = (now - arcSunriseMinutes) / (arcSunsetMinutes - arcSunriseMinutes);
            cr.setSourceRGBA(accent.r, accent.g, accent.b, 1);
            trace(t);
            cr.stroke();
            const [ox, oy] = at(t);
            cr.arc(ox, oy, orb, 0, Math.PI * 2);
            cr.fill();
        }, { x_expand: true, y_expand: true });
        const city = config.city || 'Unknown location';
        if (width / height > 2.2) {
            // Room for the city over the arch only when the card is not too flat.
            const middle = ui.column([...(height > 70 ? [ui.text(city, { size: 12, weight: 600, alpha: 0.6, x_align: CENTER })] : []), arch], { gap: 4, x_expand: true, y_expand: true });
            ui.body.add_child(ui.row([metric(RISE, sunriseEvent, { align: CENTER, stacked: true }), middle, metric(SET, sunsetEvent, { align: CENTER, stacked: true })], { gap: 16, x_expand: true, y_expand: true }));
            return;
        }
        const narrow = width < 190 * ui.u;
        const most = Math.round(width * 0.75);
        if (height - 100 * ui.u > most) arch.set({ y_expand: false, height: most });
        const pair = narrow && height / width > 1.4
            ? ui.column([metric(RISE, sunriseEvent), metric(SET, sunsetEvent)], { gap: 8 })
            : ui.row([ui.text(sunriseEvent ? formatClock(sunriseEvent.minutes) : '--:--', { size: 14, weight: 600, digits: true, x_expand: true }), ui.text(sunsetEvent ? formatClock(sunsetEvent.minutes) : '--:--', { size: 14, weight: 600, digits: true })], { x_expand: true });
        const foot = narrow ? pair : ui.row([metric(RISE, sunriseEvent), new St.Widget({ x_expand: true }), metric(SET, sunsetEvent)], { x_expand: true });
        ui.body.add_child(ui.column([ui.heading(city), arch, foot], { gap: 8, x_expand: true, y_expand: true, ...(arch.y_expand ? {} : { y_align: CENTER }) }));
    });

    const load = () => {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${config.latitude}&longitude=${config.longitude}&daily=sunrise,sunset&timezone=auto&forecast_days=3&past_days=1`;
        const message = Soup.Message.new('GET', url);
        session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, cancellable, (s, res) => {
            try {
                const text = new TextDecoder().decode(s.send_and_read_finish(res).get_data());
                if (ui.gone() || message.status_code !== 200) return;
                const payload = JSON.parse(text);
                const daily = payload.daily ?? {};

                const locationOffsetSeconds = Number.isFinite(payload.utc_offset_seconds)
                    ? payload.utc_offset_seconds
                    : systemUtcOffsetSeconds();
                offsetShiftMinutes = (locationOffsetSeconds - systemUtcOffsetSeconds()) / 60;

                const now = nowInLocationMinutes(offsetShiftMinutes);
                const todayStr = todayLocationDateStr(offsetShiftMinutes);

                // Find most recent passed sunrise
                let lastSunrise = null;
                for (let i = daily.sunrise ? daily.sunrise.length - 1 : -1; i >= 0; i--) {
                    const riseMin = isoToMinutes(daily.sunrise[i]);
                    const riseDate = isoToDateString(daily.sunrise[i]);
                    if (riseMin === null || riseDate === null) continue;
                    if (riseDate < todayStr || (riseDate === todayStr && riseMin <= now)) {
                        lastSunrise = {dateStr: riseDate, minutes: riseMin};
                        break;
                    }
                }

                // Find next future sunset
                let nextSunset = null;
                for (let i = 0; i < (daily.sunset ? daily.sunset.length : 0); i++) {
                    const setMin = isoToMinutes(daily.sunset[i]);
                    const setDate = isoToDateString(daily.sunset[i]);
                    if (setMin === null || setDate === null) continue;
                    if (setDate > todayStr || (setDate === todayStr && setMin > now)) {
                        nextSunset = {dateStr: setDate, minutes: setMin};
                        break;
                    }
                }

                // Find next future sunrise
                let nextSunrise = null;
                for (let i = 0; i < (daily.sunrise ? daily.sunrise.length : 0); i++) {
                    const riseMin = isoToMinutes(daily.sunrise[i]);
                    const riseDate = isoToDateString(daily.sunrise[i]);
                    if (riseMin === null || riseDate === null) continue;
                    if (riseDate > todayStr || (riseDate === todayStr && riseMin > now)) {
                        nextSunrise = {dateStr: riseDate, minutes: riseMin};
                        break;
                    }
                }

                // Find most recent passed sunset
                let lastSunset = null;
                for (let i = daily.sunset ? daily.sunset.length - 1 : -1; i >= 0; i--) {
                    const setMin = isoToMinutes(daily.sunset[i]);
                    const setDate = isoToDateString(daily.sunset[i]);
                    if (setMin === null || setDate === null) continue;
                    if (setDate < todayStr || (setDate === todayStr && setMin <= now)) {
                        lastSunset = {dateStr: setDate, minutes: setMin};
                        break;
                    }
                }

                // Daylight = now falls between a past sunrise and a future sunset.
                const isDaylight = lastSunrise !== null && nextSunset !== null
                    && now >= lastSunrise.minutes && now < nextSunset.minutes;

                if (isDaylight) {
                    sunriseEvent = lastSunrise;
                    sunsetEvent = nextSunset;
                } else {
                    sunsetEvent = lastSunset;
                    sunriseEvent = nextSunrise;
                }

                // Arc always uses today's sunrise/sunset (same day for correct progress calc).
                if (isDaylight) {
                    arcSunriseMinutes = lastSunrise ? lastSunrise.minutes : null;
                    arcSunsetMinutes = nextSunset ? nextSunset.minutes : null;
                } else {
                    arcSunriseMinutes = nextSunrise ? nextSunrise.minutes : null;
                    arcSunsetMinutes = nextSunset ? nextSunset.minutes : null;
                }

                // Fallback: if a directional search returned null, use any
                // available value from the API so the display never shows --:--.
                if (sunriseEvent === null) {
                    const first = daily.sunrise && daily.sunrise[0];
                    const m = isoToMinutes(first);
                    if (m !== null) sunriseEvent = {dateStr: todayStr, minutes: m};
                }
                if (sunsetEvent === null) {
                    const first = daily.sunset && daily.sunset[0];
                    const m = isoToMinutes(first);
                    if (m !== null) sunsetEvent = {dateStr: todayStr, minutes: m};
                }

                ui.refresh();
            } catch {
                /* the last schedule stays until the next try */
            }
        });
    };
    const timers = [GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TICK_SECONDS, () => { if (ui.node.mapped) ui.refresh(); return GLib.SOURCE_CONTINUE; })];
    if (hasLocation) {
        timers.push(GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, REFRESH_SECONDS, () => { load(); return GLib.SOURCE_CONTINUE; }));
        load();
    }
    ui.cleanup(() => { timers.forEach(id => GLib.Source.remove(id)); cancellable.cancel(); session.abort(); });
    ui.refresh();
    return ui.node;
}

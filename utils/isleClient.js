import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const NAME = 'io.github.zickrian.isle.Daemon';
const PATH = '/io/github/zickrian/isle/Daemon';

/**
 * Follows one JSON property of Isle's daemon. `onChange(value)` gets the parsed value,
 * or null while Isle is not running. Returns { call(method, signature, args), close() }.
 */
export function followIsle(iface, property, onChange) {
    const bus = Gio.DBus.session;
    const full = `io.github.zickrian.isle.${iface}`;
    const cancellable = new Gio.Cancellable();
    let changedId = 0;
    const parse = text => { try { return JSON.parse(text); } catch { return null; } };
    const load = () => bus.call(NAME, PATH, 'org.freedesktop.DBus.Properties', 'Get', new GLib.Variant('(ss)', [full, property]),
        null, Gio.DBusCallFlags.NO_AUTO_START, 3000, cancellable, (_b, res) => {
            try {
                onChange(parse(bus.call_finish(res).recursiveUnpack()[0]));
            } catch (e) {
                if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)) onChange(null);
            }
        });
    const watch = Gio.bus_watch_name(Gio.BusType.SESSION, NAME, Gio.BusNameWatcherFlags.NONE, load, () => onChange(null));
    changedId = bus.signal_subscribe(NAME, 'org.freedesktop.DBus.Properties', 'PropertiesChanged', PATH, full,
        Gio.DBusSignalFlags.NONE, (_c, _s, _p, _i, _n, params) => {
            const [, changed, invalidated] = params.recursiveUnpack();
            if (property in changed) onChange(parse(changed[property]));
            else if (invalidated.includes(property)) load();
        });
    return {
        call(method, signature, args) {
            bus.call(NAME, PATH, full, method, new GLib.Variant(signature, args), null, Gio.DBusCallFlags.NO_AUTO_START, 3000, null, (_b, res) => {
                try { bus.call_finish(res); } catch (e) { console.warn(`Gridgets: Isle ${method} failed: ${e.message}`); load(); }
            });
        },
        close() {
            cancellable.cancel();
            Gio.bus_unwatch_name(watch);
            bus.signal_unsubscribe(changedId);
        },
    };
}

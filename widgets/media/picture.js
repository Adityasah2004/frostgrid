import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GdkPixbuf from 'gi://GdkPixbuf';
import { onResize } from '../../shell/widgetUIUtils.js';
import { isActorDestroyed, watchActorLifecycle } from '../../utils/actorLifecycle.js';
import { crop, place } from '../../utils/imageFit.js';
import { applyCornerMask, setImageContentBytes } from './mediaCommon.js';

const THUMB = 256;
const BLUR = 14; // the picture is brought down to about this many pixels, then up again

/** A small copy of a picture, turned the right way up. */
async function loadThumb(path) {
    const file = Gio.File.new_for_path(path);
    const stream = await new Promise((resolve, reject) => file.read_async(GLib.PRIORITY_DEFAULT, null, (_f, res) => {
        try { resolve(file.read_finish(res)); } catch (e) { reject(e); }
    }));
    try {
        const pixbuf = await new Promise((resolve, reject) => GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, THUMB, THUMB, true, null, (_s, res) => {
            try { resolve(GdkPixbuf.Pixbuf.new_from_stream_finish(res)); } catch (e) { reject(e); }
        }));
        return pixbuf.apply_embedded_orientation() ?? pixbuf;
    } finally {
        stream.close_async(GLib.PRIORITY_DEFAULT, null, null);
    }
}

/** Shows a pixbuf in an actor of the given size, with round corners. */
export function paintPixbuf(actor, pixbuf, width, radius) {
    const p = pixbuf.get_has_alpha() ? pixbuf : pixbuf.add_alpha(false, 0, 0, 0);
    const [w, h, stride] = [p.get_width(), p.get_height(), p.get_rowstride()];
    const pixels = p.get_pixels();
    applyCornerMask(pixels, w, h, Math.round(radius * w / Math.max(1, width)), stride);
    const content = new St.ImageContent({ preferred_width: w, preferred_height: h });
    setImageContentBytes(content, new GLib.Bytes(pixels), Cogl.PixelFormat.RGBA_8888, w, h, stride);
    actor.set_content(content);
}

/** The picture itself, out of focus and dimmed, filling the card behind it. */
export function createBacking(pixbuf, width, height, radius) {
    const { BILINEAR } = GdkPixbuf.InterpType;
    const box = new St.Widget({ width, height, style: `background-color: #000; border-radius: ${radius}px;` });
    const part = crop('middle', pixbuf.get_width(), pixbuf.get_height(), width, height);
    const k = BLUR / Math.max(part.width, part.height);
    const tiny = pixbuf.new_subpixbuf(part.x, part.y, part.width, part.height)
        .scale_simple(Math.max(2, Math.round(part.width * k)), Math.max(2, Math.round(part.height * k)), BILINEAR);
    const soft = [4, 16].reduce((p, m) => p.scale_simple(Math.round(width * m / 32), Math.round(height * m / 32), BILINEAR), tiny);
    const blur = new St.Widget({ width, height, opacity: 175 });
    paintPixbuf(blur, soft, width, radius);
    box.add_child(blur);
    return box;
}

/** A still picture that keeps to its `fit` at every size. */
export function createPicture(path, fit, radius, width, height) {
    const url = `background-image: url("file://${path}");`;
    const fill = { x_expand: true, y_expand: true, x_align: Clutter.ActorAlign.FILL, y_align: Clutter.ActorAlign.FILL };
    if (fit === 'fill') return new St.Widget({ ...fill, style: `${url} background-size: cover; border-radius: ${radius}px;` });

    const node = watchActorLifecycle(new St.Widget({ ...fill, width, height, layout_manager: new Clutter.FixedLayout() }));
    let thumb = null;
    const lay = () => {
        const [w, h] = [Math.round(node.width), Math.round(node.height)];
        const aspect = thumb ? thumb.get_width() / thumb.get_height() : 1;
        const at = place(fit, aspect, w, h);
        node.destroy_all_children();
        if (at.backed) node.add_child(createBacking(thumb, w, h, radius));
        const size = at.cut === 'middle' ? 'cover' : `${at.width}px ${at.cut === 'top' ? Math.ceil(w / aspect) : at.height}px; background-position: 0px 0px`;
        node.add_child(new St.Widget({
            x: at.x, y: at.y, width: at.width, height: at.height,
            style: `${url} background-size: ${size}; border-radius: ${at.backed ? Math.max(4, radius - Math.min(at.x, at.y)) : radius}px;`,
        }));
    };
    if (fit === 'stretch') lay();
    else loadThumb(path).then(t => { if (isActorDestroyed(node)) return; thumb = t; lay(); }).catch(e => console.warn(`Gridgets: cannot read ${path}: ${e.message}`));
    onResize(node, () => { if (fit === 'stretch' || thumb) lay(); });
    return node;
}

import St from 'gi://St';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import GdkPixbuf from 'gi://GdkPixbuf';
import { buildBaseWidgetStyle } from '../../utils/widgetUtils.js';
import { WidgetActor, connectTimerCleanup, onResize, scheduleDeferredUpdate } from '../../shell/widgetUIUtils.js';
import { GIF_FRAME_INTERVAL_MS, attachCaptionOverlay } from './mediaCommon.js';
import { createBacking, createPicture, paintPixbuf } from './picture.js';
import { crop, fitOf, place } from '../../utils/imageFit.js';
import { isActorDestroyed, watchActorLifecycle } from '../../utils/actorLifecycle.js';

const RESIZE_REPAINT_THROTTLE_MS = 16;

const MAX_CONSECUTIVE_FRAME_FAILURES = 10;

export function createAnimatedImageNode(widgetData, width, height, xPosition, yPosition, animateGif = true) {
    const borderRadius = widgetData.appliedBorderRadius || 0;
    const baseStyle = buildBaseWidgetStyle(widgetData);

    const widgetNode = new WidgetActor({
        style: `background-color: transparent; ${baseStyle}`,
        x: xPosition,
        y: yPosition,
        width: width,
        height: height,
        reactive: true,
    });

    widgetNode.set_clip_to_allocation(true);
    watchActorLifecycle(widgetNode);
    const state = {
        timerId: null,
    };

    const applyStaticFallback = () => {
        const still = createPicture(widgetData.imagePath, fitOf(widgetData), borderRadius, widgetNode.width, widgetNode.height);
        still.set_size(widgetNode.width, widgetNode.height);
        widgetNode.insert_child_at_index(still, 0);
        onResize(widgetNode, (w, h) => still.set_size(w, h));
    };

    const startAnimation = (animation) => {
        if (animation.is_static_image()) {
            applyStaticFallback();
            return;
        }

        const iter = animation.get_iter(null);
        const imageActor = new St.Widget();
        // The caption overlay is attached before the async load finishes;
        // keep frames below it so the caption is never covered.
        widgetNode.insert_child_at_index(imageActor, 0);

        const fit = fitOf(widgetData);
        let backing = null, backedFor = '';
        const updateImage = (pixbuf) => {
            if (isActorDestroyed(widgetNode) || !pixbuf) return;
            const [w, h] = [Math.round(widgetNode.width), Math.round(widgetNode.height)];
            if (w <= 0 || h <= 0) return;
            const at = place(fit, pixbuf.get_width() / pixbuf.get_height(), w, h);
            // Its first frame stays behind a moving picture; blurring each one would cost too much.
            if (backedFor !== (at.backed ? `${w}x${h}` : '')) {
                backedFor = at.backed ? `${w}x${h}` : '';
                backing?.destroy();
                backing = at.backed ? createBacking(pixbuf, w, h, borderRadius) : null;
                if (backing) widgetNode.insert_child_at_index(backing, 0);
            }
            const part = crop(at.cut, pixbuf.get_width(), pixbuf.get_height(), w, h);
            imageActor.set({ x: at.x, y: at.y, width: at.width, height: at.height });
            paintPixbuf(imageActor, pixbuf.new_subpixbuf(part.x, part.y, part.width, part.height), at.width, at.backed ? Math.max(4, borderRadius - Math.min(at.x, at.y)) : borderRadius);
        };

        updateImage(iter.get_pixbuf());

        if (animateGif) {
            let consecutiveFailures = 0;
            let lastErrorMessage = '';
            const scheduleNextFrame = (delayMs) => {
                const validDelay = Math.max(10, Math.floor(delayMs && delayMs > 0 ? delayMs : GIF_FRAME_INTERVAL_MS));
                state.timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, validDelay, () => {
                    state.timerId = null;
                    if (isActorDestroyed(widgetNode)) return GLib.SOURCE_REMOVE;

                    let nextDelay = GIF_FRAME_INTERVAL_MS;
                    try {
                        if (iter.advance(null))
                            updateImage(iter.get_pixbuf());
                        consecutiveFailures = 0;
                        const rawDelay = iter.get_delay_time();
                        if (rawDelay && rawDelay > 0) nextDelay = Math.floor(rawDelay);
                    } catch (err) {
                        consecutiveFailures += 1;
                        lastErrorMessage = err.message;
                        if (consecutiveFailures >= MAX_CONSECUTIVE_FRAME_FAILURES) {
                            console.error(`GIF animation stopped after ${consecutiveFailures} consecutive frame failures; last error: ${lastErrorMessage}`);
                            return GLib.SOURCE_REMOVE;
                        }
                    }
                    scheduleNextFrame(nextDelay);
                    return GLib.SOURCE_REMOVE;
                });
            };

            const initialDelay = iter.get_delay_time();
            const validInitialDelay = (initialDelay && initialDelay > 0) ? Math.floor(initialDelay) : GIF_FRAME_INTERVAL_MS;
            scheduleNextFrame(validInitialDelay);
        }

        widgetNode.connect('notify::width', () => {
            if (!isActorDestroyed(widgetNode))
                scheduleDeferredUpdate(state, RESIZE_REPAINT_THROTTLE_MS, () => updateImage(iter.get_pixbuf()));
        });
        widgetNode.connect('notify::height', () => {
            if (!isActorDestroyed(widgetNode))
                scheduleDeferredUpdate(state, RESIZE_REPAINT_THROTTLE_MS, () => updateImage(iter.get_pixbuf()));
        });

        connectTimerCleanup(widgetNode, state);
    };

    const imagePath = widgetData.imagePath;
    (async () => {
        const file = Gio.File.new_for_path(imagePath);
        const stream = await new Promise((resolve, reject) => {
            file.read_async(GLib.PRIORITY_DEFAULT, null, (_source, result) => {
                try {
                    resolve(file.read_finish(result));
                } catch (error) {
                    reject(error);
                }
            });
        });
        const animation = await new Promise((resolve, reject) => {
            GdkPixbuf.PixbufAnimation.new_from_stream_async(stream, null, (_source, result) => {
                try {
                    resolve(GdkPixbuf.PixbufAnimation.new_from_stream_finish(result));
                } catch (error) {
                    reject(error);
                }
            });
        }).catch((error) => {
            stream.close_async(GLib.PRIORITY_DEFAULT, null, null);
            throw error;
        });
        stream.close_async(GLib.PRIORITY_DEFAULT, null, null);
        if (!isActorDestroyed(widgetNode)) startAnimation(animation);
    })().catch((e) => {
        console.error(`Failed to load GIF animation: ${e.message}`);
        if (!isActorDestroyed(widgetNode)) applyStaticFallback();
    });

    attachCaptionOverlay(widgetNode, widgetData, width, height, true);
    return widgetNode;
}


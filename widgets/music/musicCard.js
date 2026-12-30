import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import { parseCssColor, cssColorToRgba, resolveExplicitFontFamily, resolveWidgetForegroundColor } from '../../utils/widgetUtils.js';
import { createIconButton, connectControlButton } from './controls.js';
import { TINT_ALPHA } from '../../desktopGrid/glass.js';
import { SKIP_BACK_ICON, SKIP_FORWARD_ICON, PLAY_ICON } from './icons.js';
import { skipToNext, skipToPrevious, togglePlayPause } from './mpris.js';
import { notifyPlayPauseAllInstances, updateTimerLabel } from './playbackState.js';

const { ActorAlign, Orientation } = Clutter;

/** The album's colour, dark enough for white text to read on. */
function deep(color, alpha) {
    const { r, g, b } = parseCssColor(color);
    const light = 0.299 * r + 0.587 * g + 0.114 * b;
    const k = light > 0.42 ? 0.42 / light : 1;
    return `rgba(${[r, g, b].map(v => Math.round(v * k * 255)).join(',')},${alpha})`;
}

/** Builds the wide card (art beside the text) or the square one (art filling the card). */
export function buildMusicCard(config, state, width, height, wide) {
    // Art over the text in a tall card.
    const tall = height / width > 1.35;
    const u = Math.max(0.85, Math.min(1.6, (tall ? width : height) / 142));
    const px = v => Math.round(v * u);
    const radius = config.appliedBorderRadius;
    const family = resolveExplicitFontFamily(config);
    const ink = a => cssColorToRgba(wide || tall ? resolveWidgetForegroundColor(config) : '#ffffff', a);
    const text = (size, weight, alpha) => {
        const l = new St.Label({ text: '', style: `${family ? `font-family: ${family};` : ''} font-size: ${px(size)}px; font-weight: ${weight}; color: ${ink(alpha)}; font-feature-settings: "tnum";` });
        l.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        return l;
    };
    const box = (orientation, gap, props = {}) => new St.BoxLayout({ orientation, style: `spacing: ${px(gap)}px;`, ...props });

    // Coloured by the album while something plays.
    const wash = new St.Widget({ x_expand: true, y_expand: true, opacity: 0 });
    state.container.add_child(wash);
    let washed = false;
    const sheer = Math.min(1, (config.cardAlpha ?? TINT_ALPHA) / TINT_ALPHA);
    state.refreshBackground = () => {
        const color = config.coverBackground === false || config.overrideColors === true ? null : state.albumColor;
        if (color) {
            wash.style = `border-radius: ${radius}px; background-gradient-direction: horizontal; background-gradient-start: ${deep(color, 0.85 * sheer)}; background-gradient-end: ${deep(color, 0.45 * sheer)};`;
        }
        if (washed === Boolean(color)) return;
        washed = Boolean(color);
        wash.ease({ opacity: washed ? 255 : 0, duration: 450, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
    };

    const pad = Math.min(14, px(14));
    const compact = height < 100;
    const artSize = Math.round(wide ? Math.min(height - pad * 2, width * 0.4) : tall ? Math.min(width - pad * 2, height - px(130)) : Math.min(width, height));
    const side = wide ? width - pad * 2 - artSize - px(14) : width - pad * 2;
    state.artRadius = wide || tall ? Math.max(8, radius - pad / 2) : radius;
    const note = new St.Icon({ icon_name: 'audio-x-generic-symbolic', icon_size: Math.round(artSize * 0.32), style: `color: ${ink(0.45)};`, x_expand: true, y_expand: true, x_align: ActorAlign.CENTER, y_align: ActorAlign.CENTER });
    const art = new St.Widget({ x_expand: true, y_expand: true });
    state.backgroundLayer = art;

    const title = state.titleLabel = text(wide ? 16 : 14, 600, 1);
    const artist = state.artistLabel = text(13, 400, 0.65);
    title.y_align = artist.y_align = ActorAlign.CENTER;

    const button = (name, size, action) => {
        const b = createIconButton(name, px(size), 0, ink(1));
        connectControlButton(b, state, action);
        return b;
    };
    const play = button(PLAY_ICON, wide && !compact ? 22 : 20, () => { notifyPlayPauseAllInstances(state.currentPlayer); togglePlayPause(state.currentPlayer); });
    state.playPauseIcon = play.iconRef;
    // Icons take 17, 22 and 17; the space between them gives way first.
    const spread = Math.max(4, Math.min(compact ? 8 : 18, (side / u - 60) / 2));
    const controls = box(Orientation.HORIZONTAL, spread, { x_align: ActorAlign.CENTER, y_align: ActorAlign.CENTER });
    if (!compact) controls.add_child(button(SKIP_BACK_ICON, 17, () => skipToPrevious(state.currentPlayer)));
    controls.add_child(play);
    if (!compact) controls.add_child(button(SKIP_FORWARD_ICON, 17, () => skipToNext(state.currentPlayer)));
    controls.visible = config.showControls !== false;

    const track = px(4);
    state.progressBg = new St.Widget({ x_expand: true, height: track, style: `border-radius: ${track}px; background-color: ${ink(0.2)};` });
    state.progressFill = new St.Widget({ height: track, width: 0, style: `border-radius: ${track}px; background-color: ${ink(0.9)};` });
    state.progressBg.add_child(state.progressFill);
    state.progressBg.connect('notify::width', () => updateTimerLabel(state));
    const progress = box(Orientation.VERTICAL, 4, { x_expand: true });
    progress.add_child(state.progressBg);
    if (height >= 170 || (wide && width - artSize > 260 && !compact)) {
        const times = box(Orientation.HORIZONTAL, 0, { x_expand: true });
        state.timerLabelLeft = text(11, 400, 0.6);
        state.timerLabelLeft.x_expand = true;
        state.timerLabelRight = text(11, 400, 0.6);
        times.add_child(state.timerLabelLeft);
        times.add_child(state.timerLabelRight);
        progress.add_child(times);
    }

    const words = box(Orientation.VERTICAL, 1, { x_expand: true, y_align: ActorAlign.CENTER });
    words.add_child(title);
    words.add_child(artist);
    let shade = null;
    if (tall) {
        const column = box(Orientation.VERTICAL, 12, { x_expand: true, y_expand: true, y_align: ActorAlign.CENTER });
        column.style += ` padding: ${pad}px;`;
        const frame = new St.Widget({ layout_manager: new Clutter.BinLayout(), width: artSize, height: artSize, x_align: ActorAlign.CENTER, style: `border-radius: ${state.artRadius}px; background-color: ${ink(0.08)};` });
        frame.add_child(note);
        frame.add_child(art);
        [frame, words, progress, controls].forEach(c => column.add_child(c));
        state.container.add_child(column);
    } else if (wide) {
        const row = box(Orientation.HORIZONTAL, 14, { x_expand: true, y_expand: true });
        row.style += ` padding: ${pad}px;`;
        const frame = new St.Widget({ layout_manager: new Clutter.BinLayout(), width: artSize, height: artSize, y_align: ActorAlign.CENTER, style: `border-radius: ${state.artRadius}px; background-color: ${ink(0.08)};` });
        frame.add_child(note);
        frame.add_child(art);
        row.add_child(frame);
        if (compact) {
            words.visible = side > 90;
            row.add_child(words);
            row.add_child(controls);
        } else {
            const beside = box(Orientation.VERTICAL, height < 125 ? 5 : 10, { x_expand: true, y_align: ActorAlign.CENTER });
            [words, progress, controls].forEach(c => beside.add_child(c));
            row.add_child(beside);
        }
        state.container.add_child(row);
    } else {
        note.y_align = ActorAlign.CENTER;
        note.translation_y = -px(16);
        shade = new St.Widget({ x_expand: true, y_expand: true, opacity: 0, style: `border-radius: ${radius}px; background-gradient-direction: vertical; background-gradient-start: rgba(0,0,0,0.05); background-gradient-end: rgba(0,0,0,0.78);` });
        const foot = box(Orientation.VERTICAL, 8, { x_expand: true, y_expand: true, y_align: ActorAlign.END });
        foot.style += ` padding: ${pad}px;`;
        [words, ...(compact ? [] : [progress]), controls].forEach(c => foot.add_child(c));
        [note, art, shade, foot].forEach(c => state.container.add_child(c));
    }

    state.onState = () => {
        const idle = !state.currentPlayer || state.playbackStatus === 'Stopped';
        if (idle) {
            title.text = 'Nothing playing';
            artist.text = 'Play a song';
        }
        artist.visible = artist.text !== '' && artist.text !== 'Unknown Artist';
        progress.visible = !idle;
        controls.visible = !idle && config.showControls !== false;
        shade?.ease({ opacity: state.artworkCss ? 255 : 0, duration: 250, mode: Clutter.AnimationMode.EASE_OUT_QUAD });
    };
    state.onState();
}

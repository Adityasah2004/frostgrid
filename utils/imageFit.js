// Where a picture goes inside a card. No Shell imports, so it can be tested on its own.

/** The choices, as shown in the menus. A card without one fills, as cards always did. */
export const FITS = [['auto', 'Auto'], ['fill', 'Fill'], ['top', 'Fill, Keep Top'], ['fit', 'Fit'], ['stretch', 'Stretch']];
export const fitOf = card => FITS.some(([id]) => id === card.fit) ? card.fit : 'fill';

// Auto fills while no more than this share of the picture would be cut off.
const CUT = 0.22;

function inside(aspect, width, height, margin = 0) {
    const [w, h] = [width - margin * 2, height - margin * 2];
    const size = aspect > w / h ? [w, w / aspect] : [h * aspect, h];
    const [pw, ph] = size.map(v => Math.max(1, Math.round(v)));
    return { x: Math.round((width - pw) / 2), y: Math.round((height - ph) / 2), width: pw, height: ph };
}

/**
 * The box a picture of this aspect is drawn in, what happens to the parts that don't fit it
 * (`cut`: 'middle', 'top', or null when it is drawn whole), and whether a blurred copy goes behind.
 */
export function place(fit, aspect, width, height) {
    const whole = { x: 0, y: 0, width, height };
    const card = width / height;
    if (fit === 'stretch') return { ...whole, cut: null, backed: false };
    if (fit === 'fit') return { ...inside(aspect, width, height), cut: null, backed: false };
    if (fit === 'auto' && 1 - Math.min(aspect / card, card / aspect) > CUT)
        return { ...inside(aspect, width, height, Math.max(6, Math.round(Math.min(width, height) * 0.045))), cut: null, backed: true };
    return { ...whole, cut: fit === 'top' && aspect < card ? 'top' : 'middle', backed: false };
}

/** The part of a picture, in its own pixels, that shows for a `cut`. */
export function crop(cut, pictureWidth, pictureHeight, width, height) {
    if (!cut) return { x: 0, y: 0, width: pictureWidth, height: pictureHeight };
    const scale = Math.min(pictureWidth / width, pictureHeight / height);
    const [w, h] = [Math.max(1, Math.min(pictureWidth, Math.round(width * scale))), Math.max(1, Math.min(pictureHeight, Math.round(height * scale)))];
    return { x: Math.floor((pictureWidth - w) / 2), y: cut === 'top' ? 0 : Math.floor((pictureHeight - h) / 2), width: w, height: h };
}

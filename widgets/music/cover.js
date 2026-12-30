import { resolveWidgetBackgroundColor } from '../../utils/widgetUtils.js';
import { isActorDestroyed } from '../../utils/actorLifecycle.js';
import { extractDominantColor, ensureLocalArtwork } from './artwork.js';

export function setAlbumColor(state, color) {
    if (state.albumColor === color) return;
    state.albumColor = color;
    if (state.refreshBackground) state.refreshBackground();
}

// Single source of truth for artwork layer CSS -- all style writes must go through here.
export function resolveArtworkLayerStyle(state) {
    const borderRadius = state.artRadius !== undefined ? `${state.artRadius}px` : state.config.appliedBorderRadius !== undefined ? `${state.config.appliedBorderRadius}px` : '0px';
    const backgroundColor = resolveWidgetBackgroundColor(state.config);
    const artworkCss = state.artworkCss || '';
    return `${artworkCss}background-color: ${backgroundColor}; border-radius: ${borderRadius};`;
}

export function applyArtworkToBackground(backgroundLayer, artUrl, config, state) {
    const styleSignature = `${config.appliedBorderRadius !== undefined ? config.appliedBorderRadius : '0px'}|${resolveWidgetBackgroundColor(config)}|${artUrl || ''}`;

    const applyStyle = (localPath) => {
        if (!state.container || isActorDestroyed(state.container)) return;
        if (localPath && localPath === state.lastAppliedArtPath && styleSignature === state.lastAppliedArtStyleSignature) return;

        state.lastAppliedArtPath = localPath;
        state.lastAppliedArtStyleSignature = styleSignature;

        if (!localPath) {
            state.artworkCss = null;
            backgroundLayer.style = resolveArtworkLayerStyle(state);
            setAlbumColor(state, null);
            return;
        }
        const imageUrl = localPath.startsWith('file://') ? localPath : `file://${localPath}`;
        state.artworkCss = `background-image: url("${imageUrl}"); background-size: cover; `;
        backgroundLayer.style = resolveArtworkLayerStyle(state);

        extractDominantColor(localPath).then(color => {
            if (isActorDestroyed(state.container) || state.lastAppliedArtPath !== localPath) return;
            setAlbumColor(state, color);
        });
    };

    if (!artUrl) {
        applyStyle(null);
        return;
    }

    ensureLocalArtwork(artUrl, state, applyStyle);
}

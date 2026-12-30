import St from 'gi://St';
import Clutter from 'gi://Clutter';
import { attachButtonFeedback } from '../../shell/widgetUIUtils.js';
import { BUTTON_PRIMARY } from '../../desktopGrid/constants.js';

const BORDER_RADIUS_PILL = 99;

export function createIconButton(iconName, iconSize, buttonMargin, textColor) {
    const button = new St.Button({
        reactive: true,
        can_focus: true,
        style: `margin: 0px ${buttonMargin}px; border-radius: ${BORDER_RADIUS_PILL}px;`,
    });

    const icon = new St.Icon({
        icon_name: iconName,
        icon_size: iconSize,
        style: `color: ${textColor};`,
    });

    button.set_child(icon);
    button.iconRef = icon;
    attachButtonFeedback(button);
    return button;
}

export function connectControlButton(button, state, action) {
    button.connect('button-press-event', (_actor, event) => {
        if (event.get_button() !== BUTTON_PRIMARY) return Clutter.EVENT_PROPAGATE;
        if (!state.container.editMode) {
            action();
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    });
}

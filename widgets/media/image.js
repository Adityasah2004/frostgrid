import Clutter from 'gi://Clutter';
import { WidgetActor } from '../../shell/widgetUIUtils.js';
import { fitOf } from '../../utils/imageFit.js';
import { DEFAULT_CORNER_RADIUS_PX } from '../../utils/widgetUtils.js';
import { attachCaptionOverlay } from './mediaCommon.js';
import { createPicture } from './picture.js';

export function createStaticImageNode(widgetData, width, height, x, y) {
    const node = new WidgetActor({ x, y, width, height, reactive: true, layout_manager: new Clutter.BinLayout() });
    node.set_clip_to_allocation(true);
    node.add_child(createPicture(widgetData.imagePath, fitOf(widgetData), widgetData.appliedBorderRadius ?? DEFAULT_CORNER_RADIUS_PX, width, height));
    attachCaptionOverlay(node, widgetData, width, height);
    return node;
}

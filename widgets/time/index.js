import { createDigitalTimeNode } from './timeDigital.js';
import { createWorldTimeNode } from './timeWorld.js';
import { createAnalogClockNode } from '../cards/analogClock.js';
import { createMondNode } from '../cards/mond.js';

export { createDigitalTimeNode } from './timeDigital.js';
export { createWorldTimeNode } from './timeWorld.js';

export function createTimeNode(widgetData, width, height, xPosition, yPosition) {
    if (widgetData.layout === 'mond')
        return createMondNode(widgetData, width, height, xPosition, yPosition);
    if (widgetData.layout === 'analog')
        return createAnalogClockNode(widgetData, width, height, xPosition, yPosition);
    if (widgetData.layout === 'world' || widgetData.type === 'worldClock') {
        return createWorldTimeNode(widgetData, width, height, xPosition, yPosition);
    }
    return createDigitalTimeNode(widgetData, width, height, xPosition, yPosition);
}

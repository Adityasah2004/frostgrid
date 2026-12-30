import { createTimeNode } from '../widgets/time/index.js';
import { createWeatherNode } from '../widgets/cards/weather.js';
import { createMusicNode } from '../widgets/music/index.js';
import { createNotesNode } from '../widgets/notes.js';
import { createClipboardNode } from '../widgets/clipboard.js';
import { createCalendarNode } from '../widgets/calendar.js';
import { createQuotesNode } from '../widgets/quotes.js';
import { createCpuRamNode, createNetworkSpeedNode } from '../widgets/cards/gauges.js';
import { createSystemDashboardNode } from '../widgets/system/systemDashboard.js';
import { createPomodoroNode } from '../widgets/pomodoro.js';
import { createPomodoroFocusNode } from '../widgets/pomodoroFocus.js';
import { createAppLauncherNode } from '../widgets/appLauncher.js';
import { createScreenTimeNode } from '../widgets/screenTimeWidget.js';
import { createCalendarGridNode } from '../widgets/calendarGrid.js';
import { createTodoNode } from '../widgets/cards/tasks.js';
import { createGithubNode } from '../widgets/github.js';
import { createSunScheduleNode } from '../widgets/solarSchedule.js';
import { createRssHeadlinesNode } from '../widgets/rssHeadlines.js';
import { createMoodNode } from '../widgets/moodLogger.js';
import {
    createStaticImageNode,
    createAnimatedImageNode,
    createSlideshowNode
} from '../widgets/media/index.js';
import { createBatteryNode } from '../widgets/cards/battery.js';
import { createUpNextNode } from '../widgets/cards/upNext.js';
import { createLyricsNode } from '../widgets/cards/lyrics.js';
import { createMoonNode } from '../widgets/cards/moon.js';
import { createHabitsNode } from '../widgets/cards/habits.js';
import { createTimerNode, createStopwatchNode, createCountdownNode } from '../widgets/cards/timers.js';
import { createControlsNode } from '../widgets/cards/controls.js';
import { createStorageNode, createRingsNode } from '../widgets/cards/system.js';
import { createTodayNode } from '../widgets/cards/today.js';
import { isAnimatedImageFile } from '../utils/widgetUtils.js';

const WIDGET_CREATORS = {
    'battery': createBatteryNode,
    'up-next': createUpNextNode,
    'lyrics': createLyricsNode,
    'moon': createMoonNode,
    'habits': createHabitsNode,
    'timer': createTimerNode,
    'stopwatch': createStopwatchNode,
    'countdown': createCountdownNode,
    'controls': createControlsNode,
    'storage': createStorageNode,
    'rings': createRingsNode,
    'today': createTodayNode,
    'time': (data, w, h, x, y) => createTimeNode(data, w, h, x, y),
    'weather': createWeatherNode,
    'music': (data, w, h, x, y) => createMusicNode(data, w, h, x, y),
    'notes': (data, w, h, x, y) => createNotesNode(data, w, h, x, y),
    'clipboard': (data, w, h, x, y) => createClipboardNode(data, w, h, x, y),
    'cpu-ram': createCpuRamNode,
    'network-speed': createNetworkSpeedNode,
    'system-dashboard': (data, w, h, x, y) => createSystemDashboardNode(data, w, h, x, y),
    'pomodoro': (data, w, h, x, y) => createPomodoroNode(data, w, h, x, y),
    'pomodoro-focus': (data, w, h, x, y) => createPomodoroFocusNode(data, w, h, x, y),
    'app-launcher': (data, w, h, x, y) => createAppLauncherNode(data, w, h, x, y),
    'calendar': (data, w, h, x, y) => createCalendarNode(data, w, h, x, y),
    'quotes': (data, w, h, x, y) => createQuotesNode(data, w, h, x, y),
    'screen-time': (data, w, h, x, y) => createScreenTimeNode(data, w, h, x, y),
    'calendar-grid': (data, w, h, x, y) => createCalendarGridNode(data, w, h, x, y),
    'todo': createTodoNode,
    'github': (data, w, h, x, y) => createGithubNode(data, w, h, x, y),
    'sun-schedule': (data, w, h, x, y) => createSunScheduleNode(data, w, h, x, y),
    'rss-headlines': (data, w, h, x, y) => createRssHeadlinesNode(data, w, h, x, y),
    'rss-feed': (data, w, h, x, y) => createRssHeadlinesNode(data, w, h, x, y),
    'mood': (data, w, h, x, y) => createMoodNode(data, w, h, x, y),
    'slideshow': (data, w, h, x, y) => createSlideshowNode(data, w, h, x, y),
    'image': (data, w, h, x, y) => {
        if (data.imagePath && isAnimatedImageFile(data.imagePath)) {
            const shouldAnimate = data.animateGif !== undefined ? data.animateGif : (data.globalAnimateGif !== false);
            return createAnimatedImageNode(data, w, h, x, y, shouldAnimate);
        }
        return createStaticImageNode(data, w, h, x, y);
    },
};

export function createWidgetNode(data, width, height, x, y) {
    const creator = WIDGET_CREATORS[data.type];
    if (!creator) {
        console.error(`Unknown widget type: ${data.type}`);
        return null;
    }
    return creator(data, width, height, x, y);
}

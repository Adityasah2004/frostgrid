import St from 'gi://St';
import Clutter from 'gi://Clutter';
import { createCard } from './cards/kit.js';
import { layDial } from './cards/dial.js';
import { buildPomodoroPhaseConfig, createPomodoroTimer, formatSeconds, getPhaseDurationSeconds, getSessionsBeforeLongBreak } from './pomodoroShared.js';

const PHASES = buildPomodoroPhaseConfig('Focus', 'Short Break');

export function createPomodoroNode(config, w, h, x, y) {
    let label = null, area = null, phase = '';
    const timer = createPomodoroTimer(config, PHASES, () => {
        if (ui.gone()) return;
        if (timer.state.phase !== phase) { ui.refresh(); return; }
        label.text = formatSeconds(timer.state.secondsRemaining);
        area?.queue_repaint();
    });
    const { state } = timer;
    const then = run => () => { run(); ui.refresh(); };
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        phase = state.phase;
        const size = Math.max(4, Math.min(10, Math.min(width, height) * 0.04));
        const dots = Math.min(width, height) < 90 && width / height < 1.6 ? null : ui.row([...Array(getSessionsBeforeLongBreak(config)).keys()].map(i => new St.Widget({
            width: size, height: size, y_align: Clutter.ActorAlign.CENTER, style: `border-radius: ${size}px; background-color: ${i < state.completedSessions ? ui.accent : ui.ink(0.2)};`,
        })), { gap: size * 0.8 / ui.u, x_align: width / height > 1.6 ? Clutter.ActorAlign.START : Clutter.ActorAlign.CENTER });
        ({ label, area } = layDial(ui, width, height, {
            value: () => 1 - state.secondsRemaining / getPhaseDurationSeconds(PHASES, config, state.phase),
            time: formatSeconds(state.secondsRemaining), caption: PHASES[state.phase].label, dots,
            buttons: [
                { icon: 'view-refresh-symbolic', run: then(timer.resetCurrentPhase) },
                { main: true, icon: state.isRunning ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic', run: then(() => state.isRunning ? timer.stopTimer() : timer.startTimer()) },
                { icon: 'media-skip-forward-symbolic', run: then(timer.advanceToNextPhase) },
            ],
        }));
    }, { padding: 10 });
    ui.cleanup(() => timer.stopTimer());
    ui.refresh();
    return ui.node;
}

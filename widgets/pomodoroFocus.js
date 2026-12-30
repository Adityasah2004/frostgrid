import St from 'gi://St';
import Clutter from 'gi://Clutter';
import { createCard, ring, spacer } from './cards/kit.js';
import { cssColorToRgba, resolveTextOnAccentColor } from '../utils/widgetUtils.js';
import {
    PHASE_SHORT_BREAK, PHASE_WORK, buildPomodoroPhaseConfig, createPomodoroTimer, formatSeconds, getPhaseDurationSeconds, getSessionsBeforeLongBreak,
} from './pomodoroShared.js';

const { CENTER } = Clutter.ActorAlign;
const PHASES = buildPomodoroPhaseConfig('Work', 'Break');

export function createPomodoroFocusNode(config, w, h, x, y) {
    let label = null, area = null, phase = '';
    const timer = createPomodoroTimer(config, PHASES, () => {
        if (ui.gone()) return;
        if (timer.state.phase !== phase) { ui.refresh(); return; }
        label.text = formatSeconds(timer.state.secondsRemaining);
        area.queue_repaint();
    });
    const { state } = timer;
    const then = run => () => { run(); ui.refresh(); };
    const ui = createCard(config, w, h, x, y, (ui, width, height) => {
        phase = state.phase;
        const tall = height > width * 0.95;
        const size = Math.floor(tall ? Math.min(width, height - 150 * ui.u) : Math.min(height, width * 0.42));
        const thick = Math.max(4, size * 0.06);
        label = ui.text(formatSeconds(state.secondsRemaining), { px: ui.fit('00:00', size * 0.68, size * 0.4, { weight: 300 }), weight: 300, digits: true, x_align: CENTER });
        const face = new St.Widget({ layout_manager: new Clutter.BinLayout(), width: size, height: size, x_align: CENTER, y_align: CENTER });
        area = ui.draw((cr, a, b) => ring(cr, a / 2, b / 2, a / 2 - thick / 2 - 1, thick, 1 - state.secondsRemaining / getPhaseDurationSeconds(PHASES, config, state.phase), ui.accent), { x_expand: true, y_expand: true });
        face.add_child(area);
        face.add_child(ui.column([label, ...(size > 90 ? [ui.text(PHASES[state.phase].label, { px: Math.max(11, size * 0.08), alpha: 0.6, x_align: CENTER })] : [])], { gap: 0, x_expand: true, y_expand: true, x_align: CENTER, y_align: CENTER }));

        const pick = (which, on) => ui.wordButton(PHASES[which].label, then(() => timer.switchToPhase(which)), { x_expand: true, background: on ? cssColorToRgba(ui.accent, 0.35) : null, fill: 0.06, size: 12 });
        const pair = children => { const r = ui.row(children, { gap: 6, x_expand: true }); r.layout_manager.homogeneous = true; return r; };
        const side = height > 96 || tall;
        const done = ui.text(`${state.completedSessions} of ${getSessionsBeforeLongBreak(config)} done`, { size: 12, alpha: 0.6, x_align: CENTER });
        const [toggle, reset] = [then(() => state.isRunning ? timer.stopTimer() : timer.startTimer()), then(timer.resetCurrentPhase)];
        const working = state.phase === PHASE_WORK;
        // Too narrow for two words side by side: one button for the phase, and icons.
        const narrow = !tall && width - size - 16 < 122 * ui.u;
        const lines = narrow ? [
            ...(side ? [ui.wordButton(PHASES[state.phase].label, then(() => timer.switchToPhase(working ? PHASE_SHORT_BREAK : PHASE_WORK)), { x_expand: true, size: 12, background: cssColorToRgba(ui.accent, 0.35) }), done, spacer()] : []),
            ui.row([ui.button(ui.icon('view-refresh-symbolic', { size: 13 }), reset, { round: 28 }), ui.button(ui.icon(state.isRunning ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic', { size: 15, color: resolveTextOnAccentColor(ui.accent) }), toggle, { round: 34, background: ui.accent })], { gap: 8, x_align: CENTER }),
        ] : [
            ...(side ? [pair([pick(PHASE_WORK, working), pick(PHASE_SHORT_BREAK, !working)]), done, ...(tall ? [] : [spacer()])] : []),
            pair([
                ui.wordButton(state.isRunning ? 'Pause' : 'Start', toggle, { x_expand: true, size: 12, background: ui.accent, color: resolveTextOnAccentColor(ui.accent) }),
                ui.wordButton('Reset', reset, { x_expand: true, size: 12 }),
            ]),
        ];
        const controls = ui.column(lines, { gap: 8, x_expand: true, y_expand: !tall && side, ...(side ? {} : { y_align: CENTER }) });
        ui.body.add_child(tall
            ? ui.column([face, controls], { gap: 14, x_expand: true, y_expand: true, y_align: CENTER })
            : ui.row([face, controls], { gap: 16, x_expand: true, y_expand: true }));
    }, { padding: 12 });
    ui.cleanup(() => timer.stopTimer());
    ui.refresh();
    return ui.node;
}

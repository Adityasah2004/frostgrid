// Springs described the way Apple does: `response` is how fast, in seconds, and `damping` 1 means no overshoot.
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Spring {
    constructor(value) { this.value = this.target = value; this.velocity = 0; this.response = 0.35; this.damping = 1; }
    /** Changes where it is going. It starts from where it is now and keeps its speed, so it can be redirected at any time. */
    to(target, { velocity, response = 0.35, damping = 1 } = {}) {
        this.target = target;
        this.response = response;
        this.damping = damping;
        if (velocity !== undefined) this.velocity = velocity;
        if (calm.matches) this.set(target);
    }
    set(value) { this.value = this.target = value; this.velocity = 0; }
    get resting() { return Math.abs(this.target - this.value) < 0.1 && Math.abs(this.velocity) < 4; }
    step(seconds) {
        const w = 2 * Math.PI / this.response;
        for (let left = seconds; left > 0; left -= 1 / 240) {
            const dt = Math.min(left, 1 / 240);
            this.velocity += (w * w * (this.target - this.value) - 2 * this.damping * w * this.velocity) * dt;
            this.value += this.velocity * dt;
        }
        if (this.resting) this.set(this.target);
    }
}

const moving = new Map();
let last = 0;
function frame(now) {
    const seconds = Math.min(0.032, (now - last) / 1000);
    last = now;
    for (const [owner, { springs, draw }] of moving) {
        springs.forEach(s => s.step(seconds));
        draw();
        if (springs.every(s => s.resting)) moving.delete(owner);
    }
    if (moving.size) requestAnimationFrame(frame);
}
/** Runs a group of springs until they rest, calling `draw` on every frame. */
export function run(owner, springs, draw) {
    if (!moving.size) { last = performance.now(); requestAnimationFrame(frame); }
    moving.set(owner, { springs, draw });
}

/** Speed of a pointer over its last 80 ms, in pixels a second. */
export class Track {
    points = [];
    add(e) { this.points.push([e.timeStamp, e.clientX, e.clientY]); while (this.points.length > 2 && e.timeStamp - this.points[0][0] > 80) this.points.shift(); }
    speed(e) {
        const [t, x, y] = this.points[0] ?? [e.timeStamp, e.clientX, e.clientY];
        const s = (e.timeStamp - t) / 1000;
        return s < 0.008 || s > 0.2 ? [0, 0] : [(e.clientX - x) / s, (e.clientY - y) / s];
    }
}
/** How much further something thrown at this speed would travel. */
export const project = (velocity, rate = 0.99) => velocity / 1000 * rate / (1 - rate);
/** Past a limit the card follows less and less. */
export function soften(value, low, high, size) {
    const over = value < low ? value - low : value > high ? value - high : 0;
    if (!over) return value;
    return (over < 0 ? low : high) + over * size * 0.55 / (size + 0.55 * Math.abs(over));
}

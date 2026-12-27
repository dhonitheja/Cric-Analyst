/* The bowler's release: when the finger really went down, how good that was, and when it is too late to wait for it.
   No page code, so tests run it in Node. Times are seconds, except an event's own time stamp, which is milliseconds. */
import { CUE, LATE, METER, PERFECT } from '../engine/sim.js';

const GOOD = .12, GRACE = .35, FRAMES = 3;

/** When the key or finger went down, not when the busy page got round to it. A stamp from another clock, or older than `old`, is not believed. */
export const pressedAt = (stamp, now, old = .25) => { const t = stamp / 1000; return t <= now && now - t < old ? t : now; };

/** Whether to call the no-ball without a release: the time is up, and a press made in time has had the chance to arrive.
    On a slow device that chance is counted in frames, because a press waits there while frames are drawn.
    ponytail: three frames held at 40 times slower than a computer. If taps still get lost on a real phone, raise FRAMES. */
export const overdue = (t, frames, late = LATE) => t > CUE + late + GRACE && frames > FRAMES;

/** What to tell the bowler: [grade, detail]. tap is seconds from the perfect moment, or null if there was no release. */
export function grade(tap, late = LATE) {
  if (tap === null) return ['No-ball', 'Not released in time'];
  const off = Math.abs(tap), detail = `${Math.round(off * 1000)} ms ${tap < 0 ? 'before' : 'after'} the mark`;
  if (tap > late) return ['No-ball', detail];
  if (off <= PERFECT) return ['Perfect', 'Right on the mark'];
  return [off <= GOOD ? 'Good' : tap < 0 ? 'Early' : 'Late', detail];
}

/** The coloured bands of the timing bar, as a CSS background. They sit exactly where grade() draws its lines. */
export function bands(late = LATE) {
  const at = tap => `${(Math.min(1, Math.max(0, (CUE + tap - METER[0]) / (METER[1] - METER[0]))) * 100).toFixed(2)}%`;
  const stops = [['off', -9, -GOOD], ['good', -GOOD, -PERFECT], ['perfect', -PERFECT, PERFECT], ['good', PERFECT, GOOD], ['off', GOOD, late], ['no', late, 9]];
  return `linear-gradient(90deg, ${stops.map(([c, a, b]) => `var(--${c}) ${at(a)} ${at(b)}`).join(', ')})`;
}

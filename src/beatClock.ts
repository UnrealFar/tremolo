/** Schedule against Web Audio time while keeping a short queue of future beats. */
export function startBeatClock(context: AudioContext, start: number, interval: number, schedule: (index: number, time: number) => void) {
  let next = 0;
  function tick() {
    const now = context.currentTime;
    // Skip elapsed beats after a stalled or backgrounded tab instead of bursting.
    next = Math.max(next, Math.ceil((now - start) / interval));
    while (start + next * interval <= now + 0.12) {
      schedule(next, start + next * interval);
      next++;
    }
  }
  tick();
  const timer = window.setInterval(tick, 25);
  return () => window.clearInterval(timer);
}

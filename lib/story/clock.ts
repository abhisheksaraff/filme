// lib/story/clock.ts
// One clock for everything that moves in a story, so the background and the pictures are drawn together and all stop when it is
// paused.
type Tick = (seconds: number, passed: number) => void;

export class StoryClock {
  /** Seconds the story has been moving, not counting pauses. */
  now = 0;
  private ticks = new Set<Tick>();
  private frame = 0;
  private last = 0;
  private going = false;

  /** Calls back before every picture the screen shows, until the returned function is called. */
  add(tick: Tick): () => void {
    this.ticks.add(tick);
    return () => {
      this.ticks.delete(tick);
    };
  }

  run(on: boolean): void {
    if (on === this.going) return;
    this.going = on;
    cancelAnimationFrame(this.frame);
    if (!on) return;
    this.last = performance.now();
    const step = (at: number) => {
      this.frame = requestAnimationFrame(step);
      // After a long gap (the app was in the background) it goes on from where it was rather than jumping.
      const passed = Math.min(0.1, Math.max(0, (at - this.last) / 1000));
      this.last = at;
      this.now += passed;
      for (const tick of this.ticks) tick(this.now, passed);
    };
    this.frame = requestAnimationFrame(step);
  }
}

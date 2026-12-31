/**
 * Who may move at once in a long list of avatars. Browsers allow only a few 3D drawings and
 * phones get slow, so the others stand still and wait for their turn.
 * What somebody taps is never pushed out by what only scrolled into view.
 */
export interface Slot {
  tapped: boolean;
  set: (on: boolean) => void;
}
export class LiveSlots {
  private wishes: Slot[] = [];
  private on = new Set<Slot>();
  constructor(private readonly most: () => number) {}
  /** Returns how to leave. */
  join(s: Slot) {
    this.wishes.push(s);
    this.share();
    return () => {
      this.wishes = this.wishes.filter((x) => x !== s);
      this.share();
    };
  }
  private share() {
    const tapped = this.wishes.filter((x) => x.tapped).reverse();
    // Without a tap the first one keeps its place: nothing jumps while scrolling.
    const next = new Set([...tapped, ...this.wishes.filter((x) => !x.tapped)].slice(0, this.most())); // prettier-ignore
    const was = this.on;
    this.on = next;
    for (const s of was) if (!next.has(s)) s.set(false);
    for (const s of next) if (!was.has(s)) s.set(true);
  }
}
export const liveSlots = new LiveSlots(() =>
  matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 4) < 4 ? 1 : 3,
);

/**
 * Two rings that turn slowly, each at its own pace. The sizes leave room for the largest face and
 * its name on both rings and in the middle, so nobody ever passes over somebody else
 * (orbit.test.ts turns them all the way round).
 */
export interface OrbitShape {
  height: number;
  /** Faces with their name: how wide and high they are. */
  node: [number, number];
  me: [number, number];
  inner: { count: number; rx: number; ry: number; turns: boolean };
  outer: { count: number; rx: number; ry: number };
}
export function orbitShape(width: number): OrbitShape {
  if (width >= 760) {
    const rx = Math.min(width / 2 - 58, 520);
    return {
      height: 620,
      node: [96, 90],
      me: [104, 128],
      inner: { count: 4, rx: Math.max(150, rx * 0.44), ry: 146, turns: true },
      outer: { count: rx > 400 ? 10 : 8, rx, ry: 256 },
    };
  }
  // On a phone the ring near you stands still, above and below: there is no room to pass beside.
  return {
    height: 540,
    node: [width < 340 ? 62 : 72, 72],
    me: [80, 90],
    inner: { count: 2, rx: 0, ry: 90, turns: false },
    outer: { count: 6, rx: Math.min(width / 2 - 38, 190), ry: 226 },
  };
}
/** Where the faces stand when the rings have turned by so many degrees, from the middle. */
export function orbitPlaces(s: OrbitShape, near: number, far: number, degrees: number) {
  const ring = (n: number, rx: number, ry: number, start: number) =>
    Array.from({ length: n }, (_, k) => {
      const a = ((k / n) * 360 + start) * (Math.PI / 180);
      return [rx * Math.cos(a), ry * Math.sin(a)] as const;
    });
  return [
    ...ring(near, s.inner.rx, s.inner.ry, s.inner.turns ? 45 - degrees * 1.6 : -90),
    ...ring(far, s.outer.rx, s.outer.ry, -90 + (s.inner.turns ? 0 : 30) + degrees),
  ];
}

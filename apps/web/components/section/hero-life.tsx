/**
 * What moves behind the words of a page's large card (docs/section-looks.md): slow rays of light and
 * two waves that drift along the bottom edge. It sits behind everything, never takes a click, and
 * stands still under reduced motion. The card needs `relative overflow-hidden`.
 */
export function HeroLife({ rays = true }: { rays?: boolean }) {
  return (
    <span aria-hidden className="sc-life">
      {rays ? <span className="sc-rays" /> : null}
      <span className="sc-life-wave" />
      <span className="sc-life-wave sc-life-wave-2" />
    </span>
  );
}

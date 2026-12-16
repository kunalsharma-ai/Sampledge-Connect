/** Page-wide backdrop for the public site: drifting aurora fields, a fading grid and grain. */
export function PublicBackdrop() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="sc-l-aurora -left-40 -top-40 size-[640px] bg-accent" />
      <div
        className="sc-l-aurora right-[-15%] top-[10%] size-[560px] bg-accent-2"
        style={{ animationDelay: '-7s' }}
      />
      <div
        className="sc-l-aurora left-[30%] top-[38%] size-[420px] bg-[#F5B83D] !opacity-25"
        style={{ animationDelay: '-12s' }}
      />
      <div
        className="sc-l-aurora left-[-10%] top-[62%] size-[520px] bg-accent-2 !opacity-30"
        style={{ animationDelay: '-4s' }}
      />
      <div className="sc-grid-bg absolute inset-x-0 top-0 h-[1100px]" />
      <div className="sc-noise absolute inset-0" />
    </div>
  );
}

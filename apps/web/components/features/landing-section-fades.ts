type Span = { top: number; bottom: number };

type Reading = {
  start: number;
  end: number;
  enter: [number, number] | null;
  leave: [number, number] | null;
  split?: [number, number, number];
};

// Distances are page coordinates relative to the ribbon's stage. The original
// height of a tall chapter gives its two fixed views extra reading time.
export function planFades(
  hero: Span, chapters: Span[], final: Span, height: number, header: number, viewport = height,
) {
  const inset = header + 16;
  const room = viewport - inset - 24;
  const stops: Reading[] = [
    { start: -header, end: Math.max(-header, hero.bottom - height), enter: null, leave: null },
    ...chapters.map(({ top, bottom }) => {
      const spare = room - (bottom - top);
      const start = top - inset - Math.max(0, spare / 2);
      return { start, end: start + Math.max(0, -spare), enter: null, leave: null };
    }),
    { start: Math.min(final.top - header, final.bottom - height), end: final.bottom - height,
      enter: null, leave: null },
  ];

  for (let i = 0; i < stops.length - 1; i++) {
    const current = stops[i];
    const next = stops[i + 1];
    const distance = next.start - current.end;
    // The opening turn crosses earlier. In the middle, reserve the entire
    // macro shot for the ribbon, with no text over the camera's focal point.
    if (i === 2) {
      // The camera is closest when the centre line sits 54% down the screen.
      const peak = (chapters[1].bottom + chapters[2].top) / 2 - height * 0.54;
      const approach = peak - current.end;
      const retreat = next.start - peak;
      current.leave = [peak - approach * 0.84, peak - approach * 0.49];
      next.enter = [peak + retreat * 0.49, peak + retreat * 0.84];
    } else if (i === 0) {
      current.leave = [current.end + distance * 0.1, current.end + distance * 0.42];
      next.enter = [current.end + distance * 0.52, current.end + distance * 0.9];
    } else {
      const midpoint = current.end + distance / 2;
      current.leave = [current.end + distance * 0.2, midpoint];
      next.enter = [midpoint, next.start - distance * 0.2];
    }
  }
  for (const stop of stops) {
    // A small fit adjustment keeps the whole panel readable. Splitting for
    // just a few pixels of overflow would rush the example before the turn.
    const overflow = stop.end - stop.start;
    if (!stop.enter || !stop.leave || overflow <= room * 0.08) continue;
    // Keep the chapter fully readable when arriving via the discovery link.
    const from = stop.start;
    const to = stop.leave[0];
    const middle = (from + to) / 2;
    const fade = Math.min(120, (to - from) / 4);
    stop.split = [middle - fade, middle, middle + fade];
  }
  return stops;
}

function ramp(offset: number, [start, end]: [number, number]) {
  const t = Math.max(0, Math.min(1, (offset - start) / Math.max(1, end - start)));
  return t * t * (3 - 2 * t);
}

export function sectionFrame(stop: Reading, offset: number) {
  const fadeIn = stop.enter ? ramp(offset, stop.enter) : 1;
  const fadeOut = stop.leave ? ramp(offset, stop.leave) : 0;
  const opacity = fadeIn * (1 - fadeOut);
  if (!stop.split) return { opacity, copy: 1, example: 1 };
  const [from, middle, to] = stop.split;
  return { opacity, copy: 1 - ramp(offset, [from, middle]), example: ramp(offset, [middle, to]) };
}

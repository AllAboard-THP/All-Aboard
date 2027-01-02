import { describe, expect, it } from "vitest";

import { planFades, sectionFrame } from "@/components/features/landing-section-fades";

const chapters = [
  { top: 800, bottom: 1440 }, { top: 1520, bottom: 2150 },
  { top: 2950, bottom: 3530 }, { top: 3610, bottom: 4200 },
];
const intro = { top: 0, bottom: 620 };
const end = { top: 4380, bottom: 5100 };
const stops = planFades(intro, chapters, end, 800, 80);

describe("landing section fades", () => {
  it("shows only the introduction on entry and only the CTA at the end", () => {
    const visible = (y: number) => stops.filter(stop => sectionFrame(stop, y).opacity > 0);
    expect(visible(-80)).toEqual([stops[0]]);
    expect(visible(4300)).toEqual([stops[5]]);
    for (let y = -80; y <= 4300; y += 10) expect(visible(y).length).toBeLessThanOrEqual(1);
  });

  it("changes only the panel opacity during both fades, including reverse scroll", () => {
    for (const stop of stops.slice(1, -1)) {
      const halfway = (pair: [number, number]) => (pair[0] + pair[1]) / 2;
      for (const y of [halfway(stop.enter!), halfway(stop.leave!), halfway(stop.enter!)]) {
        const { opacity, copy, example } = sectionFrame(stop, y);
        expect(opacity).toBeCloseTo(0.5);
        expect([copy, example]).toEqual([1, 1]);
      }
      expect(sectionFrame(stop, stop.start).opacity).toBe(1);
    }
  });

  it("leaves a clear view of the crossing during the close-up", () => {
    const peak = (chapters[1].bottom + chapters[2].top) / 2 - 800 * 0.54;
    for (const y of [peak - 180, peak, peak + 180]) {
      expect(stops.every(stop => sectionFrame(stop, y).opacity === 0)).toBe(true);
    }
  });

  it("keeps the copy and example together for a small overflow", () => {
    const laptop = planFades(intro, chapters, end, 720, 80);
    expect(laptop.every(stop => !stop.split)).toBe(true);
  });

  it("fades between fixed copy and example when they cannot fit together", () => {
    const short = planFades(intro, chapters, end, 440, 80);
    expect(short[0].split).toBeUndefined();
    expect(short[5].split).toBeUndefined();
    for (const stop of short.slice(1, -1)) {
      const [from, pivot, to] = stop.split!;
      expect(from).toBeGreaterThan(stop.start);
      expect(sectionFrame(stop, stop.start)).toEqual({ opacity: 1, copy: 1, example: 0 });
      expect(to).toBeLessThan(stop.leave![0]);
      for (const y of [from, pivot, to, pivot, from]) {
        expect(sectionFrame(stop, y)).toEqual({
          opacity: 1, copy: Number(y < pivot), example: Number(y > pivot),
        });
      }
      expect(sectionFrame(stop, (from + pivot) / 2).copy).toBeCloseTo(0.5);
      expect(sectionFrame(stop, (pivot + to) / 2).example).toBeCloseTo(0.5);
    }
  });
});

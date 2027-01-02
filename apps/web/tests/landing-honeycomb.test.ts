import { describe, expect, it } from "vitest";

import {
  cameraAt,
  createHoneycombRibbon,
  exciteWire,
  type GlassFace,
  honeycombFrame,
  type Interaction,
  type RibbonFrame,
  stepRibbonTension,
} from "@/components/features/landing-honeycomb-geometry";
import { createRibbonMotion } from "@/components/features/landing-honeycomb-motion";

const chapters = [
  { top: 800, bottom: 1440 },
  { top: 1520, bottom: 2200 },
  { top: 2400, bottom: 3030 },
  { top: 3110, bottom: 3700 },
];

function ribbon(width: number) {
  return createHoneycombRibbon(
    width,
    { top: 0, bottom: 600 },
    { top: 800, bottom: 2200 },
    { top: 2400, bottom: 3700 },
    { top: 3900, bottom: 4400 },
    chapters,
  );
}

const frame: RibbonFrame = {
  top: 700, height: 800, time: 4, parallax: 0.13, focus: 0,
  cueStarts: chapters.map(() => Infinity),
};

describe("landing honeycomb", () => {
  it.each([390, 1440])("keeps a round cross-section and continuous spacing at width %i", width => {
    const model = ribbon(width);
    expect(model.path.every((p, i, path) => !i || (p.cell > path[i - 1].cell && p.y > path[i - 1].y))).toBe(true);
    const wires = honeycombFrame(model, frame);
    expect(wires.length).toBeGreaterThan(0);
    expect(wires.every(({ a }) => Math.abs(Math.hypot(a.nx, a.ny, a.depth) - 1) < 1e-6)).toBe(true);
  });

  it("lights the question cell only after its chapter enters", () => {
    const model = ribbon(1280);
    const idle = honeycombFrame(model, frame);
    const entered = honeycombFrame(model, { ...frame, cueStarts: [3.2, Infinity, Infinity, Infinity] });
    expect(idle.every(({ a }) => a.light < 0.5)).toBe(true);
    expect(entered.some(({ a }) => a.light > 1 && a.depth > 0.5)).toBe(true);
  });

  it("anchors a hover pulse to the mesh and ignores distant pointer movement", () => {
    const model = ribbon(1280);
    const wires = honeycombFrame(model, frame);
    const pointer: Interaction = { x: -1000, y: -1000, strength: 1 };
    exciteWire(wires, pointer, frame.time);
    expect(pointer.ripple).toBeUndefined();
    const wire = wires.find(({ a }) => a.depth > 0.9 && a.y > 200 && a.y < 500)!;
    pointer.x = wire.a.x;
    pointer.y = wire.a.y;
    exciteWire(wires, pointer, frame.time);
    expect(pointer.ripple?.cell).toBeCloseTo(wire.a.cell);
    const lit = honeycombFrame(model, { ...frame, pointer });
    expect(lit.some(({ a }) => a.light > 1)).toBe(true);
  });

  it("releases the six strands before dimming them by the CTA", () => {
    const model = ribbon(1280);
    const wires = honeycombFrame(model, { ...frame, top: 3600, focus: 1 });
    const cut = model.exitStart + 0.6 * (model.exitEnd - model.exitStart);
    const crossing = wires.filter(({ a, b }) => Math.min(a.cell, b.cell) <= cut && Math.max(a.cell, b.cell) > cut);
    expect(crossing).toHaveLength(6);
    expect(wires.some(({ fade }) => fade < 0.1)).toBe(true);
  });

  it.each([390, 1280])("moves the camera through a fixed scene without clipping at %i px", width => {
    const gap = width <= 720 ? 421 : 800;
    const model = createHoneycombRibbon(
      width,
      { top: 0, bottom: 560 }, { top: 870, bottom: 2220 },
      { top: 2220 + gap, bottom: 3650 + gap }, { top: 3960 + gap, bottom: 4430 + gap }, [],
    );
    const top = model.crossing.y - frame.height * 0.54;
    const shot = (delta: number) => cameraAt(model, { ...frame, top: top + delta });
    const closeUp = shot(0);
    const before = shot(-200);
    const after = shot(200);
    expect(shot(-900).travel).toBe(0);
    expect(shot(900).travel).toBe(0);
    expect(before.travel).toBeGreaterThan(0);
    expect(before.travel).toBeLessThan(closeUp.travel);
    expect(after.travel).toBeCloseTo(before.travel);
    expect(before.eyeY).toBeGreaterThan(0);
    expect(after.eyeY).toBeLessThan(0);
    expect(closeUp.focal).toBe(shot(-900).focal);
    expect(closeUp.orbit * 180 / Math.PI).toBeCloseTo(width <= 720 ? 10 : 16);
    expect(closeUp.hold).toBe(1);
    expect(shot(900).hold).toBe(0);
    const reduced = cameraAt(model, { ...frame, top, parallax: 0 });
    expect(reduced.orbit).toBe(0);
    expect(reduced.hold).toBe(0);
    expect(reduced.macro).toBe(0);
    expect(cameraAt(model, { ...frame, top, parallax: 0 }).travel).toBe(0);
    const core = model.path.filter(p => Math.abs(p.y - model.crossing.y) < gap * 0.4);
    expect(core.every(p => Math.abs(p.radius - core[0].radius) < 1e-6)).toBe(true);
    const close = honeycombFrame(model, { ...frame, top });
    const still = honeycombFrame(model, { ...frame, top, parallax: 0 });
    const nearest = (wires: typeof close) => Math.min(...wires.map(({ a }) => a.plane));
    expect(nearest(close)).toBeGreaterThan(model.focal * 0.1);
    expect(nearest(close)).toBeLessThan(nearest(still));
    expect(close.some(({ a }) => a.weld > 0.5 && a.thickness > 1.4)).toBe(true);
    expect(close.some(({ a }) => a.incidence < -0.5 && a.fade < 0.2)).toBe(true);
  });

  it("compresses and releases neighboring rings without inverting them", () => {
    const model = ribbon(1280);
    for (let i = 0; i < 180; i++) stepRibbonTension(model, i / 60, 1 / 60);
    const before = model.displacement.slice();
    expect(Math.max(...before)).toBeGreaterThan(0.01);
    expect(Math.min(...before)).toBeLessThan(-0.01);
    stepRibbonTension(model, 3, 0);
    expect(model.displacement).toEqual(before);
    stepRibbonTension(model, 3.08, 0.08);
    expect(model.displacement).not.toEqual(before);
    expect(model.displacement.every((shift, i) => !i || 1 + shift - model.displacement[i - 1] > 0.7)).toBe(true);
  });

  it("traces both sail tips above registration, then clears the mark", () => {
    const model = ribbon(1280);
    const end = { ...frame, top: 3600, focus: 1 };
    const arrival = { x: 640, y: 390, elapsed: 2.7 };
    const visible = honeycombFrame(model, { ...end, arrival });
    for (const x of [22, 25]) {
      const px = arrival.x + (x - 22.5) * 2.2;
      const py = arrival.y - 15.5 * 2.2;
      expect(visible.some(({ b }) => Math.hypot(b.x - px, b.y - py) < 0.01)).toBe(true);
    }
    const ghost = honeycombFrame(model, { ...end, arrival: { ...arrival, elapsed: 5 } });
    expect(ghost.length).toBeGreaterThan(honeycombFrame(model, end).length);
    const faded = honeycombFrame(model, { ...end, arrival: { ...arrival, elapsed: 7 } });
    expect(faded).toHaveLength(honeycombFrame(model, end).length);
  });

  it.each([290, 390, 430, 720])("keeps a smooth S during the mobile dolly at %i px", width => {
    const gap = Math.min(576, Math.max(304, width * 1.08));
    const model = createHoneycombRibbon(
      width,
      { top: 0, bottom: 560 }, { top: 870, bottom: 2220 },
      { top: 2220 + gap, bottom: 3650 + gap }, { top: 3960 + gap, bottom: 4430 + gap }, [],
    );
    expect(model.crossing.travel).toBeGreaterThan(0);
    const crossing = model.path.filter(p => Math.abs(p.y - model.crossing.y) < gap * 0.69);
    // One broad turn per chapter, well separated from its neighbours.
    // The path crosses behind the panels instead of following their edges.
    const passage = model.path.filter(p => p.y >= 560 && p.y <= 3960 + gap);
    const turns = passage.filter((p, i) => i && (p.slope > 0) !== (passage[i - 1].slope > 0));
    expect(turns).toHaveLength(4);
    for (const [i, turn] of turns.entries()) {
      if (i) expect(turn.y - turns[i - 1].y).toBeGreaterThan(600);
      expect(Math.abs(turn.x / width - 0.5)).toBeLessThan(0.45);
      expect(Math.abs(turn.x / width - 0.5)).toBeGreaterThan(0.25);
    }
    const centre = crossing.find(p => p.y >= model.crossing.y)!;
    expect(centre.x / width).toBeCloseTo(0.5, 2);
    expect(crossing.every(p => p.slope < 0 && p.x > width * 0.1 && p.x < width * 0.9)).toBe(true);
    expect(crossing.every(p => p.radius < width * 0.125)).toBe(true);
    for (const [i, p] of passage.entries()) {
      if (!i) continue;
      const prev = passage[i - 1];
      const distance = Math.hypot(p.x - prev.x, p.y - prev.y);
      // The inside of the tube must have ample clearance through each bend.
      const curvature = Math.abs(Math.atan(p.slope) - Math.atan(prev.slope)) / distance;
      expect(curvature * p.radius).toBeLessThan(0.6);
    }
    const top = model.crossing.y - frame.height * 0.54;
    const nearest = (parallax: number) => Math.min(...honeycombFrame(model, {
      ...frame, top, parallax, cueStarts: [],
    }).map(({ a }) => a.plane));
    expect(nearest(0.13)).toBeLessThan(nearest(0));
  });

  it.each([390, 1280])("wraps a single fading signature around the tube at %i px", width => {
    const model = ribbon(width);
    const wires = honeycombFrame(model, frame);
    const helix = wires.filter(wire => wire.fibre);
    expect(helix.some(({ a, fade }) => a.incidence > 0.6 && fade > 0.9)).toBe(true);
    expect(helix.some(({ a, fade }) => a.incidence < -0.5 && fade < 0.1)).toBe(true);
    expect(new Set(helix.map(wire => wire.a.cell)).size).toBe(helix.length);
    expect(helix.every(({ a, b }) => b.cell > a.cell && b.cell <= model.exitStart)).toBe(true);
    const end = honeycombFrame(model, { ...frame, top: 3800, focus: 1 });
    expect(end.some(wire => wire.fibre)).toBe(false);
  });

  it("damps the camera independently of scrolling and resets on jumps", () => {
    const tick = createRibbonMotion();
    expect(tick(0, 100, 800, 0, false).cameraTop).toBe(100);
    const start = tick(0.016, 200, 800, 0, false).cameraTop;
    expect(start).toBeGreaterThan(100);
    expect(start).toBeLessThan(200);
    for (let i = 0; i < 50; i++) tick(0.016, 200, 800, 0, false);
    expect(tick(0.016, 200, 800, 0, false).cameraTop).toBeCloseTo(200);
    expect(tick(0.016, 1800, 800, 0, false).cameraTop).toBe(1800);
    expect(tick(0, 1700, 800, 0, false).cameraTop).toBe(1700);
  });

  it("keeps reflections on the same curved edges as the mesh", () => {
    const faces: GlassFace[] = [];
    const wires = honeycombFrame(ribbon(390), frame, faces);
    expect(faces.length).toBeGreaterThan(0);
    const vertices = new Set(wires.flatMap(({ a, b }) => [a, b]).map(p => [p.x, p.y].join(",")));
    expect(faces.some(face => face.outline.some(p => vertices.has([p.x, p.y].join(","))))).toBe(true);
  });

  it("lets a signed scroll impulse settle and never restarts the sails", () => {
    const tick = createRibbonMotion();
    expect(tick(0, 100, 800, 0, false).twist).toBe(0);
    expect(tick(0.05, 300, 800, 0, false).twist).toBeGreaterThan(0);
    for (let i = 0; i < 40; i++) tick(0.05, 300, 800, 0, false);
    expect(tick(0.05, 300, 800, 0, false).twist).toBeCloseTo(0, 5);
    expect(tick(0.05, 0, 800, 0, false).twist).toBeLessThan(0);
    expect(tick(0.05, 3600, 800, 1, true).arrival).toBe(0.05);
    for (let i = 0; i < 160; i++) tick(0.05, 3600, 800, 1, true);
    tick(0.05, 0, 800, 0, false);
    expect(tick(0.05, 3600, 800, 1, true).arrival).toBe(7);
  });

  it("slows the mesh almost to rest without stopping or reversing", () => {
    const tick = createRibbonMotion();
    const steps = Array.from({ length: 720 }, () => tick(1 / 60, 0, 800, 0, false).elapsed);
    expect(Math.min(...steps)).toBeGreaterThan(0);
    expect(Math.max(...steps)).toBeGreaterThan(10 * Math.min(...steps));
    expect(tick(0, 800, 800, 0, false).elapsed).toBe(0);
  });
});

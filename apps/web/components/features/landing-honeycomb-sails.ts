import type { Wire } from "./landing-honeycomb-geometry";

type Point = { x: number; y: number };
type Vertex = Wire["a"];
export type SailMark = Point & { elapsed: number };

// Original sail vertices from AllAboardLogoMark, ordered for continuous strokes.
const sails = [
  [[10, 44], [22, 44], [22, 13], [10, 44]],
  [[25, 13], [25, 44], [35, 44], [25, 13]],
] as const;

function smooth(t: number) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export function drawSails(
  wires: Wire[], mark: SailMark, compact: boolean, sources: { start: Vertex; next: Vertex }[],
) {
  const unit = compact ? 1.65 : 2.2;
  for (const [index, outline] of sails.entries()) {
    const age = mark.elapsed - index * 0.13;
    if (age <= 0 || age > 6.4) continue;
    const { start, next } = sources[index];
    const corners = outline.map(([x, y]) => ({
      x: mark.x + (x - 22.5) * unit, y: mark.y + (y - 28.5) * unit,
    }));
    const first = corners[0];
    const reach = Math.min(160, Math.hypot(first.x - start.x, first.y - start.y) * 0.39);
    const tangent = reach / Math.max(1, Math.hypot(next.x - start.x, next.y - start.y));
    const p = {
      x: start.x + tangent * (next.x - start.x),
      y: Math.min(first.y + 24, start.y + tangent * (next.y - start.y)),
    };
    const q = index === 0
      ? { x: first.x - reach, y: first.y }
      : { x: first.x, y: first.y - reach * 0.74 };

    // The light first travels along the released wire, then around the sail.
    // Once the silhouette closes, let the lead disappear before the outline.
    let previous = start;
    const segment = (x: number, y: number, delay: number, connection: boolean) => {
      const t = age - delay;
      const stroke = 1 - smooth((t - (connection ? 0.72 : 2.55 - delay * 0.36)) / 0.96);
      const afterglow = connection ? 0 : 0.19 * (1 - smooth((age - 4.1) / 2.3));
      const fade = smooth(t * 9) * (stroke + (1 - stroke) * afterglow);
      const light = 1.08 * Math.exp(-((t - 0.1) ** 2) * 15);
      const point = {
        ...start, x, y, depth: 1, nx: 0, ny: 0, blur: 0, incidence: 1,
        plane: start.plane * 0.78, thickness: connection ? 0.92 : 1.24, weld: 0,
        light: (connection ? 0.16 : 0.6) + light, fade,
      };
      if (fade > 0) wires.push({ a: previous, b: point, fade: fade * (connection ? 0.81 : 1) });
      previous = point;
    };
    for (let i = 1; i <= 56; i++) {
      const t = i / 56;
      const u = 1 - t;
      const x = u ** 3 * start.x + 3 * u * u * t * p.x + 3 * u * t * t * q.x + t ** 3 * first.x;
      const y = u ** 3 * start.y + 3 * u * u * t * p.y + 3 * u * t * t * q.y + t ** 3 * first.y;
      segment(x, y, 0.82 * t, true);
    }
    let distance = 0;
    for (let edge = 1; edge < corners.length; edge++) {
      const a = corners[edge - 1];
      const b = corners[edge];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const steps = Math.ceil(length / 4);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        distance += length / steps;
        segment(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 0.82 + distance / (unit * 80), false);
      }
    }
  }
}

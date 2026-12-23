/**
 * Exports a still of the landing honeycomb ribbon as a light SVG, for screens
 * where the animated WebGL version would be out of place (the app stage).
 *
 *   pnpm --filter api exec tsx "$PWD/scripts/branding/export-honeycomb-ribbon.ts" \
 *     [--out <file>] [--top <px>] [--time <s>]
 *
 * It runs the landing geometry unchanged, so the cells, the twist and the honey
 * fibre stay those of the landing. The tones are those its shader gives to the
 * lit side, and one junction holds the light, as in the mentoring chapter.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  createHoneycombRibbon,
  honeycombFrame,
  type Wire,
} from "../../apps/web/components/features/landing-honeycomb-geometry";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function option(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 ? (process.argv[index + 1] ?? fallback) : fallback;
}

const out = path.resolve(option("out", path.join(root, "packages/ui/src/assets/honeycomb-ribbon.svg")));
const top = Number(option("top", "3031"));
const time = Number(option("time", "9.2"));
const width = 1440;
const height = 900;
/** The ribbon crosses the right half of this view. */
const viewLeft = Number(option("left", "700"));
/** One loop of a chapter signal in the geometry, in seconds. */
const SIGNAL_PERIOD = 4.8;
/** How far the light of the mentoring chapter has gone, from 0 to 1. */
const signal = Number(option("signal", "0.7"));

// Section spans of the landing at 1440px, measured with reduced motion.
const chapters = [
  { top: 900, bottom: 1556 },
  { top: 1636, bottom: 2282 },
  { top: 3182, bottom: 3780 },
  { top: 3860, bottom: 4468 },
];
const ribbon = createHoneycombRibbon(
  width,
  { top: 0, bottom: 698 },
  { top: 900, bottom: 2282 },
  { top: 3182, bottom: 4468 },
  { top: 4669, bottom: 5489 },
  chapters,
);
const wires = honeycombFrame(ribbon, {
  top,
  height,
  time,
  parallax: 0,
  focus: 0,
  cueStarts: chapters.map((_, index) => (index === 2 ? time - signal * SIGNAL_PERIOD : Infinity)),
});

type Point = { x: number; y: number };
type Strand = { points: Point[]; colour: string; alpha: number; width: number };

/** Same rules as `paintHoneycombRibbon`, averaged over an edge. */
function styleOf(edge: Wire[]) {
  let alpha = 0;
  let stroke = 0;
  let facing = 0;
  let pulse = 0;
  for (const { a, b, fade } of edge) {
    const face = (a.depth + b.depth + 2) / 4;
    const light = (a.light + b.light) / 2;
    alpha += (fade * Math.min(1, 0.28 + 0.61 * face ** 2 + light * face)) / (1 + a.blur);
    stroke += a.thickness * (0.86 + face * 0.45 + light * 0.8);
    facing += face;
    pulse += light;
  }
  const n = edge.length;
  facing /= n;
  pulse /= n;
  const colour =
    edge[0]!.fibre ? "honey"
    : pulse > 0.3 ? "arrival"
    : facing > 0.57 && facing < 0.83 ? "ice"
    : facing > 0.48 ? "mint"
    : "slate";
  return { colour, alpha: alpha / n, width: stroke / n };
}

/** Ramer-Douglas-Peucker: the arcs carry far more points than an SVG needs. */
function simplify(points: Point[], tolerance: number): Point[] {
  if (points.length < 3) return points;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const length = Math.hypot(last.x - first.x, last.y - first.y) || 1;
  let index = 0;
  let distance = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const d = Math.abs((last.x - first.x) * (first.y - p.y) - (first.x - p.x) * (last.y - first.y)) / length;
    if (d > distance) {
      index = i;
      distance = d;
    }
  }
  if (distance <= tolerance) return [first, last];
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}

const strands: Strand[] = [];
let edge: Wire[] = [];
function flush() {
  if (!edge.length) return;
  // The fibre fades along its length: keep it in short pieces.
  const size = edge[0]!.fibre ? 6 : edge.length;
  for (let i = 0; i < edge.length; i += size) {
    const part = edge.slice(i, i + size);
    const points = [part[0]!.a, ...part.map(({ b }) => b)].map(({ x, y }) => ({ x: x - viewLeft, y }));
    strands.push({ points: simplify(points, 0.45), ...styleOf(part) });
  }
  edge = [];
}
for (const wire of wires) {
  const previous = edge[edge.length - 1];
  if (previous && (previous.b !== wire.a || previous.fibre !== wire.fibre || edge.length >= 24)) flush();
  edge.push(wire);
}
flush();

const colours: Record<string, string> = {
  honey: "#ffc76b",
  arrival: "#c2ffed",
  ice: "#7cb8ea",
  mint: "#7cebcf",
  slate: "#40446f",
};
const number = (value: number) => String(Math.round(value * 10) / 10);
const groups = new Map<string, string[]>();
for (const { points, colour, alpha, width: stroke } of strands) {
  const opacity = Math.round(Math.min(1, alpha) * 10) / 10;
  if (opacity < 0.1 || points.every(({ x }) => x < -20 || x > width - viewLeft + 20)) continue;
  const key = [colours[colour], opacity, Math.round(stroke * 2) / 2].join("|");
  const [start, ...rest] = points;
  let { x, y } = { x: Number(number(start!.x)), y: Number(number(start!.y)) };
  let d = `M${number(x)} ${number(y)}`;
  for (const point of rest) {
    const nx = Number(number(point.x));
    const ny = Number(number(point.y));
    d += `l${number(nx - x)} ${number(ny - y)}`;
    [x, y] = [nx, ny];
  }
  groups.set(key, [...(groups.get(key) ?? []), d.replace(/ -/g, "-")]);
}

// A bright grain where the filaments of the lit side meet: a dot is a line without length.
const joints = new Map<string, number>();
for (const { a, b, fade } of wires) {
  const joint = a.weld ? a : b;
  const face = (a.depth + b.depth + 2) / 4;
  if (!joint.weld || face < 0.6 || fade < 0.5 || joint.x < viewLeft) continue;
  joints.set(`M${number(joint.x - viewLeft)} ${number(joint.y)}h0`, face);
}

const paths = [...groups]
  .sort(([a], [b]) => Number(a.split("|")[1]) - Number(b.split("|")[1]))
  .map(([key, d]) => {
    const [stroke, opacity, strokeWidth] = key.split("|");
    return `<path stroke="${stroke}" stroke-opacity="${opacity}" stroke-width="${strokeWidth}" d="${d.join("")}"/>`;
  });
paths.push(`<path stroke="#dbfff5" stroke-opacity="0.85" stroke-width="3" d="${[...joints.keys()].join("")}"/>`);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width - viewLeft} ${height}" width="${width - viewLeft}" height="${height}" fill="none" stroke-linecap="round" stroke-linejoin="round">${paths.join("")}</svg>\n`;
writeFileSync(out, svg);
console.log(`${path.relative(process.cwd(), out)}: ${(svg.length / 1024).toFixed(1)} KB, ${strands.length} strands, ${paths.length} paths`);

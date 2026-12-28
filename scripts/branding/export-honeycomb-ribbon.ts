/**
 * Exports two stills of the landing honeycomb ribbon as light SVGs, for screens
 * where the animated WebGL version would be out of place (the app stage).
 *
 *   pnpm --filter api exec tsx "$PWD/scripts/branding/export-honeycomb-ribbon.ts" [--out <folder>]
 *
 * It runs the landing geometry unchanged, so the cells, the twist and the honey
 * fibre stay those of the landing: the mentoring chapter beside a reading page,
 * the opening on a phone and beside the title of a denser page. The tones are those its shader gives to the lit side, with
 * the same soft light around them.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  createHoneycombRibbon,
  honeycombFrame,
  type Wire,
} from "../../apps/web/components/features/landing-honeycomb-geometry";

type Span = { top: number; bottom: number };
type View = {
  file: string;
  /** Screen of the landing. */
  width: number;
  height: number;
  /** Scroll position on the landing. */
  top: number;
  /** Section spans of the landing at that width, measured with reduced motion. */
  hero: Span;
  first: Span;
  second: Span;
  end: Span;
  chapters: Span[];
  /** Chapter whose light is on, as when its text comes into view. */
  lit?: number;
  /** Part of the screen the still keeps. */
  crop: { x: number; width: number; height: number };
};

const VIEWS: View[] = [
  {
    file: "honeycomb-ribbon.svg",
    width: 1440,
    height: 900,
    top: 3031,
    hero: { top: 0, bottom: 698 },
    first: { top: 900, bottom: 2282 },
    second: { top: 3182, bottom: 4468 },
    end: { top: 4669, bottom: 5489 },
    chapters: [
      { top: 900, bottom: 1556 },
      { top: 1636, bottom: 2282 },
      { top: 3182, bottom: 3780 },
      { top: 3860, bottom: 4468 },
    ],
    lit: 2,
    crop: { x: 700, width: 740, height: 900 },
  },
  {
    file: "honeycomb-ribbon-phone.svg",
    width: 390,
    height: 844,
    top: 0,
    hero: { top: 0, bottom: 555 },
    first: { top: 844, bottom: 2291 },
    second: { top: 2713, bottom: 4080 },
    end: { top: 4368, bottom: 5136 },
    chapters: [
      { top: 844, bottom: 1546 },
      { top: 1586, bottom: 2291 },
      { top: 2713, bottom: 3403 },
      { top: 3443, bottom: 4080 },
    ],
    crop: { x: 296, width: 184, height: 480 },
  },
];

/** Moment of the slow twist. */
const TIME = 9.2;
/** One loop of a chapter signal in the geometry, in seconds. */
const SIGNAL_PERIOD = 4.8;
/** How far the light of the lit chapter has gone, from 0 to 1. */
const SIGNAL = 0.7;
/** Blur of the light the mesh reflects around it, in pixels. */
const REFLECTION = 26;

type Point = { x: number; y: number };
type Vec = [number, number, number];
type Tone = { colour: Vec; alpha: number; width: number };
type Strand = Tone & { points: Point[]; lit: boolean };

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Vec): Vec => {
  const length = Math.hypot(...v) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
};
const mix = (a: Vec, b: Vec, t: number): Vec => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const add = (a: Vec, b: Vec, t: number): Vec => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
const smoothstep = (from: number, to: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

const KEY = unit([-0.52, -0.65, 0.84]);
const FILL = unit([0.84, 0.28, 0.16]);
const RIM = unit([-0.25, 0.96, -0.5]);
const EYE = unit([0.14 * Math.sin(TIME * 0.63), 0.09 * Math.cos(TIME * 0.52), 1]);
const HONEY: Vec = [1, 199 / 255, 107 / 255];

/** The core of a filament at rest: `landing-honeycomb-webgl.ts`, one value per segment. */
function toneOf({ a, b, fade, fibre }: Wire): Tone {
  const n = unit([(a.nx + b.nx) / 2, (a.ny + b.ny) / 2, (a.depth + b.depth) / 2]);
  const size = (a.thickness + b.thickness) / 2;
  const blur = (a.blur + b.blur) / 2;
  const front = smoothstep(-0.75, 0.94, n[2]);
  const pulse = ((a.light + b.light) / 2) * (0.28 + 0.72 * front);
  const key = Math.max(0, dot(n, KEY));
  const fill = Math.max(0, dot(n, FILL));
  const rim = (1 - Math.abs(n[2])) ** 2.4 * (0.55 + 0.45 * dot(n, RIM));
  const gleam = Math.max(0, dot(n, unit(add(KEY, EYE, 1)))) ** 42;

  let tint = mix([0.21, 0.28, 0.46], [0.28, 0.76, 0.65], front);
  tint = add(tint, [0.18, 0.19, 0.19], key);
  tint = add(tint, [0.2, 0.11, 0.42], fill);
  tint = add(tint, [0.27, 0.38, 0.45], rim);
  const cosine = Math.max(0, Math.min(1, dot(n, EYE)));
  const band = smoothstep(0.06, 0.46, cosine) * (1 - smoothstep(0.56, 0.96, cosine));
  const pearl = mix([0.47, 0.75, 1], [0.9, 0.97, 1], smoothstep(-0.55, 0.8, n[1] - n[0] * 0.42));
  tint = mix(tint, pearl, band * (0.32 + 0.35 * key + 0.18 * fill));
  let hot = mix([0.86, 1, 0.95], pearl, 0.38 * band);
  if (fibre) {
    tint = [HONEY[0], HONEY[1], HONEY[2]].map((c) => c * (0.81 + front * 0.19)) as Vec;
    hot = [1, 0.91, 0.69];
  }
  const energy = 0.42 + 0.37 * front + 0.2 * key + 0.3 * rim + 0.22 * gleam + pulse + (fibre ? 0.15 : 0);
  return {
    colour: mix(tint, hot, Math.min(1, 0.11 + 0.5 * gleam + 0.86 * pulse)),
    alpha: (Math.min(1, energy) * fade) / (1 + blur * 0.66),
    width: 2 * size * (0.34 + 0.21 * front + 0.08 * gleam + 0.39 * pulse) * (fibre ? 1.13 : 1),
  };
}

function average(edge: Wire[]): Tone & { lit: boolean } {
  const tones = edge.map(toneOf);
  const mean = (pick: (tone: Tone) => number) => tones.reduce((sum, tone) => sum + pick(tone), 0) / tones.length;
  return {
    colour: [mean(({ colour }) => colour[0]), mean(({ colour }) => colour[1]), mean(({ colour }) => colour[2])],
    alpha: mean(({ alpha }) => alpha),
    width: mean(({ width }) => width),
    lit: edge[0]!.fibre === true || edge.some(({ a }) => a.light > 0.25),
  };
}

/** Sixteen levels a channel: few distinct tones, so that strands share a path. */
const hex = (colour: Vec) =>
  `#${colour.map((c) => Math.round(Math.max(0, Math.min(1, c)) * 15).toString(16)).join("")}`;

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

const number = (value: number) => String(Math.round(value * 10) / 10);

/** One path in relative steps, the shortest way to write it. */
function trace([start, ...rest]: Point[]): string {
  let x = Number(number(start!.x));
  let y = Number(number(start!.y));
  let d = `M${number(x)} ${number(y)}`;
  for (const point of rest) {
    const nx = Number(number(point.x));
    const ny = Number(number(point.y));
    d += `l${number(nx - x)} ${number(ny - y)}`;
    [x, y] = [nx, ny];
  }
  return d.replace(/ -/g, "-");
}

function render({ width, height, top, crop, lit, ...sections }: View): string {
  const ribbon = createHoneycombRibbon(
    width,
    sections.hero,
    sections.first,
    sections.second,
    sections.end,
    sections.chapters,
  );
  const wires = honeycombFrame(ribbon, {
    top,
    height,
    time: TIME,
    parallax: 0,
    focus: 0,
    cueStarts: sections.chapters.map((_, index) => (index === lit ? TIME - SIGNAL * SIGNAL_PERIOD : Infinity)),
  });

  const strands: Strand[] = [];
  let edge: Wire[] = [];
  const flush = () => {
    if (!edge.length) return;
    // The tone turns along an edge, and the fibre fades: keep them in short pieces.
    const pieces = Math.max(1, Math.round(edge.length / (edge[0]!.fibre ? 5 : 8)));
    for (let i = 0; i < pieces; i += 1) {
      const part = edge.slice(Math.round((i * edge.length) / pieces), Math.round(((i + 1) * edge.length) / pieces));
      const points = [part[0]!.a, ...part.map(({ b }) => b)].map(({ x, y }) => ({ x: x - crop.x, y }));
      strands.push({ points: simplify(points, 0.35), ...average(part) });
    }
    edge = [];
  };
  for (const wire of wires) {
    const previous = edge[edge.length - 1];
    if (previous && (previous.b !== wire.a || previous.fibre !== wire.fibre || edge.length >= 24)) flush();
    edge.push(wire);
  }
  flush();

  const outside = ({ x, y }: Point) => x < -20 || x > crop.width + 20 || y < -20 || y > crop.height + 20;
  /** Far side, near side, and what gives light: the lit cell and the fibre. */
  const layers = { far: new Map<string, string>(), near: new Map<string, string>(), lit: new Map<string, string>() };
  for (const { points, colour, alpha, width: stroke, lit: bright } of strands) {
    const opacity = Math.round(Math.min(1, alpha) * 10) / 10;
    if (opacity < 0.1 || points.every(outside)) continue;
    const layer = opacity < 0.5 ? layers.far : bright ? layers.lit : layers.near;
    const key = `stroke="${hex(colour)}" stroke-opacity="${opacity}" stroke-width="${number(Math.max(1, stroke))}"`;
    layer.set(key, (layer.get(key) ?? "") + trace(points));
  }
  const draw = (layer: Map<string, string>) => [...layer].map(([key, d]) => `<path ${key} d="${d}"/>`).join("");

  // A bright grain where the filaments of the lit side meet: a dot is a line without length.
  const joints = new Set<string>();
  for (const { a, b, fade } of wires) {
    const joint = a.weld ? a : b;
    const face = (a.depth + b.depth + 2) / 4;
    const point = { x: joint.x - crop.x, y: joint.y };
    if (!joint.weld || face < 0.6 || fade < 0.5 || outside(point)) continue;
    joints.add(`M${number(point.x)} ${number(point.y)}h0`);
  }

  const grains = `<path stroke="#dff" stroke-opacity=".8" stroke-width="2.6" stroke-linecap="round" d="${[...joints].join("")}"/>`;

  // Light of the shader around a filament, and the reflection it leaves behind the mesh.
  const glow = (id: string, blur: number, strength: number, keep = true) =>
    `<filter id="${id}" x="0" y="0" width="${crop.width}" height="${crop.height}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">` +
    `<feGaussianBlur stdDeviation="${blur}"/><feComponentTransfer><feFuncA type="linear" slope="${strength}"/></feComponentTransfer>` +
    `${keep ? '<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>' : ""}</filter>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${crop.width} ${crop.height}" width="${crop.width}" height="${crop.height}" fill="none" stroke-linejoin="round">` +
    glow("a", 2.6, 0.5) +
    glow("b", 3, 1.2) +
    glow("c", REFLECTION, 3.6, false) +
    glow("d", REFLECTION, 0.9, false) +
    `<use href="#n" filter="url(#c)"/><use href="#l" filter="url(#d)"/>` +
    draw(layers.far) +
    `<g filter="url(#a)"><g id="n">${draw(layers.near)}</g></g>` +
    `<g filter="url(#b)"><g id="l">${draw(layers.lit)}</g></g>` +
    `${grains}</svg>\n`
  );
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const flag = process.argv.indexOf("--out");
const folder = flag > 0 ? path.resolve(process.argv[flag + 1]!) : path.join(root, "packages/ui/src/assets");
for (const view of VIEWS) {
  const svg = render(view);
  writeFileSync(path.join(folder, view.file), svg);
  console.log(`${view.file}: ${(svg.length / 1024).toFixed(1)} KB`);
}

import { drawSails, type SailMark } from "./landing-honeycomb-sails";

type Span = { top: number; bottom: number };

type RibbonPoint = {
  x: number;
  y: number;
  radius: number;
  z: number;
  dz: number;
  slope: number;
  cell: number;
};

type Ribbon = {
  path: RibbonPoint[];
  reach: number;
  exitStart: number;
  exitEnd: number;
  heroHeight: number;
  compact: boolean;
  focal: number;
  crossing: { x: number; y: number; gap: number; travel: number; slope: number; cell: number };
  displacement: Float32Array;
  velocity: Float32Array;
  cues: { center: number; y: number }[];
};

export type Interaction = {
  x: number;
  y: number;
  strength: number;
  ripple?: { cell: number; row: number; start: number };
};

export type RibbonFrame = {
  top: number;
  height: number;
  time: number;
  parallax: number;
  scrollTwist?: number;
  cameraTop?: number;
  focus: number;
  pointer?: Interaction;
  cueStarts: readonly number[];
  arrival?: SailMark;
};

const circumference = 6;
const turn = Math.PI * 2;

// The three opposite edges of each cell come from the staggered neighbors.
const hexagon = [[0, -0.625], [0.5, -0.375], [0.5, 0.375], [0, 0.625]] as const;

type Point = { x: number; y: number; z: number };

// A uniform cubic B-spline keeps both the tangent and curvature continuous.
// Increasing y coordinates also let us look up the visible slice by height.
function sampleCenterline(controls: Point[]) {
  const points = [];
  for (let i = 0; i < controls.length - 3; i++) {
    const [a, b, c, d] = controls.slice(i, i + 4);
    const steps = Math.ceil((d.y - a.y + Math.abs(d.x - a.x)) / 12);
    for (let index = 0; index < steps; index++) {
      const t = index / steps;
      const u = 1 - t;
      const wa = u ** 3 / 6;
      const wb = (4 - 6 * t ** 2 + 3 * t ** 3) / 6;
      const wc = (4 - 6 * u ** 2 + 3 * u ** 3) / 6;
      const wd = t ** 3 / 6;
      const x = wa * a.x + wb * b.x + wc * c.x + wd * d.x;
      const y = wa * a.y + wb * b.y + wc * c.y + wd * d.y;
      const dx = (b.x - a.x) * u ** 2 + (c.x - b.x) * (1 + 2 * t * u) + (d.x - c.x) * t ** 2;
      const dy = (b.y - a.y) * u ** 2 + (c.y - b.y) * (1 + 2 * t * u) + (d.y - c.y) * t ** 2;
      const z = wa * a.z + wb * b.z + wc * c.z + wd * d.z;
      const dz = (b.z - a.z) * u ** 2 + (c.z - b.z) * (1 + 2 * t * u) + (d.z - c.z) * t ** 2;
      points.push({ x, y, z, dz: dz / Math.hypot(dx, dy), slope: dx / dy });
    }
  }
  return points;
}

export function createHoneycombRibbon(
  width: number,
  hero: Span,
  first: Span,
  second: Span,
  end: Span,
  chapters: Span[],
): Ribbon {
  const compact = width <= 720;
  const neckRadius = Math.min(width * (compact ? 0.044 : 0.041), 62);
  const heroRadius = Math.min(width * (compact ? 0.214 : 0.256), 390);
  const firstRadius = Math.min(width * (compact ? 0.112 : 0.118), 175);
  const secondRadius = Math.min(width * (compact ? 0.116 : 0.131), 193);
  const focal = Math.max(360, Math.min(1850, width * 1.12));
  const gap = second.top - first.bottom;
  // The crossing keeps the same gauge through the entire camera move.
  const bridgeRadius = Math.min(width * (compact ? 0.074 : 0.087), 143);
  const maxRadius = Math.max(heroRadius, firstRadius, secondRadius, bridgeRadius);
  const along = (span: Span, fraction: number) => span.top + (span.bottom - span.top) * fraction;
  // x/y fix the projected spine to the layout. z is a distance toward the lens.
  const point = (fraction: number, y: number, depth = 0) => ({ x: width * fraction, y, z: depth * focal });
  const firstGap = (first.top + hero.bottom) / 2;
  const secondGap = (second.top + first.bottom) / 2;
  const lastGap = (end.top + second.bottom) / 2;

  // Mobile sweeps behind the copy, opening each bend as the panels fade.
  // Match the two tangents at the lens even with unequal chapter heights.
  const approach = first.top - hero.bottom;
  const sweep = gap / 2 + 0.1 * Math.min(first.bottom - first.top, second.bottom - second.top);
  const controls = compact ? [
    point(0.06, along(hero, -1.32)),
    point(0.88, along(hero, -0.62), 0.075),
    point(1.02, along(hero, 0.3), 0.035),
    point(0.82, along(hero, 0.92), -0.035),
    point(0.18, firstGap, -0.055),
    point(0.04, along(first, 0.12)),
    point(0.32, along(first, 0.38), 0.045),
    point(0.94, along(first, 0.62), 0.025),
    point(0.855, secondGap - sweep, -0.02),
    point(0.5, secondGap),
    point(0.145, secondGap + sweep, -0.02),
    point(0.02, along(second, 0.36), -0.055),
    point(0.61, along(second, 0.57), 0.025),
    point(1.01, along(second, 0.81), 0.035),
    point(0.74, lastGap, -0.015),
    point(0.19, along(end, 0.08), -0.025),
    point(-0.2, along(end, 0.42)),
    point(-0.54, along(end, 0.85)),
  ] : [
    point(-0.2, along(hero, -2.25)),
    point(0.78, along(hero, -1.34), 0.09),
    point(0.97, along(hero, -0.07), 0.085),
    point(0.83, along(hero, 0.77)),
    point(0.48, firstGap + 12, -0.12),
    point(0.18, along(first, 0.17), -0.035),
    point(0.115, along(first, 0.53), 0.035),
    point(0.225, along(first, 0.86), -0.018),
    point(0.50, secondGap),
    point(0.775, along(second, 0.14), -0.018),
    point(0.89, along(second, 0.52), -0.12),
    point(0.81, along(second, 0.84)),
    point(0.555, lastGap + 20, 0.06),
    point(0.19, end.top - 28, -0.03),
    point(0.105, along(end, 0.54)),
    point(-0.13, along(end, 0.76)),
    point(-0.48, along(end, 0.82)),
    point(-0.80, along(end, 0.85)),
  ];

  const shoulders = [
    { span: hero, peak: -0.07, spread: 0.48, radius: heroRadius },
    { span: first, peak: 0.48, spread: 0.34, radius: firstRadius },
    { span: second, peak: 0.49, spread: 0.34, radius: secondRadius },
    { span: end, peak: compact ? 0.12 : 0.68, spread: 0.32, radius: firstRadius * 0.78 },
  ].map(({ span, peak, spread, radius }) => ({
    center: span.top + (span.bottom - span.top) * peak,
    spread: (span.bottom - span.top) * spread,
    growth: radius - neckRadius,
  }));

  // Integrate in cell units so the hexagons expand axially as the tube widens.
  const pitch = Math.max(30, Math.min(91, width * (compact ? 0.092 : 0.064)));
  const path: RibbonPoint[] = [];
  if (compact) {
    shoulders.push(
      { center: firstGap - approach * 0.2, spread: approach * 0.42, growth: width * 0.045 },
      { center: lastGap - 45, spread: width * 0.32, growth: width * 0.036 },
    );
  }
  for (const { x, y, z, dz, slope } of sampleCenterline(controls)) {
    let radius = neckRadius;
    for (const shoulder of shoulders) {
      radius += shoulder.growth * bell((y - shoulder.center) / Math.max(1, shoulder.spread));
    }
    const edge = Math.abs(y - secondGap) / Math.max(gap, 1);
    radius += (bridgeRadius - radius) * (1 - smooth((edge - 0.46) / 0.55));
    const previous = path[path.length - 1];
    const spacing = pitch * 0.5 + radius * 0.57;
    const step = previous
      ? Math.hypot((x - previous.x) * (1 - z / focal), (y - previous.y) * (1 - z / focal), z - previous.z) / spacing
      : 0;
    path.push({ x, y, z, dz, radius, slope, cell: (previous?.cell ?? 0) + step });
  }

  // Compute a fixed end stop for the camera, with room for the front
  // wall even during elastic expansion. The phone retains more of the S.
  const middle = path[findSegment(path, "y", secondGap)];
  const closeRadius = Math.min(width * (compact ? 0.355 : 0.52), gap * 0.88);
  const clearance = Math.max(
    1.2 * bridgeRadius + focal * 0.115,
    bridgeRadius * Math.hypot(1, focal / Math.max(closeRadius, 1)),
  );
  const travel = Math.max(0, focal - middle.z - clearance);
  const particles = Math.ceil(path[path.length - 1].cell) + 2;

  return {
    path,
    compact,
    focal,
    crossing: { x: width / 2, y: secondGap, gap, travel, slope: middle.slope, cell: middle.cell },
    displacement: new Float32Array(particles),
    velocity: new Float32Array(particles),
    reach: maxRadius * 1.5,
    heroHeight: hero.bottom - hero.top,
    exitStart: cellAtHeight(path, second.bottom - 20),
    exitEnd: cellAtHeight(path, along(end, compact ? 0.13 : 0.69)),
    cues: chapters.map(chapter => {
      const y = along(chapter, 0.45);
      return { center: cellAtHeight(path, y), y };
    }),
  };
}

function findSegment(path: RibbonPoint[], key: "cell" | "y", value: number) {
  let first = 0;
  let last = path.length - 1;
  while (last - first > 1) {
    const middle = (first + last) >>> 1;
    if (path[middle][key] <= value) first = middle;
    else last = middle;
  }
  return first;
}

function cellAtHeight(path: RibbonPoint[], height: number) {
  const index = findSegment(path, "y", height);
  const a = path[index];
  const b = path[index + 1];
  const t = Math.min(1, Math.max(0, (height - a.y) / (b.y - a.y)));
  return a.cell + t * (b.cell - a.cell);
}

function smooth(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function rotationAt(cell: number, progress: number, time: number) {
  // A traveling wave winds and unwinds the surface with a delay along the tube.
  const lag = progress * turn * 2.25 - time * 0.94;
  const wave = 0.62 * Math.sin(lag) + 0.13 * Math.sin(2 * lag - 0.6);
  const twist = 1.16 * turn * progress + 0.14 * Math.sin(cell * 0.31);
  return twist + wave - time * 0.26 - 0.09 * Math.sin(time * 0.63);
}

// Axial springs couple neighboring rings. A winding wave pulls on the lattice,
// then the damped joints relax. Small time steps keep it stable after long frames.
export function stepRibbonTension(ribbon: Ribbon, time: number, delta: number) {
  const { displacement, velocity, path } = ribbon;
  const last = displacement.length - 1;
  const total = path[path.length - 1].cell;
  const steps = Math.ceil(delta * 60);
  if (!steps) return;
  const dt = delta / steps;
  for (let step = 0; step < steps; step++) {
    for (let i = 1; i < last; i++) {
      const wind = turn * 2.25 * i / total - time * 0.94;
      const torque = 0.62 * Math.cos(wind) + 0.26 * Math.cos(2 * wind - 0.6);
      const load = 0.16 * torque * Math.sin(i * 0.96 - 1.32 * time);
      const coupling = displacement[i - 1] + displacement[i + 1] - 2 * displacement[i];
      velocity[i] += dt * (36 * (load - displacement[i]) + 13 * coupling - 8 * velocity[i]);
    }
    for (let i = 1; i < last; i++) displacement[i] += dt * velocity[i];
  }
}

function strainAt(values: Float32Array, cell: number) {
  const x = Math.min(values.length - 2, Math.max(0, cell));
  const i = Math.floor(x);
  const t = x - i;
  const a = values[Math.max(0, i - 1)];
  const b = values[i];
  const c = values[i + 1];
  const d = values[Math.min(values.length - 1, i + 2)];
  const p = (c - a) * 0.5;
  const q = a - 2.5 * b + 2 * c - 0.5 * d;
  const r = (d - a + 3 * (b - c)) * 0.5;
  return { shift: b + t * (p + t * (q + t * r)), stretch: p + t * (2 * q + 3 * t * r) };
}

// The focal length never changes. Move the eye in world units, following
// a shallow arc as it tracks the crossing, then retrace it on reverse scroll.
export function cameraAt(ribbon: Ribbon, frame: RibbonFrame) {
  const { crossing, focal, compact } = ribbon;
  const y = crossing.y - frame.top;
  const distance = y - frame.height * 0.54;
  const reach = compact
    ? Math.max(frame.height * 0.62, crossing.gap * 0.85)
    : Math.min(frame.height, crossing.gap) * 0.92;
  const position = (distance + frame.top - (frame.cameraTop ?? frame.top)) / Math.max(1, reach);
  const amount = frame.parallax ? smooth((1 - Math.abs(position)) / 0.93) : 0;
  // Ease in apparent size so the last few centimetres do not rush past.
  const remaining = (1 - crossing.travel / focal) ** amount;
  const travel = focal * (1 - remaining);
  const truck = crossing.x * (0.045 + 0.24 * position);
  const macro = smooth((amount - 0.46) / 0.54);
  const hold = frame.parallax ? 1 - smooth((Math.abs(position) - 0.055) / 0.21) : 0;
  // Rotate the camera about the tangent of the crossing, keeping it framed.
  const orbit = (compact ? 10 : 16) * Math.PI / 180 * amount * (1 - 0.48 * position);
  const sideX = 1 / Math.hypot(1, crossing.slope);
  const sideY = -crossing.slope * sideX;
  return {
    focal, amount, travel, x: crossing.x, y, macro, hold, orbit,
    sideX, sideY, cos: Math.cos(orbit), sin: Math.sin(orbit),
    eyeX: truck * remaining * amount,
    eyeY: distance * remaining * amount,
  };
}

export type Lens = ReturnType<typeof cameraAt>;

function sectionAt(ribbon: Ribbon, cell: number, frame: RibbonFrame, lens: Lens) {
  const { path, exitStart, exitEnd, heroHeight } = ribbon;
  const { time, parallax, top, height } = frame;
  const { shift, stretch } = strainAt(ribbon.displacement, cell);
  const station = cell + shift;
  const index = findSegment(path, "cell", station);
  const start = path[index];
  const end = path[index + 1];
  const t = Math.max(0, Math.min(1, (station - start.cell) / (end.cell - start.cell)));
  const slope = start.slope + (end.slope - start.slope) * t;
  const tangentLength = Math.hypot(slope, 1);
  const progress = cell / path[path.length - 1].cell;
  const x = start.x + (end.x - start.x) * t;
  const y = start.y + (end.y - start.y) * t;
  const z = start.z + (end.z - start.z) * t;
  const dz = (start.dz + (end.dz - start.dz) * t) / (1 - z / lens.focal);
  const cosPitch = 1 / Math.hypot(1, dz);
  const radius = start.radius + (end.radius - start.radius) * t;
  const breath = 1 + 0.028 * Math.sin(time * 0.83 - progress * turn);
  const exit = smooth((cell - exitStart) / (exitEnd - exitStart));
  const closeUp = 1 - smooth(y / (heroHeight * 0.55));
  const view = (y - top) / height - 0.5;
  const winding = (frame.scrollTwist ?? 0) * (0.8 - 0.18 * Math.tanh(view)) * (1 - exit);
  const v = (y - ribbon.crossing.y) / Math.max(1, ribbon.crossing.gap);
  // Use one fixed optical axis throughout the crossing. Far outside the
  // shot the page returns to its local projection (hero and sail artwork).
  const perspective = 1 - smooth((Math.abs(v) - 0.78) / 0.52);
  const sweep = ribbon.compact ? bell(v * 1.94) : 0;
  const phase = smooth(v + 0.58);
  const twist = sweep * (0.62 * Math.sin(phase * 3.35 - 1.22) + 0.2 * Math.sin(time - 3.1 * phase));
  const offsetX = (x - lens.x) * perspective;
  const offsetY = (y - top - lens.y) * perspective;
  const rest = 1 - z / lens.focal;
  const side = (offsetX * lens.sideX + offsetY * lens.sideY) * rest;
  const lateral = side * (lens.cos - 1) - z * lens.sin;
  const focusBand = bell((view - 0.24 * Math.sin(time * 0.49)) * 4.4);

  return {
    cell,
    x,
    y: y - top,
    z: z * lens.cos + side * lens.sin,
    cosPitch,
    sinPitch: dz * cosPitch,
    lens,
    offsetX, offsetY,
    viewX: offsetX * rest + lens.sideX * lateral - lens.eyeX,
    viewY: offsetY * rest + lens.sideY * lateral - lens.eyeY,
    radius: radius * breath / Math.sqrt(1 + stretch),
    tx: slope / tangentLength,
    ty: 1 / tangentLength,
    rotation: rotationAt(cell, progress, time) + twist + winding,
    focusBand,
    exit,
    closeUp,
    view,
    parallax: parallax * Math.tanh(view),
  };
}

type Section = ReturnType<typeof sectionAt>;

// Measure the shortest distance around the circular lattice, including its seam.
function latticeDistance(cell: number, row: number, originCell: number, originRow: number) {
  const delta = row - originRow;
  return Math.hypot(cell - originCell, delta - circumference * Math.round(delta / circumference));
}

function bell(value: number) {
  return Math.exp(-value * value);
}

function flowAt(time: number) {
  return 0.3 + time * 0.22 + 0.035 * Math.sin(time * 0.7);
}

function chapterSignals(ribbon: Ribbon, { time, cueStarts }: RibbonFrame) {
  const total = ribbon.path[ribbon.path.length - 1].cell;
  return ribbon.cues.map(({ center }, index) => {
    const period = 4.8;
    const age = Math.max(0, time - cueStarts[index]) % period;
    const start = time - age;
    const angle = rotationAt(center, center / total, start);
    const row = Math.round((Math.PI / 2 - angle) * circumference / turn);
    const offset = flowAt(start) + Math.abs(row % 2) * 0.5;
    return {
      index,
      row,
      cell: Math.round(center - offset) + offset + flowAt(time) - flowAt(start),
      progress: age / period,
    };
  });
}

type Signal = ReturnType<typeof chapterSignals>[number];

function signalLight(signal: Signal, cell: number, row: number) {
  const { progress, index } = signal;
  const envelope = smooth(progress * 9) * smooth((1 - progress) * 5);
  if (!envelope) return 0;
  if (index === 0) {
    const distance = latticeDistance(cell, row, signal.cell, signal.row);
    // Question: illuminate one hexagon before sending its first wave.
    const source = (1 - smooth((distance - 0.63) / 0.18)) * (1 - smooth((progress - 0.24) * 5));
    const wave = bell((distance - Math.max(0, progress - 0.26) * 9 - 0.58) * 3);
    return envelope * (source + 0.68 * wave);
  }
  if (index === 1) {
    // Community: the first junction relays the signal to two neighboring branches.
    const junction = latticeDistance(cell, row, signal.cell + 0.5, signal.row + 0.375);
    const branch = Math.min(
      latticeDistance(cell, row, signal.cell + 1, signal.row + 0.625),
      latticeDistance(cell, row, signal.cell - 0.5, signal.row - 0.375),
    );
    const relay = smooth((progress - 0.18) * 15) * bell((branch - (progress - 0.21) * 7) * 3.5);
    return envelope * (bell((junction - progress * 8) * 3) + 0.8 * relay);
  }
  if (index === 2) {
    // Mentor: converge on a single shared vertex, then hold the light there.
    const junction = latticeDistance(cell, row, signal.cell, signal.row + 0.625);
    return envelope * bell((junction - Math.max(0, 0.72 - progress) * 8) * 2.7);
  }
  // Progress: a broad wave crosses the entire circumference.
  const offset = cell - signal.cell - (progress - 0.45) * 17;
  return envelope * (0.85 * bell(offset * 1.7) + 0.4 * bell((offset + 1) * 0.85));
}

function project(section: Section, row: number, frame: RibbonFrame, signals: Signal[], fibre = false) {
  const { cell, exit, closeUp } = section;
  const { pointer, time } = frame;
  // As the transverse links disappear, each zigzag straightens into one strand.
  const whole = Math.round(row);
  const strand = whole + Math.max(-0.5, Math.min(0.5, (row - whole) / 0.75));
  const strandAngle = strand / circumference * turn;
  const gather = smooth(exit * 2.4);
  const angle = (row + (strand - row) * gather) / circumference * turn + section.rotation;
  // Orthogonal basis of a true circle perpendicular to the 3D tangent.
  const forward = Math.sin(angle);
  const normal = Math.cos(angle);
  const tilt = -section.sinPitch * forward;
  const { lens, offsetX, offsetY, viewX, viewY } = section;
  const rx = normal * section.ty + tilt * section.tx;
  const ry = -normal * section.tx + tilt * section.ty;
  const rz = forward * section.cosPitch;
  const side = rx * lens.sideX + ry * lens.sideY;
  const lateral = side * (lens.cos - 1) - rz * lens.sin;
  const nx = rx + lateral * lens.sideX;
  const ny = ry + lateral * lens.sideY;
  const depth = rz * lens.cos + side * lens.sin;
  const radius = section.radius * (fibre ? 1.035 : 1);
  const eye = Math.max(lens.focal * 0.11, lens.focal - section.z - lens.travel);
  const plane = Math.max(lens.focal * 0.1, eye - radius * depth);
  const scale = lens.focal / plane;
  const incidence = (depth * eye - nx * viewX - ny * viewY - radius) / Math.hypot(viewX, viewY, eye);
  const drift = Math.sin(strandAngle * 2 + time * 0.9 + cell * 0.82);
  const release = exit * (0.48 * drift + 0.35 * normal);
  const axial = depth * section.parallax * (1 - lens.amount);
  // Project the anchors too. A fixed outer anchor would fold the tube
  // back into the viewport while its centre is travelling out of frame.
  const anchorScale = lens.focal / eye;
  const anchorX = lens.x + (section.x - lens.x - offsetX) * anchorScale;
  const anchorY = lens.y + (section.y - lens.y - offsetY) * anchorScale;
  let x = anchorX + scale * (viewX + radius * (nx + release * section.ty + axial * section.tx));
  let y = anchorY + scale * (viewY + radius * (ny - release * section.tx + axial * section.ty));

  const glint = cell - 1.28 * time + 0.82 * Math.cos(angle);
  let light = 0.4 * bell((glint - Math.round(glint / 14) * 14) * 2.8);
  for (const signal of signals) {
    if (Math.abs(cell - signal.cell) < 10) light += signalLight(signal, cell, row);
  }

  if (pointer) {
    const dx = pointer.x - x;
    const dy = pointer.y - y;
    const influence = pointer.strength * Math.exp(-(dx * dx + dy * dy) / 9500);
    x += dx * influence * 0.18;
    y += dy * influence * 0.18;
    light += influence;
    if (pointer.ripple) {
      const age = time - pointer.ripple.start;
      const origin = pointer.ripple.cell + flowAt(time) - flowAt(pointer.ripple.start);
      const distance = latticeDistance(cell, row, origin, pointer.ripple.row);
      light += bell((distance - age * 3.8) * 3) * smooth(1 - age / 1.8);
    }
  }

  if (exit > 0 && frame.arrival) {
    light += 0.87 * bell((frame.arrival.elapsed - 1.15 * exit) * 3) * smooth(exit * 4);
  }

  // Looking through the near wall attenuates and softens rear wires, most
  // strongly in close-up. The six free filaments have no enclosing wall.
  const rear = (1 - smooth((incidence + 0.22) / 0.38)) * (1 - exit);
  const transmission = 1 - rear * (0.38 + 0.49 * lens.amount);
  const defocus = Math.abs(depth * 0.72 + closeUp * 1.48 - 0.45 + section.view * 0.38);
  const falloff = (1 - section.focusBand) * (1 - exit) * (0.18 + 0.45 * (1 - Math.abs(depth)));
  const blur = Math.max(0, defocus - 0.46) ** 2 * 1.4 + rear * (0.12 + lens.amount * 1.8) + falloff;
  let fade = 1 - smooth((exit - 0.38 + 0.14 * Math.sin(strandAngle)) / 0.62);
  if (frame.arrival && exit > 0.55 && (strand === 1.5 || strand === 4.5)) {
    const age = frame.arrival.elapsed;
    const peel = smooth(age * 3) * (1 - smooth((age - 1.18) / 0.95));
    fade *= 1 - peel * smooth((exit - 0.55) * 7);
  }
  return {
    x, y, cell, row, depth, blur, nx, ny, plane, incidence,
    thickness: Math.min(2.4, Math.max(0.82, scale) ** 0.56)
      * (1 + lens.macro * (0.27 + 0.49 * Math.max(0, incidence))) * (fibre ? 1.55 : 1),
    weld: 0,
    light: Math.min(1.6, light + exit * (0.22 + 0.19 * drift)),
    fade: fade * transmission * (1 - frame.focus * 0.16),
  };
}

type Vertex = ReturnType<typeof project>;
export type Wire = { a: Vertex; b: Vertex; fade: number; fibre?: boolean };

// Start a ripple on the nearest visible filament. Its origin is stored on the
// moving lattice, so turning the cylinder never detaches it from the wire.
export function exciteWire(wires: Wire[], pointer: Interaction, time: number) {
  let nearest = 38 ** 2;
  for (const { a, b, fade } of wires) {
    if (fade < 0.12 || a.incidence + b.incidence < 0) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dot = (pointer.x - a.x) * dx + (pointer.y - a.y) * dy;
    const t = Math.max(0, Math.min(1, dot / Math.max(0.001, dx * dx + dy * dy)));
    const distance = (a.x + t * dx - pointer.x) ** 2 + (a.y + t * dy - pointer.y) ** 2;
    if (distance < nearest) {
      nearest = distance;
      pointer.ripple = {
        cell: a.cell + (b.cell - a.cell) * t,
        row: a.row + (b.row - a.row) * t,
        start: time,
      };
    }
  }
}

export type GlassFace = {
  outline: { x: number; y: number }[];
  strength: number;
  sheen: number;
};

// Mirror the three unique edges to close a cell on its actual curved surface.
// The material index follows the mesh across the fractional flow wrap.
function reflectCell(
  faces: GlassFace[], current: Section[], previous: Section[], start: number,
  row: number, material: number, frame: RibbonFrame,
) {
  if ((material * 7 + row * 3) % 5 !== 0 || current[start].exit > 0) return;
  const center = project(current[start], row, frame, []);
  const facing = smooth((center.incidence - 0.19) / 0.35);
  const phase = frame.time * 0.96 - material * 0.72 + row * 1.65 + center.ny * 1.4;
  const sheen = Math.sin(phase);
  const strength = facing * Math.max(0, Math.cos(phase)) ** 3 * center.fade;
  if (strength < 0.018) return;

  const outline = [];
  const half = (current.length - 1) / 2;
  for (const side of [1, -1]) {
    for (let i = 1; i < hexagon.length; i++) {
      const [ax, ay] = hexagon[i - 1];
      const [bx, by] = hexagon[i];
      const steps = ax === bx ? half * 1.5 : half;
      for (let j = 0; j < steps; j++) {
        const k = start + side * (ax * 2 * half + Math.sign(bx - ax) * j);
        const section = k < 0 ? previous[2 * half + k] : current[k];
        const point = project(section, row + side * (ay + (by - ay) * j / steps), frame, []);
        outline.push({ x: point.x, y: point.y });
      }
    }
  }
  faces.push({ outline, strength, sheen });
}

export function honeycombFrame(
  ribbon: Ribbon, frame: RibbonFrame, faces?: GlassFace[], lens = cameraAt(ribbon, frame),
) {
  const { path, reach } = ribbon;
  const { top, height, time } = frame;
  const flow = flowAt(time);
  const phase = flow % 1;
  let previous: Section[] | undefined;
  const firstColumn = Math.floor(cellAtHeight(path, top - reach) - phase) - 1;
  const lastColumn = Math.ceil(cellAtHeight(path, top + height + reach) - phase);
  const signals = chapterSignals(ribbon, frame).filter(signal => signal.progress > 0);
  const halfSteps = ribbon.compact ? 8 : 12;
  // A single helix sits just above the glass wall. Index it by the same
  // continuous cell coordinates as the mesh so there is no seam at flow % 1.
  const center = ribbon.crossing.cell;
  const angle = rotationAt(center, center / path[path.length - 1].cell, time);
  const phaseRow = 1.5 - angle * circumference / turn + 0.63 * Math.sin(time * 0.58);
  const fibrePoint = (s: Section) => project(s, phaseRow + (s.cell - center) * 0.89, frame, [], true);
  const front: Wire[] = [];
  const signature: Wire[] = [];
  const back: Wire[] = [];

  for (let column = firstColumn; column <= lastColumn; column++) {
    // Share cross-sections between all six rows. Keep curved edges smooth even
    // when an individual hexagon fills most of the viewport.
    const sections = Array.from({ length: 2 * halfSteps + 1 }, (_, i) =>
      sectionAt(ribbon, column + phase + i / (2 * halfSteps), frame, lens),
    );
    if (sections[0].cell < ribbon.exitStart) {
      let a = fibrePoint(sections[0]);
      for (let i = 1; i < sections.length; i++) {
        const b = fibrePoint(sections[i]);
        const endFade = smooth((ribbon.exitStart - b.cell) / 2.4);
        if (endFade && a.cell >= 0 && Math.max(a.y, b.y) >= -24 && Math.min(a.y, b.y) <= height + 24) {
          const facing = (a.incidence + b.incidence) * 0.5;
          const fade = endFade * (0.055 + 0.945 * smooth((facing + 0.18) / 0.58));
          const wires = facing > 0 ? signature : back;
          wires.push({ a, b, fade, fibre: true });
        }
        a = b;
      }
    }
    for (let row = 0; row < circumference; row++) {
      const start = row % 2 * halfSteps;
      if (faces && previous) {
        reflectCell(faces, sections, previous, start, row, column - Math.floor(flow), frame);
      }
      for (let i = 1; i < hexagon.length; i++) {
        const [ax, ay] = hexagon[i - 1];
        const [bx, by] = hexagon[i];
        const origin = start + ax * 2 * halfSteps;
        const from = sections[origin];
        const to = sections[start + bx * 2 * halfSteps];
        const crossLink = ax === bx;
        const fade = crossLink ? 1 - smooth(from.exit * 2.4) : 1;
        if (fade === 0 || from.cell < 0 || to.cell > path[path.length - 1].cell) continue;

        const steps = crossLink ? halfSteps * 1.5 : halfSteps;
        let a = project(from, row + ay, frame, signals);
        const end = project(to, row + by, frame, signals);
        // A whole arc can double back over its own silhouette even when its
        // ends face the eye. Attenuate that fold as well as local grazing.
        const alignment = Math.abs(a.incidence + end.incidence) / 2;
        const arcVisibility = crossLink ? smooth((alignment - 0.07) / 0.28) : 1;
        if (!arcVisibility) continue;
        for (let step = 1; step <= steps; step++) {
          const section = crossLink ? from : sections[origin + Math.sign(bx - ax) * step];
          const b = step === steps ? end : project(section, row + ay + (by - ay) * step / steps, frame, signals);
          if (a.fade + b.fade > 0 && Math.max(a.y, b.y) >= -20 && Math.min(a.y, b.y) <= height + 20) {
            const facing = (a.incidence + b.incidence) / 2;
            const wires = facing > 0 ? front : back;
            // Each transverse edge owns exactly two three-way glass junctions.
            // Suppress foreshortened arcs as they turn edge-on to the viewer.
            let grazing = 1;
            if (crossLink) {
              if (step === 1) a.weld = smooth(a.incidence * 3);
              if (step === steps) b.weld = smooth(b.incidence * 3);
              grazing = arcVisibility * (0.16 + 0.84 * smooth(Math.abs(facing) / 0.32));
            }
            wires.push({ a, b, fade: fade * grazing * (a.fade + b.fade) * 0.5 });
          }
          a = b;
        }
      }
    }
    previous = sections;
  }
  if (frame.arrival && frame.arrival.elapsed < 6.6) {
    // Continue two of the six strands along their actual moving tangents.
    const cut = ribbon.exitStart + 0.54 * (ribbon.exitEnd - ribbon.exitStart);
    const source = sectionAt(ribbon, cut, frame, lens);
    const tangent = sectionAt(ribbon, cut + 0.04, frame, lens);
    const anchors = [1.5, 4.5].map(row => ({
      start: project(source, row, frame, signals),
      next: project(tangent, row, frame, signals),
    }));
    drawSails(front, frame.arrival, ribbon.compact, anchors);
  }
  return back.concat(front, signature);
}

// Canvas fallback while the shader loads and on devices without WebGL 2.
export function paintHoneycombRibbon(context: CanvasRenderingContext2D, wires: Wire[], width: number) {
  context.lineCap = "round";
  for (const { a, b, fade, fibre } of wires) {
    const facing = (a.depth + b.depth + 2) / 4;
    const pulse = (a.light + b.light) / 2;
    context.lineWidth = a.thickness * ((width <= 720 ? 0.76 : 0.86) + facing * 0.45 + pulse * 0.8);
    context.globalAlpha = fade * Math.min(1, 0.28 + 0.61 * facing ** 2 + pulse * facing) / (1 + a.blur);
    const pearl = facing > 0.57 && facing < 0.83;
    context.strokeStyle = fibre ? "#FFC76B" : pulse > 0.3 ? "#c2ffed" : pearl ? "#9dcde0" : facing > 0.48 ? "#80bcaf" : "#40446f";
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
    if (a.weld || b.weld) {
      const joint = a.weld ? a : b;
      context.beginPath();
      context.arc(joint.x, joint.y, joint.weld * context.lineWidth * 1.1, 0, turn);
      context.fillStyle = "#dbfff5";
      context.fill();
    }
  }
  context.globalAlpha = 1;
}

type Point = { x: number; y: number };
type Edge = { a: Point; b: Point };

// Geometry and projection from Docs/branding/retained/torsion-en-s.html.
export const TORSION_PERIOD = 18;
export const TORSION_START = 0.3;
export const TORSION_SPEED = 0.34;
const circumference = 12;

function wrap(value: number, period: number) {
  return ((value % period) + period) % period;
}

function smooth(value: number) {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
}

function random(column: number, row: number, seed: number) {
  const value = Math.sin(column * 127.1 + row * 311.7 + seed * 43.3) * 43758.5453;
  return value - Math.floor(value);
}

function cellSite(column: number, row: number): Point {
  const x = wrap(column, TORSION_PERIOD);
  const y = wrap(row, circumference);
  return {
    x: column + wrap(row, 2) * 0.5 + (random(x, y, 9) - 0.5) * 1.08,
    y: row + (random(x, y, 20) - 0.5) * 1.08,
  };
}

function clipToNeighbor(points: Point[], center: Point, neighbor: Point) {
  const midpoint = { x: (center.x + neighbor.x) / 2, y: (center.y + neighbor.y) / 2 };
  const signedDistance = (point: Point) =>
    (point.x - midpoint.x) * (neighbor.x - center.x) + (point.y - midpoint.y) * (neighbor.y - center.y);
  const clipped: Point[] = [];
  for (let index = 0; index < points.length; index++) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    const da = signedDistance(a);
    const db = signedDistance(b);
    if (da <= 0) clipped.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      clipped.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
    }
  }
  return clipped;
}

function buildMesh() {
  const edges = new Map<string, Edge>();
  const key = (p: Point) => [p.x, p.y].map(n => Math.round(n * 10000)).join(",");
  function addEdge(a: Point, b: Point) {
    const shiftX = TORSION_PERIOD * Math.floor(((a.x + b.x) / 2 + 1e-8) / TORSION_PERIOD);
    const shiftY = circumference * Math.floor(((a.y + b.y) / 2 + 1e-8) / circumference);
    const start = { x: a.x - shiftX, y: a.y - shiftY };
    const end = { x: b.x - shiftX, y: b.y - shiftY };
    const startKey = key(start);
    const endKey = key(end);
    if (startKey !== endKey) edges.set([startKey, endKey].sort().join("/"), { a: start, b: end });
  }

  for (let row = 0; row < circumference; row++) {
    for (let column = 0; column < TORSION_PERIOD; column++) {
      const center = cellSite(column, row);
      const { x, y } = center;
      let cell = [
        { x: x - 2, y: y - 2 },
        { x: x + 2, y: y - 2 },
        { x: x + 2, y: y + 2 },
        { x: x - 2, y: y + 2 },
      ];
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (dx || dy) cell = clipToNeighbor(cell, center, cellSite(column + dx, row + dy));
        }
      }
      cell.forEach((point, index) => addEdge(point, cell[(index + 1) % cell.length]));
    }
  }

  return [...edges.values()];
}

const mesh = buildMesh();

export function projectTorsionFrame(phase: number, width: number, height: number) {
  const fieldWidth = 8.8;
  const offset = wrap(phase, TORSION_PERIOD);

  function project(point: Point, repeat: number) {
    const u = (point.x + repeat * TORSION_PERIOD + offset) / fieldWidth;
    const eased = smooth(u);
    const angle = (point.y / circumference) * (2 * Math.PI) + 2.3 * eased + 0.38;
    const depth = Math.cos(angle);
    const taper = 1.53 + (0.37 - 1.53) * smooth((u + 0.05) / 1.05);
    const widthAtU = taper + 0.03 * smooth((u - 0.75) / 0.25);
    const axis = 0.50 + 0.15 * Math.sin(u * 4.1 - 0.42) + 0.09 * eased;
    return {
      x: width * (u + (0.057 - 0.029 * eased) * depth),
      y: height * (axis + 0.5 * widthAtU * Math.sin(angle)),
      depth,
    };
  }

  const lines = [];
  for (const edge of mesh) {
    for (let repeat = -2; repeat <= 0; repeat++) {
      const shift = repeat * TORSION_PERIOD + offset;
      const left = Math.min(edge.a.x, edge.b.x) + shift;
      const right = Math.max(edge.a.x, edge.b.x) + shift;
      if (right < -2 || left > fieldWidth + 2) continue;
      const a = project(edge.a, repeat);
      const b = project(edge.b, repeat);
      lines.push({ a, b, opacity: 0.5 + 0.40 * (a.depth + b.depth + 2) / 4 });
    }
  }
  return lines;
}

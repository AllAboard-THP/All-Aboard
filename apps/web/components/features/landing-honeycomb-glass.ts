import type { GlassFace, Lens, Wire } from "./landing-honeycomb-geometry";

type Point = { x: number; y: number };
export type ReplyPulse = { start: number; origin?: Point };

export function paintGlass(ctx: CanvasRenderingContext2D, faces: GlassFace[]) {
  ctx.save();
  for (const { outline, strength, sheen } of faces) {
    // Place the reflection along a diagonal in screen space, clipped by
    // the moving boundary of this particular honeycomb cell.
    let lo = Infinity;
    let hi = -Infinity;
    ctx.beginPath();
    for (const { x, y } of outline) {
      lo = Math.min(lo, x * 0.6 + y * 0.8);
      hi = Math.max(hi, x * 0.6 + y * 0.8);
      ctx.lineTo(x, y);
    }
    if (hi - lo < 1) continue;
    const shift = (hi - lo) * sheen * 0.65;
    lo += shift;
    hi += shift;
    const glass = ctx.createLinearGradient(lo * 0.6, lo * 0.8, hi * 0.6, hi * 0.8);
    glass.addColorStop(0, "rgba(109,196,211,0)");
    glass.addColorStop(0.39, "rgba(126,199,236,0.07)");
    glass.addColorStop(0.5, "rgba(215,255,247,0.18)");
    glass.addColorStop(0.59, "rgba(170,227,255,0.055)");
    glass.addColorStop(1, "rgba(122,215,205,0)");
    ctx.globalAlpha = strength;
    ctx.fillStyle = glass;
    ctx.fill();
  }
  ctx.restore();
}

function glow(ctx: CanvasRenderingContext2D, { x, y }: Point, radius: number, strength: number) {
  const halo = ctx.createRadialGradient(x, y, 0, x, y, radius);
  halo.addColorStop(0, "#e5fff9");
  halo.addColorStop(0.12, "rgba(156,255,236,0.75)");
  halo.addColorStop(0.46, "rgba(110,220,246,0.25)");
  halo.addColorStop(1, "rgba(85,184,199,0)");
  ctx.globalAlpha = strength;
  ctx.fillStyle = halo;
  ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
}

export function paintReply(
  ctx: CanvasRenderingContext2D, pulse: ReplyPulse, age: number, wires: Wire[], end: Point, offset: number,
) {
  if (!pulse.origin) {
    // Lift off from the nearest lit side of the mesh, keeping room for the
    // arc even when the thread is only a few pixels from the phone's edge.
    let nearest = Infinity;
    for (const { a, fade } of wires) {
      if (a.x < 0 || a.x > end.x - 8 || a.incidence < 0.15 || fade < 0.35) continue;
      const distance = Math.hypot(end.x - a.x, 2 * (end.y - 94 - a.y));
      if (distance < nearest) {
        nearest = distance;
        pulse.origin = { x: a.x, y: a.y + offset };
      }
    }
  }
  if (!pulse.origin) return;
  const x = pulse.origin.x;
  const y = pulse.origin.y - offset;
  const at = (t: number) => ({
    x: x + (end.x - x) * t,
    y: y + (end.y - y) * t * t * (3 - 2 * t),
  });
  const progress = Math.min(1, Math.max(0, (age - 0.14) / 0.81));
  const lead = progress * progress * (3 - 2 * progress);
  const energy = Math.min(1, age * 10) * Math.max(0, 1 - (Math.max(0, age - 0.95) / 0.65));
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  glow(ctx, { x, y }, 40, energy * (1 - progress) * 0.62);
  ctx.strokeStyle = "#bafeee";
  ctx.lineWidth = 1.65;
  ctx.lineCap = "round";
  let prev = at(lead);
  for (let i = 1; i <= 30; i++) {
    const t = Math.max(0, lead - i / 52);
    const p = at(t);
    ctx.globalAlpha = energy * (1 - i / 30) ** 2;
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    if (!t) break;
    prev = p;
  }
  glow(ctx, at(lead), 16 + 32 * Math.max(0, progress * 5 - 4), energy);
  ctx.restore();
}

// A sparse field in camera space. Only a few motes approach the near
// plane, where their highlights widen and dissolve into a circle of confusion.
const glints = Array.from({ length: 68 }, (_, i) => ({
  u: (i * 0.618034 + 0.33) % 1 - 0.5,
  v: (i * 0.414214 + 0.71) % 1 - 0.5,
  distance: [0.83, 1.1, 1.48, 2.45][i % 4],
  size: 0.52 + 0.42 * Math.sin(i * 19.3) ** 2,
}));

// Only two nearby motes pass through the close shot.
glints.push(
  { u: 0.112, v: -0.024, distance: 0.89, size: 0.9 },
  { u: -0.035, v: 0.037, distance: 0.88, size: 0.74 },
);

export function paintDepth(
  ctx: CanvasRenderingContext2D, lens: Lens, width: number, height: number, seconds: number,
) {
  if (!lens.amount) return;
  ctx.save();
  for (const [i, point] of glints.entries()) {
    const dx = (point.u * width + 5 * Math.sin(seconds * 0.28 + i)) * point.distance;
    const dy = (point.v * height + 7 * Math.cos(seconds * 0.22 + i)) * point.distance;
    const z = (1 - point.distance) * lens.focal;
    const side = dx * lens.sideX + dy * lens.sideY;
    const plane = lens.focal - lens.travel - z * lens.cos - side * lens.sin;
    if (plane < lens.focal * 0.035) continue;
    const scale = lens.focal / plane;
    const lateral = side * (lens.cos - 1) - z * lens.sin;
    const x = lens.x + scale * (dx + lateral * lens.sideX - lens.eyeX);
    const y = lens.y + scale * (dy + lateral * lens.sideY - lens.eyeY);
    const size = point.size * Math.sqrt(scale * point.distance);
    const amount = lens.amount * point.size;
    if (x < -65 || x > width + 65 || y < -65 || y > height + 65) continue;
    if (scale > 4) {
      const radius = Math.min(65, size * (4 + scale));
      const disc = ctx.createRadialGradient(x, y, 0, x, y, radius);
      disc.addColorStop(0, "#8af6e0");
      disc.addColorStop(0.7, "#b2def4");
      disc.addColorStop(1, "rgba(132,221,255,0)");
      ctx.fillStyle = disc;
      ctx.globalAlpha = amount * 0.075 * Math.min(1, (scale - 4) / 3);
      ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
    }
    glow(ctx, { x, y }, 5 * size, amount * 0.32 * Math.min(1, 4 / scale));
  }
  ctx.restore();
}

// Follow a visible three-way junction across successive frames. Ease the
// focus pull when that junction leaves the field, including reverse scroll.
export function createFocusPull() {
  let target: { x: number; y: number; plane: number } | undefined;
  return (wires: Wire[], lens: Lens, width: number, height: number, dt: number) => {
    if (!lens.macro) {
      target = undefined;
      return;
    }
    let nearest = Infinity;
    let joint;
    for (const { a, b } of wires) {
      const p = a.weld ? a : b;
      if (p.weld < 0.4 || p.x < 0 || p.x > width || p.y < 0 || p.y > height) continue;
      const centrality = Math.hypot(p.x - width * 0.5, p.y - height * 0.54);
      const score = centrality + (target ? 1.65 * Math.hypot(p.x - target.x, p.y - target.y) : 0);
      if (score < nearest) {
        nearest = score;
        joint = p;
      }
    }
    if (!joint) return;
    target ??= { x: joint.x, y: joint.y, plane: joint.plane };
    const ease = 1 - Math.exp(-dt * 12);
    target.x += (joint.x - target.x) * ease;
    target.y += (joint.y - target.y) * ease;
    target.plane += (joint.plane - target.plane) * ease;
    const focus = target;
    const strength = lens.macro * (width <= 720 ? 0.68 : 1);
    function sharpen(p: Wire["a"]) {
      const gap = Math.abs(p.plane - focus.plane) / lens.focal;
      const distance = Math.hypot((p.x - focus.x) / width, (p.y - focus.y) / height);
      const blur = Math.min(4, gap * 28 + distance * distance * 1.15);
      p.blur += strength * (blur - p.blur * 0.7);
      p.light += strength * 0.3 * Math.exp(-distance * distance * 50);
    }
    // Adjacent subsegments share endpoint objects.
    let previous;
    for (const { a, b } of wires) {
      if (a !== previous) sharpen(a);
      sharpen(b);
      previous = b;
    }
  };
}

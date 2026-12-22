import type { Wire } from "./landing-honeycomb-geometry";

// The same light footprints work with WebGL and the 2D fallback. Accumulate
// diffuse reflections on a small surface, below the sharp full-resolution mesh.
function footprint(color: string) {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 96;
  const context = sprite.getContext("2d");
  if (context) {
    const falloff = context.createRadialGradient(48, 48, 0, 48, 48, 48);
    falloff.addColorStop(0, color);
    falloff.addColorStop(0.24, color + "9c");
    falloff.addColorStop(0.56, color + "2d");
    falloff.addColorStop(1, color + "00");
    context.fillStyle = falloff;
    context.fillRect(0, 0, 96, 96);
  }
  return sprite;
}

export function createReflection(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const cool = footprint("#416ae5");
  const mint = footprint("#3cc8ba");
  const honey = footprint("#ffc76b");
  let spread = 0;
  return {
    resize(width: number, height: number) {
      canvas.width = Math.ceil(width / 6);
      canvas.height = Math.ceil(height / 6);
      context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      context.globalCompositeOperation = "lighter";
      spread = Math.max(50, Math.min(148, width * 0.114));
    },
    draw(wires: Wire[], hold: number) {
      context.clearRect(0, 0, canvas.width * 6, canvas.height * 6);
      for (const { a, b, fade, fibre } of wires) {
        if (a.incidence < -0.22 || fade < 0.05) continue;
        const pulse = (a.light + b.light) / 2;
        const radius = spread * a.thickness * (0.83 + pulse * 0.28);
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        // Integrate light by projected length so changing tessellation does
        // not change brightness. The normal steers the reflected footprint.
        const energy = fade * length / radius * (0.047 + 0.112 * pulse) * a.thickness;
        if (energy < 0.002) continue;
        const x = (a.x + b.x) * 0.5 + radius * (a.nx * 0.24 - 0.06);
        const y = (a.y + b.y) * 0.5 + radius * (a.ny * 0.24 + 0.12);
        const tint = Math.max(0, Math.min(1, (a.nx - 0.12) * 1.65 - pulse));
        const alpha = Math.min(0.22, energy) * (1 - 0.45 * hold);
        if (fibre) {
          context.globalAlpha = alpha;
          context.drawImage(honey, x - radius, y - radius, 2 * radius, 2 * radius);
          continue;
        }
        if (tint < 1) {
          context.globalAlpha = alpha * (1 - tint);
          context.drawImage(mint, x - radius, y - radius, 2 * radius, 2 * radius);
        }
        if (tint > 0) {
          context.globalAlpha = alpha * tint;
          context.drawImage(cool, x - radius, y - radius, 2 * radius, 2 * radius);
        }
      }
    },
  };
}

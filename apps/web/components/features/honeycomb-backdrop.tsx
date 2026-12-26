"use client";

import { useEffect, useRef } from "react";

import { cn } from "@allaboard/ui/lib/utils";

import {
  cameraAt,
  createHoneycombRibbon,
  type GlassFace,
  honeycombFrame,
  paintHoneycombRibbon,
  type RibbonFrame,
  stepRibbonTension,
  type Wire,
} from "./landing-honeycomb-geometry";
import { paintGlass } from "./landing-honeycomb-glass";
import { createRibbonMotion } from "./landing-honeycomb-motion";
import { createReflection } from "./landing-honeycomb-reflection";
import type { createWireRenderer } from "./landing-honeycomb-webgl";

/**
 * Sections of the landing, measured at rest. The ribbon takes its curve from
 * them. `view` is the part of the page that shows: on a wide screen the
 * mentoring chapter, copy on the left and ribbon on the right; on a phone the
 * opening, where the ribbon keeps to the right edge and crosses under the text.
 */
type Page = {
  height: number;
  view: number;
  hero: Span;
  first: Span;
  second: Span;
  end: Span;
  chapters: Span[];
};
type Span = readonly [number, number];

const DESKTOP: Page = {
  height: 900,
  view: 3031,
  hero: [0, 698],
  first: [900, 2282],
  second: [3182, 4468],
  end: [4669, 5489],
  chapters: [
    [900, 1556],
    [1636, 2282],
    [3182, 3780],
    [3860, 4468],
  ],
};
const PHONE: Page = {
  height: 844,
  view: -76,
  hero: [0, 555],
  first: [844, 2291],
  second: [2713, 4080],
  end: [4368, 5136],
  chapters: [
    [844, 1546],
    [1586, 2291],
    [2713, 3403],
    [3443, 4080],
  ],
};

/**
 * Without the shader (a phone, or a screen that is still loading it) the lit
 * side gets a second coat, in the tones the shader gives it. A brightness
 * filter would turn the honey green.
 */
function lightUp(context: CanvasRenderingContext2D, wires: Wire[]) {
  for (const { a, b, fade, fibre } of wires) {
    const facing = (a.depth + b.depth + 2) / 4;
    if (facing < 0.4) continue;
    context.globalAlpha = fade * facing ** 1.5;
    context.lineWidth = a.thickness * 1.15;
    context.strokeStyle = fibre ? "#ffc76b" : facing < 0.76 ? "#7cb8ea" : "#7cebcf";
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
  }
  context.globalAlpha = 1;
}

/**
 * The landing ribbon, alone, behind the sign-in and sign-up pages. Same
 * geometry, shaders and breathing; no scroll, no pointer. It draws one still
 * under reduced motion and on a phone, there without WebGL: nothing runs behind
 * a form that someone fills with their thumbs.
 */
export function HoneycombBackdrop({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const layer = ref.current;
    if (!layer) return;
    const [bounce, underlay, surface] = layer.querySelectorAll("canvas");
    const context = underlay.getContext("2d");
    if (!context) return;

    const wide = window.matchMedia("(min-width: 48rem)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const isStill = () => reduced.matches || !wide.matches;
    // Without a GPU the browser blurs the reflected light into a grey haze.
    const hasGpu = Boolean(document.createElement("canvas").getContext("webgl2"));
    const reflection = hasGpu ? createReflection(bounce) : undefined;
    const tick = createRibbonMotion();
    let renderer: ReturnType<typeof createWireRenderer> | undefined;
    let ribbon: ReturnType<typeof createHoneycombRibbon> | undefined;
    let width = 0;
    let height = 0;
    let top = 0;
    let time = 9.2;
    let last = 0;
    let frame = 0;
    let disposed = false;

    function requestPaint() {
      if (!disposed && !frame) frame = requestAnimationFrame(paint);
    }

    function paint(now: number) {
      frame = 0;
      if (!ribbon || !context) return;
      const still = isStill();
      const dt = still || !last ? 0 : Math.min((now - last) / 1000, 0.08);
      last = still ? 0 : now;
      const { elapsed, clock } = tick(dt, top, height, 0, false);
      time += elapsed;
      stepRibbonTension(ribbon, time, elapsed);

      const scene: RibbonFrame = {
        top,
        height,
        time,
        focus: 0,
        parallax: still ? 0 : 0.13,
        cueStarts: DESKTOP.chapters.map(() => Infinity),
      };
      const lens = cameraAt(ribbon, scene);
      const faces: GlassFace[] = [];
      const wires = honeycombFrame(ribbon, scene, faces, lens);
      reflection?.draw(wires, lens.hold);
      context.clearRect(0, 0, width, height);
      paintGlass(context, faces);
      if (renderer) renderer.draw(wires, clock, lens.macro);
      else {
        paintHoneycombRibbon(context, wires, width);
        lightUp(context, wires);
      }
      surface.hidden = !renderer;
      if (!still) requestPaint();
    }

    function measure() {
      if (!layer || !context) return;
      width = layer.clientWidth;
      height = layer.clientHeight;
      if (!width || !height) return;
      const page = wide.matches ? DESKTOP : PHONE;
      const scale = height / page.height;
      const span = ([from, to]: Span) => ({ top: from * scale, bottom: to * scale });
      const ratio = Math.min(window.devicePixelRatio || 1, 2, 2560 / width);
      top = page.view * scale;
      reflection?.resize(width, height);
      renderer?.resize(width, height, ratio);
      underlay.width = Math.round(width * ratio);
      underlay.height = Math.round(height * ratio);
      context.setTransform(underlay.width / width, 0, 0, underlay.height / height, 0, 0);
      ribbon = createHoneycombRibbon(
        width,
        span(page.hero),
        span(page.first),
        span(page.second),
        span(page.end),
        page.chapters.map(span),
      );
      requestPaint();
    }

    const useFallback = () => {
      renderer?.dispose();
      renderer = undefined;
      measure();
    };
    const resize = new ResizeObserver(measure);
    resize.observe(layer);
    wide.addEventListener("change", measure);
    reduced.addEventListener("change", measure);
    surface.addEventListener("webglcontextlost", useFallback);

    if (hasGpu && wide.matches) {
      void import("./landing-honeycomb-webgl")
        .then(({ createWireRenderer }) => {
          if (disposed) return;
          const gl = surface.getContext("webgl2", { alpha: true, depth: true });
          if (!gl) return;
          renderer = createWireRenderer(surface, gl);
          measure();
        })
        .catch(useFallback);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      wide.removeEventListener("change", measure);
      reduced.removeEventListener("change", measure);
      surface.removeEventListener("webglcontextlost", useFallback);
      renderer?.dispose();
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-testid="honeycomb-backdrop"
      className={cn(
        "pointer-events-none fixed inset-x-0 top-0 h-lvh max-md:[mask-image:linear-gradient(to_bottom,black_78%,transparent_98%)] md:[mask-image:linear-gradient(to_right,transparent_34%,black_60%)] [&>canvas]:absolute [&>canvas]:inset-0 [&>canvas]:size-full max-md:[&>canvas]:drop-shadow-[0_0_5px_rgb(128_255_216/0.3)]",
        className,
      )}
    >
      <canvas className="opacity-80 blur-[clamp(10px,1.5vw,26px)]" />
      <canvas />
      <canvas hidden />
    </div>
  );
}

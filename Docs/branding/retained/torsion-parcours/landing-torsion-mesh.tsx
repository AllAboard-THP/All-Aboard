"use client";

import { useEffect, useRef, useState } from "react";

import {
  projectTorsionFrame,
  TORSION_PERIOD,
  TORSION_SPEED,
  TORSION_START,
} from "./landing-torsion-geometry";

type Paint = (phase: number) => void;

const CROSSINGS = [
  { entry: 0.15, exit: 0.46, bend: -0.16, scale: 0.64, alpha: 0.94 },
  { entry: 0.20, exit: 0.54, bend: 0.12, scale: 0.43, alpha: 0.79 },
  { entry: 0.19, exit: 0.47, bend: -0.16, scale: 0.46, alpha: 0.74 },
  { entry: 0.19, exit: 0.54, bend: 0.13, scale: 0.43, alpha: 0.77 },
  { entry: 0.19, exit: 0.49, bend: -0.10, scale: 0.47, alpha: 0.76 },
  { entry: 0.19, exit: 0.54, bend: 0.08, scale: 0.43, alpha: 0.72 },
] as const;

// Axial distance for each crossing plus the return below the viewport edge.
const CROSSING_SPACING = 20.2;

function createTimeline() {
  const visible = new Set<Paint>();
  let phase = TORSION_START;
  let previous = 0;
  let frame = 0;
  let playing = false;

  function animate(now: number) {
    if (previous) {
      phase = (phase + Math.min((now - previous) / 1000, 0.05) * TORSION_SPEED) % TORSION_PERIOD;
    }
    previous = now;
    for (const paint of visible) paint(phase);
    frame = window.requestAnimationFrame(animate);
  }

  function sync() {
    if (playing && visible.size) {
      if (!frame) frame = window.requestAnimationFrame(animate);
    } else if (frame) {
      window.cancelAnimationFrame(frame);
      frame = 0;
      previous = 0;
    }
  }

  return {
    getPhase: () => phase,
    setPlaying(next: boolean) {
      playing = next;
      sync();
    },
    show(paint: Paint) {
      visible.add(paint);
      paint(phase);
      sync();
    },
    hide(paint: Paint) {
      visible.delete(paint);
      sync();
    },
  };
}

type TorsionTimeline = ReturnType<typeof createTimeline>;

export function useTorsionTimeline(playing: boolean) {
  const [timeline] = useState(createTimeline);

  useEffect(() => {
    timeline.setPlaying(playing);
    return () => timeline.setPlaying(false);
  }, [playing, timeline]);

  return timeline;
}

type LandingTorsionMeshProps = {
  className?: string;
  segment: 0 | 1 | 2 | 3 | 4 | 5;
  timeline: TorsionTimeline;
};

function drawCrossing(
  context: CanvasRenderingContext2D,
  phase: number,
  width: number,
  height: number,
  segment: LandingTorsionMeshProps["segment"],
) {
  const crossing = CROSSINGS[segment];
  const compact = width < 720;
  const chapterBand = compact && segment > 0 && segment < CROSSINGS.length - 1;
  const profileHeight = height * crossing.scale * (compact && !chapterBand ? 0.72 : 1);
  const lines = projectTorsionFrame(phase - segment * CROSSING_SPACING, width, profileHeight);
  context.clearRect(0, 0, width, height);
  context.strokeStyle = segment === CROSSINGS.length - 1 ? "#a4d8c8" : "#b3cce7";
  context.lineWidth = compact ? 0.9 : 1.1;

  function heightAt(x: number) {
    const position = Math.min(1, Math.max(0, x / width));
    const curve = Math.sin(position * Math.PI) * crossing.bend;
    const shift = compact && !chapterBand ? (segment === 0 ? 0.11 : 0.08) : 0;
    return height * (crossing.entry + (crossing.exit - crossing.entry) * position + curve + shift);
  }

  for (const { a, b, opacity } of lines) {
    context.globalAlpha = opacity * crossing.alpha;
    context.beginPath();
    context.moveTo(a.x, a.y + heightAt(a.x));
    context.lineTo(b.x, b.y + heightAt(b.x));
    context.stroke();
  }
  context.globalAlpha = 1;
}

export function LandingTorsionMesh({ className, segment, timeline }: LandingTorsionMeshProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    let width = 0;
    let height = 0;
    let renderedPhase: number | undefined;

    const paint: Paint = (phase) => {
      if (!width || !height || renderedPhase === phase) return;
      drawCrossing(context, phase, width, height, segment);
      renderedPhase = phase;
    };

    const resize = new ResizeObserver(() => {
      const nextWidth = canvas.clientWidth;
      const nextHeight = canvas.clientHeight;
      if (!nextWidth || !nextHeight) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2, 2560 / nextWidth);
      const pixelWidth = Math.round(nextWidth * ratio);
      const pixelHeight = Math.round(nextHeight * ratio);
      if (width === nextWidth && height === nextHeight && canvas.width === pixelWidth && canvas.height === pixelHeight) return;
      width = nextWidth;
      height = nextHeight;
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      context.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
      renderedPhase = undefined;
      paint(timeline.getPhase());
    });
    resize.observe(canvas);

    const viewport = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) timeline.show(paint);
      else timeline.hide(paint);
    });
    viewport.observe(canvas);

    return () => {
      resize.disconnect();
      viewport.disconnect();
      timeline.hide(paint);
    };
  }, [segment, timeline]);

  return <canvas ref={ref} className={className} aria-hidden="true" data-torsion-segment={segment} />;
}
